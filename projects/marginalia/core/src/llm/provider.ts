// The extract() seam uses zod/v4 specifically: @anthropic-ai/sdk's
// zodOutputFormat() helper (used by the Anthropic implementation) requires
// zod/v4 schema instances — classic "zod" (v3-shaped, used for the HTTP
// boundary schemas in shared/) is a structurally different type. Schemas
// passed to extract() (the M6 vault-compiler concept extraction) must be
// built with `import { z } from "zod/v4"`.
import type { z } from "zod/v4";
import type { Db } from "../platform/db.js";
import type { ProviderProfile, ProviderRole } from "@marginalia/shared";
import { getRoleMaxResponseTokens, getRoleProfileRaw } from "../settings/providers.js";
import { getHost } from "../platform/host.js";
import { OpenAICompatProvider } from "./openaiCompat.js";
import { withUsageLedger, type LLMOperation, type UsageLedgerRow } from "./usage.js";

export type LLMErrorCode =
  | "auth"
  | "rate_limit"
  | "context_too_large"
  | "extract_parse_failed"
  | "network"
  | "refused"
  | "unknown";

export class LLMError extends Error {
  readonly code: LLMErrorCode;

  constructor(code: LLMErrorCode, message?: string) {
    super(message ?? code);
    this.name = "LLMError";
    this.code = code;
  }
}

/**
 * M34 §A ("context is a list of blocks, not one string"): one narrow shape
 * on the existing seam (settled decision 1) — `cache` is a hint a provider
 * may act on, never a provider-specific concept. A provider that can't cache
 * (or a block below its minimum cacheable size) simply treats `cache` as a
 * no-op rather than an error.
 */
export interface ContextBlock {
  text: string;
  cache?: boolean;
}

export interface LLMStreamRequest {
  /** Stable system instructions. */
  instructions: string;
  /** Large, stable per-book context, split into cache-markable pieces —
   * ordered stable material first (see llm/context.ts's builders). */
  bookContext: ContextBlock[];
  messages: { role: "user" | "assistant"; content: string }[];
  /** M34 §A6: the query role's cache breakpoints live longer (1 hour) than
   * the 5-minute default, because a reader who reads for a while before
   * asking should still hit a warm cache. Anthropic-only; other providers
   * ignore it exactly like `cache`. Undefined means the provider's default. */
  cacheTtl?: "5m" | "1h";
  signal?: AbortSignal;
}

export interface LLMExtractRequest<T> {
  instructions: string;
  input: string;
  schema: z.ZodType<T>;
  /** M20.6 job registry: threaded through so a cancelled digest/thematic/
   * theme-tagging job actually stops the in-flight call, not just the next
   * one queued behind it. */
  signal?: AbortSignal;
}

/** Token/cost counts for the most recent call on a provider instance. */
export interface ReportedUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  /** M34 §A7: tokens spent *writing* a cache entry this call, distinct from
   * `cacheReadTokens` — without this, a run that creates a cache entry but
   * never reads one back (a book's first question) is invisible in the
   * ledger rather than showing up as a real, if one-time, cost. */
  cacheCreationTokens?: number;
  costUsd?: number;
}

/** M22.5 H1 ("you cannot prove which model answered by asking the model"):
 * the model string the endpoint actually reported serving, when it echoed
 * one — distinct from `reportedUsage()`, which is about token counts, not
 * identity. A misconfigured or silently-substituting OpenAI-compatible
 * endpoint is otherwise invisible: the ledger would only ever show the
 * string we *asked* for. */
export type ReportedModel = string | null;

/** One plan/quota utilization window (e.g. "5-hour", "7-day"). */
export interface PlanLimitWindow {
  label: string;
  utilization: number | null;
  resetsAt: string | null;
}

export interface PlanLimits {
  windows: PlanLimitWindow[];
}

export interface LLMProvider {
  readonly id: "anthropic" | "openai-compatible" | "claude-agent" | "codex-cli" | "chatgpt-signin";
  capabilities(): { contextTokens: number; supportsCaching: boolean };
  stream(req: LLMStreamRequest): AsyncIterable<{ text: string }>;
  extract<T>(req: LLMExtractRequest<T>): Promise<T>;

  // --- M17 usage accounting. OPTIONAL by design (SPEC): not every provider
  // can report these, and optionality encodes "may be absent" in the type
  // system rather than in a comment. Absence is a normal state the UI
  // renders, never an error.
  /** Token/cost counts for the most recent stream()/extract() call. */
  reportedUsage?(): ReportedUsage | null;
  /** The model the endpoint said it served on the most recent call, when it
   * echoed one (M22.5 H1) — openai-compatible only, today. */
  reportedModel?(): ReportedModel;
  /** Plan/quota utilization, when the provider exposes it (hosted only). */
  planLimits?(): Promise<PlanLimits | null>;
}

/**
 * The provider a profile describes, unwrapped, or null if the profile is
 * incomplete or this host has no such provider. `openai-compatible` is core's
 * own; everything else exists only where the host registered it (IPAD.md §4).
 * Callers that answer a reader's question want `getProvider` instead.
 */
export function buildProvider(
  profile: ProviderProfile,
  maxResponseTokens?: number,
): { provider: LLMProvider; model: string } | null {
  if (profile.provider === "openai-compatible") {
    if (!profile.openaiBaseUrl || !profile.openaiModel) return null;
    return {
      provider: new OpenAICompatProvider({
        baseUrl: profile.openaiBaseUrl,
        model: profile.openaiModel,
        apiKey: profile.openaiApiKey,
        contextTokens: profile.openaiContextTokens,
        maxResponseTokens,
      }),
      model: profile.openaiModel,
    };
  }
  return getHost().providers[profile.provider]?.(profile, maxResponseTokens) ?? null;
}

/**
 * Returns the provider configured for `role`, or null if that role has no
 * profile assigned yet — the reader must stay usable with no provider set
 * (SPEC: "configure a provider" nudge instead of erroring).
 *
 * M19 (docs/decisions.md 2026-07-29 later): `role` ("query" | "digest")
 * resolves to a *profile* (a complete named config) rather than reading a
 * single global provider config — every call site now says what it's doing,
 * so a long book can be digested on a local model while Claude answers
 * questions in the same session. `operation` still names the finer-grained
 * usage-ledger tag (M17, decisions.md 2026-07-28 later) — several operations
 * can share a role (extract/digest/cast all use the digest role). The
 * returned provider is pre-wrapped with `withUsageLedger` so every
 * stream()/extract() the caller makes through it is logged automatically,
 * tagged with both role and operation. Callers never log usage themselves.
 */
export function getProvider(
  db: Db,
  role: ProviderRole,
  operation: LLMOperation,
  resourceId: string | null = null,
  onUsageLogged?: (row: UsageLedgerRow) => void,
  maxResponseTokensOverride?: number,
): LLMProvider | null {
  const profile = getRoleProfileRaw(db, role);
  if (!profile) return null;
  // M30 C: the role's configured response length is the default. The one
  // override, added with its rule attached: **a caller may only replace this
  // if it caps the reader-visible output itself.** Define does (<100 tokens,
  // enforced in dictionary/define.ts), and needs the larger provider budget
  // because on a reasoning model the role ceiling is spent on thinking
  // tokens the reader never sees — see the measurements in define.ts. Any
  // caller whose output goes straight to the reader must not use this.
  const maxResponseTokens =
    maxResponseTokensOverride ?? getRoleMaxResponseTokens(db, role);
  const built = buildProvider(profile, maxResponseTokens);
  return built
    ? withUsageLedger(built.provider, db, built.model, operation, role, resourceId, profile.id, onUsageLogged)
    : null;
}

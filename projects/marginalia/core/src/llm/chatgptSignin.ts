/**
 * `chatgpt-signin` (IPAD.md §4): OpenAI's "Sign in with ChatGPT" for local
 * apps. A request draws on the reader's ChatGPT plan. It does not draw on an API key.
 *
 * This file is only the inference half, and it is host-agnostic: it speaks
 * the Responses API through whatever `fetch` the host hands it. Not the
 * global one on iOS: a successful `200` from `/v1/responses` carries no
 * `Access-Control-Allow-Origin` (only error responses do), so WebKit drops it
 * as "Load failed" (seen on the device, 2026-12-09). The iOS host passes a
 * fetch that makes the request in native code instead (ios/worker/upstream.ts).
 * The sign-in itself, and the refresh token, belong to the host
 * (`getAccessToken`); this provider never sees anything longer-lived than a
 * one-hour access token.
 *
 * The flow's own rules, from developers.openai.com/siwc (read 2026-12-09):
 * every request sets `store: false` and `stream: true`; `max_output_tokens`,
 * `temperature` and a `system`-role input item are rejected, so instructions
 * travel in `instructions`; only `response.completed` is success.
 */
import { z } from "zod/v4";
import {
  LLMError,
  type LLMExtractRequest,
  type LLMProvider,
  type LLMStreamRequest,
  type ReportedUsage,
} from "./provider.js";
import { sseLines } from "./openaiCompat.js";

export const CHATGPT_RESPONSES_URL = "https://api.openai.com/v1/responses";
export const CHATGPT_USAGE_SETTINGS_URL = "https://chatgpt.com/settings/usage";

/** Not documented per model. A conservative figure: the context ladder uses
 * it to decide whether a whole book fits, and overshooting fails the call. */
const CONTEXT_TOKENS = 200_000;

// Same deadline as openaiCompat.ts (M29): a stalled connection must fail.
const REQUEST_TIMEOUT_MS = 5 * 60 * 1000;

export interface ChatGPTSigninConfig {
  model: string;
  /**
   * A current access token from the host. `refresh: true` means the last one
   * was refused, so the host must refresh rather than hand back its cache.
   * Rejects with an `LLMError("auth")` when nobody is signed in.
   */
  getAccessToken(options: { refresh: boolean }): Promise<string>;
  /** How requests are made. Defaults to the global `fetch`. */
  fetch?: typeof fetch;
}

interface ResponsesUsage {
  input_tokens?: number;
  output_tokens?: number;
  input_tokens_details?: { cached_tokens?: number };
}

interface ResponsesError {
  code?: string;
  message?: string;
  param?: string;
}

function toReportedUsage(usage: ResponsesUsage | undefined): ReportedUsage | null {
  if (!usage || typeof usage.input_tokens !== "number" || typeof usage.output_tokens !== "number") return null;
  // OpenAI counts cached input inside `input_tokens`. The ledger's convention
  // (Anthropic's) keeps cache reads separate, so they are subtracted here.
  const cached = usage.input_tokens_details?.cached_tokens ?? 0;
  return {
    inputTokens: Math.max(0, usage.input_tokens - cached),
    outputTokens: usage.output_tokens,
    ...(cached > 0 ? { cacheReadTokens: cached } : {}),
  };
}

/**
 * The flow's structured error codes (errors-and-recovery), as the app's own
 * error kinds, with a sentence a reader can act on. Exported for tests.
 */
export function mapChatGPTError(status: number, error: ResponsesError | null, fallback: string): LLMError {
  const code = error?.code ?? "";
  const detail = error?.message ?? fallback;
  switch (code) {
    case "subscription_sharing_usage_limit_exceeded":
      return new LLMError(
        "rate_limit",
        `You've reached this app's share of your ChatGPT plan. It resets on its own; the limit is set at ${CHATGPT_USAGE_SETTINGS_URL}.`,
      );
    case "subscription_sharing_usage_unavailable":
    case "subscription_sharing_user_unavailable":
      return new LLMError("network", "ChatGPT plan usage is unavailable right now. Try again in a few minutes.");
    case "subscription_sharing_user_not_eligible":
      return new LLMError("refused", "This ChatGPT account's plan can't be used from other apps.");
    case "subscription_sharing_invalid_user":
    case "chatpass_v2_scope_not_authorized":
    case "chatpass_v2_invalid_authorization_context":
      return new LLMError("auth", "Sign in with ChatGPT again: Settings → LLM.");
    case "subscription_sharing_unsupported_capability":
      return new LLMError("unknown", `ChatGPT refused part of the request${error?.param ? ` (${error.param})` : ""}: ${detail}`);
    case "context_length_exceeded":
      return new LLMError("context_too_large", detail);
  }
  if (status === 401) return new LLMError("auth", "Sign in with ChatGPT again: Settings → LLM.");
  if (status === 403) return new LLMError("refused", detail);
  if (status === 429) return new LLMError("rate_limit", detail);
  if (status === 413) return new LLMError("context_too_large", detail);
  if (status >= 500) return new LLMError("network", detail);
  return new LLMError("unknown", detail);
}

/** An error body is `{error: {...}}` from the API, or `{detail: "..."}` from
 * admission before a stream opens. */
async function errorFromResponse(response: Response): Promise<LLMError> {
  const text = await response.text().catch(() => response.statusText);
  let error: ResponsesError | null = null;
  try {
    const body = JSON.parse(text) as { error?: ResponsesError; detail?: string };
    error = body.error ?? (typeof body.detail === "string" ? { message: body.detail } : null);
  } catch {
    /* not JSON: the raw text is the message */
  }
  return mapChatGPTError(response.status, error, text || response.statusText);
}

export interface ParsedResponsesStream {
  usage: ResponsesUsage | null;
  model: string | null;
}

/**
 * Parses a Responses API SSE stream into text deltas. Throws the mapped error
 * on `response.failed` or `error`, and a network error when the stream ends
 * without `response.completed`, the only event the docs call success.
 * Exported standalone so it is testable without a server.
 */
export async function* parseResponsesSSE(
  chunks: AsyncIterable<string>,
  sink: ParsedResponsesStream,
): AsyncGenerator<{ text: string }> {
  for await (const line of sseLines(chunks)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (data.length === 0 || data === "[DONE]") continue;
    let event: { type?: string; delta?: unknown; response?: Record<string, unknown>; error?: ResponsesError; code?: string; message?: string };
    try {
      event = JSON.parse(data);
    } catch {
      continue;
    }
    switch (event.type) {
      case "response.output_text.delta":
        if (typeof event.delta === "string" && event.delta.length > 0) yield { text: event.delta };
        break;
      case "response.completed": {
        const response = event.response ?? {};
        sink.usage = (response.usage as ResponsesUsage | undefined) ?? null;
        sink.model = typeof response.model === "string" && response.model ? response.model : null;
        return;
      }
      case "response.incomplete": {
        const response = event.response ?? {};
        sink.usage = (response.usage as ResponsesUsage | undefined) ?? null;
        const reason = (response.incomplete_details as { reason?: string } | undefined)?.reason;
        if (reason === "content_filter") throw new LLMError("refused", "ChatGPT stopped this answer.");
        // Out of output budget: what arrived stands, like a truncated answer elsewhere.
        return;
      }
      case "response.failed": {
        const error = (event.response?.error as ResponsesError | undefined) ?? null;
        throw mapChatGPTError(0, error, error?.message ?? "unknown_error");
      }
      case "error":
        throw mapChatGPTError(0, event.error ?? { code: event.code, message: event.message }, event.message ?? "unknown_error");
    }
  }
  throw new LLMError("network", "The answer stopped before it finished.");
}

async function* webStreamToStrings(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

/** The JSON object in a model's reply: the whole reply, or the span from the
 * first `{` to the last `}` when it came wrapped in prose or a code fence. */
export function parseJsonReply(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end <= start) return undefined;
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      return undefined;
    }
  }
}

export class ChatGPTSigninProvider implements LLMProvider {
  readonly id = "chatgpt-signin" as const;
  private readonly config: ChatGPTSigninConfig;
  private lastUsage: ReportedUsage | null = null;
  private lastServedModel: string | null = null;

  constructor(config: ChatGPTSigninConfig) {
    this.config = config;
  }

  capabilities(): { contextTokens: number; supportsCaching: boolean } {
    // OpenAI caches a repeated prefix on its own; there is nothing to mark.
    return { contextTokens: CONTEXT_TOKENS, supportsCaching: false };
  }

  reportedUsage(): ReportedUsage | null {
    return this.lastUsage;
  }

  reportedModel(): string | null {
    return this.lastServedModel;
  }

  /** POSTs once, and once more with a refreshed token if the first is refused
   * as unauthorized: an access token can expire between the host's check and
   * the request. */
  private async post(body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const payload = JSON.stringify({ model: this.config.model, store: false, stream: true, ...body });
    for (const refresh of [false, true]) {
      const token = await this.config.getAccessToken({ refresh });
      let response: Response;
      try {
        response = await (this.config.fetch ?? fetch)(CHATGPT_RESPONSES_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: payload,
          signal: combined,
        });
      } catch (err) {
        throw new LLMError("network", err instanceof Error ? err.message : String(err));
      }
      if (response.status === 401 && !refresh) {
        await response.body?.cancel().catch(() => {});
        continue;
      }
      if (!response.ok) throw await errorFromResponse(response);
      if (!response.body) throw new LLMError("network", "empty response body");
      return response;
    }
    throw new LLMError("auth", "Sign in with ChatGPT again: Settings → LLM.");
  }

  async *stream(req: LLMStreamRequest): AsyncIterable<{ text: string }> {
    // Stable material first, so OpenAI's automatic prefix cache can reuse it
    // between questions about the same book (M34 §A's ordering).
    const instructions = [req.instructions, ...req.bookContext.map((b) => b.text)].join("\n\n");
    const response = await this.post(
      { instructions, input: req.messages.map((m) => ({ role: m.role, content: m.content })) },
      req.signal,
    );
    const sink: ParsedResponsesStream = { usage: null, model: null };
    try {
      yield* parseResponsesSSE(webStreamToStrings(response.body!), sink);
    } finally {
      this.lastUsage = toReportedUsage(sink.usage ?? undefined);
      this.lastServedModel = sink.model;
    }
  }

  async extract<T>(req: LLMExtractRequest<T>): Promise<T> {
    return this.extractAttempt(req, 0);
  }

  private async extractAttempt<T>(req: LLMExtractRequest<T>, attempt: number): Promise<T> {
    // `text.format` is not among what the flow documents as supported, so
    // the schema is asked for in words and checked by zod, as everywhere
    // (settled decision 2: the model proposes, the schema disposes).
    const schema = JSON.stringify(z.toJSONSchema(req.schema as z.ZodType<unknown>));
    const instructions = `${req.instructions}\n\nRespond with a single JSON object and nothing else. It must match this JSON Schema:\n${schema}`;
    const response = await this.post({ instructions, input: [{ role: "user", content: req.input }] }, req.signal);
    const sink: ParsedResponsesStream = { usage: null, model: null };
    let text = "";
    try {
      for await (const chunk of parseResponsesSSE(webStreamToStrings(response.body!), sink)) text += chunk.text;
    } finally {
      this.lastUsage = toReportedUsage(sink.usage ?? undefined);
      this.lastServedModel = sink.model;
    }

    const result = req.schema.safeParse(parseJsonReply(text));
    if (result.success) return result.data;
    if (attempt === 0) {
      return this.extractAttempt(
        {
          ...req,
          input: `${req.input}\n\nYour previous output failed schema validation: ${result.error.message}\nReturn valid JSON matching the schema.`,
        },
        1,
      );
    }
    throw new LLMError("extract_parse_failed");
  }
}

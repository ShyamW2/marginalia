import { createRouter, json } from "./http.js";
import type { Db } from "../platform/db.js";
import type { RolePlanLimits, UsagePeriod } from "@marginalia/shared";
import {
  getLastDigestUsage,
  getLastUsageForRole,
  getUsageBreakdownSince,
  getUsageTotalsSince,
} from "../llm/usage.js";
import { getProviderRoles } from "../settings/providers.js";
import { buildProvider } from "../llm/provider.js";

export const usageRouter = createRouter("/api/usage");

const DAY_MS = 24 * 60 * 60 * 1000;

function period(db: Db, sinceIso: string): UsagePeriod {
  const totals = getUsageTotalsSince(db, sinceIso);
  const breakdown = getUsageBreakdownSince(db, sinceIso);
  const provenances = new Set(breakdown.map((r) => r.provenance));
  return {
    inputTokens: totals.inputTokens,
    outputTokens: totals.outputTokens,
    // M22.5 H4: billed and notional are reported separately — never summed
    // into one figure a subscription-only week would misread as spend.
    billedCostUsd: totals.billedCostUsd,
    notionalCostUsd: totals.notionalCostUsd,
    callCount: totals.callCount,
    provenance: provenances.size > 1 ? "mixed" : ([...provenances][0] ?? "estimated"),
    byBookAndOperation: breakdown,
  };
}

usageRouter.get("/summary", async (_request, { db }) => {
  const now = Date.now();
  const todayStart = new Date(now - (now % DAY_MS)).toISOString();
  const sevenDaysAgo = new Date(now - 7 * DAY_MS).toISOString();

  const lastDigestRow = getLastDigestUsage(db);

  const roles = getProviderRoles(db);
  const planLimits: RolePlanLimits[] = await Promise.all(
    roles.map(async (assignment): Promise<RolePlanLimits> => {
      if (!assignment.profile || !assignment.configured) {
        return {
          role: assignment.role,
          profileName: assignment.profile?.name ?? null,
          provider: assignment.profile?.provider ?? null,
          windows: null,
          isLocal: false,
          contextTokens: null,
          lastCall: null,
        };
      }
      const profile = assignment.profile;
      const isLocal = profile.provider === "openai-compatible";

      // planLimits() is only ever implemented on the claude-agent path
      // (SPEC: "an API the SDK itself marks experimental") — every other
      // provider simply has no windows to report, which the UI renders as
      // "plan limits unavailable", never an error. Max response length
      // (per-role, M19.7) never affects capabilities()/planLimits() below —
      // this route makes no stream() call, so the providers here fall back
      // to their own default rather than reading a role that isn't in scope.
      let windows: RolePlanLimits["windows"] = null;
      let contextTokens: number | null = null;
      try {
        // codex-cli is left out, as it always was: it reports no windows and
        // its context size has never been shown here.
        const provider = profile.provider === "codex-cli" ? undefined : buildProvider(profile)?.provider;
        contextTokens = provider?.capabilities().contextTokens ?? null;
        const limits = await provider?.planLimits?.();
        windows = limits?.windows ?? null;
      } catch {
        windows = null;
      }

      const lastUsage = getLastUsageForRole(db, assignment.role);
      const lastCall = lastUsage
        ? {
            tokensUsed: lastUsage.inputTokens,
            contextPercent: contextTokens ? (lastUsage.inputTokens / contextTokens) * 100 : null,
            tokensPerSecond:
              lastUsage.durationMs > 0 ? lastUsage.outputTokens / (lastUsage.durationMs / 1000) : null,
            provenance: lastUsage.provenance,
          }
        : null;

      return {
        role: assignment.role,
        profileName: profile.name,
        provider: profile.provider,
        windows,
        isLocal,
        contextTokens,
        lastCall,
      };
    }),
  );

  return json({
    today: period(db, todayStart),
    last7Days: period(db, sevenDaysAgo),
    lastDigest: lastDigestRow,
    planLimits,
  });
});

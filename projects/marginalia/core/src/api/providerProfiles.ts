import { createRouter, json, empty, readJson } from "./http.js";
import {
  CreateProviderProfileBodySchema,
  SetMaxResponseTokensBodySchema,
  SetProviderRoleBodySchema,
  UpdateProviderProfileBodySchema,
  type LLMProviderId,
  type ProviderProfile,
} from "@marginalia/shared";
import {
  createProviderProfile,
  deleteProviderProfile,
  getProviderProfile,
  getProviderProfileRaw,
  getProviderRoles,
  listProviderProfiles,
  setProviderRole,
  setRoleMaxResponseTokens,
  updateProviderProfile,
} from "../settings/providers.js";
import { buildProvider, LLMError } from "../llm/provider.js";

export const providerProfilesRouter = createRouter("/api/provider-profiles");

providerProfilesRouter.get("/", (_request, { db }) => {
  return json(listProviderProfiles(db));
});

providerProfilesRouter.post("/", async (request, { db }) => {
  const parsed = CreateProviderProfileBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  return json(createProviderProfile(db, parsed.data), 201);
});

providerProfilesRouter.put("/:id", async (request, { db, params }) => {
  const parsed = UpdateProviderProfileBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  const updated = updateProviderProfile(db, params.id, parsed.data);
  if (!updated) {
    return json({ error: "profile_not_found" }, 404);
  }
  return json(updated);
});

providerProfilesRouter.delete("/:id", (_request, { db, params }) => {
  if (!getProviderProfile(db, params.id)) {
    return json({ error: "profile_not_found" }, 404);
  }
  deleteProviderProfile(db, params.id);
  return empty(204);
});

/** Runs a minimal, aborted-after-first-token stream against a candidate
 * profile config — same "test connection" contract the old flat-settings
 * /api/settings/test had, now scoped to one profile. A masked secret field
 * ("***") in the body falls back to the profile's saved value (if any)
 * rather than to nothing, so editing the model without retyping a
 * already-set key can still be tested. */
providerProfilesRouter.post("/:id/test", async (request, { db, params }) => {
  const parsed = UpdateProviderProfileBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  const saved = params.id === "new" ? null : getProviderProfileRaw(db, params.id);
  const candidate = { ...saved, ...parsed.data } as {
    provider?: LLMProviderId;
    anthropicModel?: string;
    anthropicApiKey?: string;
    claudeAgentModel?: string;
    codexModel?: string;
    chatgptModel?: string;
    openaiBaseUrl?: string;
    openaiModel?: string;
    openaiApiKey?: string;
    openaiContextTokens?: number;
  };
  if (candidate.anthropicApiKey === "***") candidate.anthropicApiKey = saved?.anthropicApiKey;
  if (candidate.openaiApiKey === "***") candidate.openaiApiKey = saved?.openaiApiKey;

  if (candidate.provider === "anthropic" && !candidate.anthropicApiKey) {
    return json({ ok: false, error: "No Anthropic API key set." });
  }
  if (candidate.provider === "openai-compatible" && (!candidate.openaiBaseUrl || !candidate.openaiModel)) {
    return json({ ok: false, error: "Base URL and model are required." });
  }
  if (candidate.provider === "chatgpt-signin" && !candidate.chatgptModel) {
    return json({ ok: false, error: "Sign in with ChatGPT and choose a model." });
  }

  // Max response length is a per-role setting (M19.7), not part of a
  // profile — irrelevant to a one-word connection test regardless, so the
  // provider falls back to its own default rather than reading a role that
  // isn't in scope here.
  const provider = candidate.provider
    ? buildProvider({
        ...candidate,
        anthropicModel: candidate.anthropicModel ?? "",
        claudeAgentModel: candidate.claudeAgentModel ?? "",
        codexModel: candidate.codexModel ?? "",
        chatgptModel: candidate.chatgptModel ?? "",
        openaiApiKey: candidate.openaiApiKey ?? "",
        openaiContextTokens: candidate.openaiContextTokens ?? 32768,
      } as ProviderProfile)?.provider
    : null;

  if (!provider) {
    return json({ ok: false, error: "No provider configured." });
  }

  const controller = new AbortController();
  try {
    for await (const chunk of provider.stream({
      instructions: "Reply with a single word.",
      bookContext: [{ text: "(connection test — no book context)" }],
      messages: [{ role: "user", content: "Say hi." }],
      signal: controller.signal,
    })) {
      if (chunk.text.length > 0) {
        controller.abort();
        break;
      }
    }
    return json({ ok: true });
  } catch (err) {
    if (err instanceof LLMError) {
      return json({ ok: false, error: `${err.code}: ${err.message}` });
    }
    return json({ ok: false, error: err instanceof Error ? err.message : "unknown_error" });
  }
});

export const providerRolesRouter = createRouter("/api/provider-roles");

providerRolesRouter.get("/", (_request, { db }) => {
  return json(getProviderRoles(db));
});

providerRolesRouter.put("/:role", async (request, { db, params }) => {
  const role = params.role;
  if (role !== "query" && role !== "digest") {
    return json({ error: "invalid_role" }, 400);
  }
  const parsed = SetProviderRoleBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  if (parsed.data.profileId && !getProviderProfile(db, parsed.data.profileId)) {
    return json({ error: "profile_not_found" }, 404);
  }
  return json(setProviderRole(db, role, parsed.data.profileId));
});

providerRolesRouter.put("/:role/max-response-tokens", async (request, { db, params }) => {
  const role = params.role;
  if (role !== "query" && role !== "digest") {
    return json({ error: "invalid_role" }, 400);
  }
  const parsed = SetMaxResponseTokensBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  return json(setRoleMaxResponseTokens(db, role, parsed.data.maxResponseTokens));
});

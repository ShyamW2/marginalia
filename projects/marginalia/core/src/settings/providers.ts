import type { Db } from "../platform/db.js";
import type {
  CreateProviderProfileBody,
  LLMProviderId,
  ProviderProfile,
  ProviderRole,
  ProviderRoleAssignment,
  UpdateProviderProfileBody,
} from "@marginalia/shared";
import { getHost, type SecretField } from "../platform/host.js";

const MASK = "***";
const SECRET_FIELDS: readonly SecretField[] = ["anthropicApiKey", "openaiApiKey"];

interface ProfileRow {
  id: string;
  name: string;
  provider: string;
  anthropic_model: string;
  claude_agent_model: string;
  codex_model: string;
  chatgpt_model: string;
  openai_base_url: string;
  openai_model: string;
  openai_context_tokens: string;
  created_at: string;
  updated_at: string;
}

function rowToProfile(db: Db, row: ProfileRow): ProviderProfile {
  const { secrets } = getHost();
  return {
    id: row.id,
    name: row.name,
    provider: row.provider as LLMProviderId,
    anthropicModel: row.anthropic_model,
    anthropicApiKey: secrets.get(db, row.id, "anthropicApiKey"),
    claudeAgentModel: row.claude_agent_model,
    codexModel: row.codex_model,
    chatgptModel: row.chatgpt_model,
    openaiBaseUrl: row.openai_base_url,
    openaiModel: row.openai_model,
    openaiApiKey: secrets.get(db, row.id, "openaiApiKey"),
    openaiContextTokens: Number.parseInt(row.openai_context_tokens, 10),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function maskProfile(profile: ProviderProfile): ProviderProfile {
  return {
    ...profile,
    anthropicApiKey: profile.anthropicApiKey ? MASK : "",
    openaiApiKey: profile.openaiApiKey ? MASK : "",
  };
}

/** Unmasked — internal use only (the LLM provider layer). Never expose via HTTP. */
export function getProviderProfileRaw(
  db: Db,
  id: string,
): ProviderProfile | null {
  const row = db
    .prepare("SELECT * FROM provider_profiles WHERE id = ?")
    .get(id) as ProfileRow | undefined;
  return row ? rowToProfile(db, row) : null;
}

export function listProviderProfiles(db: Db): ProviderProfile[] {
  const rows = db
    .prepare("SELECT * FROM provider_profiles ORDER BY created_at ASC")
    .all() as ProfileRow[];
  return rows.map((row) => maskProfile(rowToProfile(db, row)));
}

export function getProviderProfile(
  db: Db,
  id: string,
): ProviderProfile | null {
  const profile = getProviderProfileRaw(db, id);
  return profile ? maskProfile(profile) : null;
}

export function createProviderProfile(
  db: Db,
  body: CreateProviderProfileBody,
): ProviderProfile {
  const now = new Date().toISOString();
  const row = {
    id: crypto.randomUUID(),
    name: body.name,
    provider: body.provider,
    anthropic_model: body.anthropicModel ?? "",
    claude_agent_model: body.claudeAgentModel ?? "",
    codex_model: body.codexModel ?? "",
    chatgpt_model: body.chatgptModel ?? "",
    openai_base_url: body.openaiBaseUrl ?? "",
    openai_model: body.openaiModel ?? "",
    openai_context_tokens: String(body.openaiContextTokens ?? 32768),
    created_at: now,
    updated_at: now,
  };
  const insert = db.transaction(() => {
    // The key columns are NOT NULL with a '' default; the Secrets seam fills them.
    db.prepare(
      `INSERT INTO provider_profiles
         (id, name, provider, anthropic_model, claude_agent_model, codex_model, chatgpt_model,
          openai_base_url, openai_model, openai_context_tokens,
          created_at, updated_at)
       VALUES
         (@id, @name, @provider, @anthropic_model, @claude_agent_model, @codex_model, @chatgpt_model,
          @openai_base_url, @openai_model, @openai_context_tokens,
          @created_at, @updated_at)`,
    ).run(row);
    for (const field of SECRET_FIELDS) {
      const value = body[field];
      if (value) getHost().secrets.set(db, row.id, field, value);
    }
  });
  insert();
  return maskProfile(rowToProfile(db, row));
}

const UPDATE_FIELD_TO_COLUMN: Record<Exclude<keyof UpdateProviderProfileBody, SecretField>, string> = {
  name: "name",
  provider: "provider",
  anthropicModel: "anthropic_model",
  claudeAgentModel: "claude_agent_model",
  codexModel: "codex_model",
  chatgptModel: "chatgpt_model",
  openaiBaseUrl: "openai_base_url",
  openaiModel: "openai_model",
  openaiContextTokens: "openai_context_tokens",
};

/**
 * PUT /api/provider-profiles/:id — partial update. A secret field of exactly
 * "***" means "leave unchanged" (echo of the masked GET value), same
 * convention as settings/store.ts's updateSettings.
 */
export function updateProviderProfile(
  db: Db,
  id: string,
  update: UpdateProviderProfileBody,
): ProviderProfile | null {
  const existing = getProviderProfileRaw(db, id);
  if (!existing) return null;

  const sets: string[] = [];
  const params: Record<string, string> = { id };
  const changedSecrets: [SecretField, string][] = [];
  for (const [field, value] of Object.entries(update)) {
    if (value === undefined) continue;
    if (SECRET_FIELDS.includes(field as SecretField)) {
      // MASK means "leave unchanged"
      if (value !== MASK) changedSecrets.push([field as SecretField, String(value)]);
      continue;
    }
    const column = UPDATE_FIELD_TO_COLUMN[field as keyof typeof UPDATE_FIELD_TO_COLUMN];
    if (!column) continue;
    sets.push(`${column} = @${column}`);
    params[column] = String(value);
  }
  if (sets.length > 0 || changedSecrets.length > 0) {
    params.updated_at = new Date().toISOString();
    const apply = db.transaction(() => {
      db.prepare(
        `UPDATE provider_profiles SET ${[...sets, "updated_at = @updated_at"].join(", ")} WHERE id = @id`,
      ).run(params);
      for (const [field, value] of changedSecrets) getHost().secrets.set(db, id, field, value);
    });
    apply();
  }
  return getProviderProfile(db, id);
}

/** Deletes a profile. Any role pointing at it falls back to null (the
 * "configure a provider" nudge), never a dangling foreign key. */
export function deleteProviderProfile(db: Db, id: string): void {
  const applyAll = db.transaction(() => {
    db.prepare("UPDATE provider_roles SET profile_id = NULL WHERE profile_id = ?").run(id);
    getHost().secrets.forget(db, id);
    db.prepare("DELETE FROM provider_profiles WHERE id = ?").run(id);
  });
  applyAll();
}

const ROLES: ProviderRole[] = ["query", "digest"];

/** Resolves a role straight to its profile, unmasked — the only function the
 * LLM provider layer (llm/provider.ts) should call. */
export function getRoleProfileRaw(
  db: Db,
  role: ProviderRole,
): ProviderProfile | null {
  const row = db
    .prepare("SELECT profile_id FROM provider_roles WHERE role = ?")
    .get(role) as { profile_id: string | null } | undefined;
  if (!row?.profile_id) return null;
  return getProviderProfileRaw(db, row.profile_id);
}

/** M19.7 "response length is per role": the only other thing
 * llm/provider.ts's getProvider() needs from provider_roles besides the
 * profile itself. Always returns a value — both roles' rows are created by
 * migration 14 and never deleted, only reassigned (setProviderRole). */
export function getRoleMaxResponseTokens(db: Db, role: ProviderRole): number {
  const row = db
    .prepare("SELECT max_response_tokens FROM provider_roles WHERE role = ?")
    .get(role) as { max_response_tokens: number } | undefined;
  return row?.max_response_tokens ?? 8192;
}

export function getProviderRoles(db: Db): ProviderRoleAssignment[] {
  return ROLES.map((role) => {
    const row = db
      .prepare("SELECT profile_id, max_response_tokens FROM provider_roles WHERE role = ?")
      .get(role) as { profile_id: string | null; max_response_tokens: number } | undefined;
    const profileId = row?.profile_id ?? null;
    const profile = profileId ? getProviderProfile(db, profileId) : null;
    return {
      role,
      profileId,
      profile,
      configured: isProfileConfigured(profile),
      maxResponseTokens: row?.max_response_tokens ?? 8192,
    };
  });
}

/** A profile "is configured" the same way the old flat settings answered
 * isProviderConfigured() — enough to attempt a call, not that the call will
 * succeed. */
function isProfileConfigured(profile: ProviderProfile | null): boolean {
  if (!profile) return false;
  if (profile.provider === "anthropic") return Boolean(profile.anthropicApiKey);
  if (profile.provider === "claude-agent") return true; // uses local Claude Code login
  if (profile.provider === "codex-cli") return true; // uses local `codex login`
  // Signed in or not is the host's to know (the Keychain), not the profile's;
  // a signed-out call fails with a "sign in" message, like a revoked key.
  if (profile.provider === "chatgpt-signin") return Boolean(profile.chatgptModel);
  return Boolean(profile.openaiBaseUrl && profile.openaiModel);
}

/** PUT /api/provider-roles/:role — reassign which profile a role points at.
 * `profileId: null` clears it (degrades to the "configure a provider" nudge). */
export function setProviderRole(
  db: Db,
  role: ProviderRole,
  profileId: string | null,
): ProviderRoleAssignment {
  db.prepare(
    `INSERT INTO provider_roles (role, profile_id) VALUES (@role, @profileId)
     ON CONFLICT(role) DO UPDATE SET profile_id = @profileId`,
  ).run({ role, profileId });
  return getProviderRoles(db).find((r) => r.role === role)!;
}

/** PUT /api/provider-roles/:role/max-response-tokens — a role property, not
 * a profile one (M19.7: one profile can serve both roles at different
 * lengths, e.g. shorter query answers and longer digests). */
export function setRoleMaxResponseTokens(
  db: Db,
  role: ProviderRole,
  maxResponseTokens: number,
): ProviderRoleAssignment {
  db.prepare("UPDATE provider_roles SET max_response_tokens = @maxResponseTokens WHERE role = @role").run({
    role,
    maxResponseTokens,
  });
  return getProviderRoles(db).find((r) => r.role === role)!;
}

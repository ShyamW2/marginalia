import type { SecretField, Secrets } from "@marginalia/core/platform/host.js";

const COLUMN: Record<SecretField, string> = {
  anthropicApiKey: "anthropic_api_key",
  openaiApiKey: "openai_api_key",
};

/** Desktop keeps API keys where they have always been: columns of the
 * profile's own row, so deleting the row already forgets them. */
export const dbSecrets: Secrets = {
  get(db, profileId, field) {
    const row = db
      .prepare(`SELECT ${COLUMN[field]} AS value FROM provider_profiles WHERE id = ?`)
      .get(profileId) as { value: string } | undefined;
    return row?.value ?? "";
  },
  set(db, profileId, field, value) {
    db.prepare(`UPDATE provider_profiles SET ${COLUMN[field]} = ? WHERE id = ?`).run(value, profileId);
  },
  forget() {},
};

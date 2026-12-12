import { createRouter, json, LLM_ERROR_STATUS } from "./http.js";
import { getResourceById } from "../library/store.js";
import { getProvider, LLMError } from "../llm/provider.js";
import { getRawSettings } from "../settings/store.js";
import { publishResource } from "../vault/compiler.js";

export const publishRouter = createRouter("/api/resources");

publishRouter.post("/:id/publish", async (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }

  const { vaultPath } = getRawSettings(db);
  if (!vaultPath) {
    return json({ error: "vault_path_unset" }, 400);
  }

  const provider = getProvider(db, "digest", "extract", resource.id);
  if (!provider) {
    return json({ error: "provider_unconfigured" }, 400);
  }

  try {
    const result = await publishResource(db, provider, resource.id, vaultPath);
    return json(result);
  } catch (err) {
    if (err instanceof LLMError) {
      // eslint-disable-next-line no-console
      console.error(`[publish] ${err.code}: ${err.message}`);
      return json({ error: err.code }, LLM_ERROR_STATUS[err.code]);
    }
    // eslint-disable-next-line no-console
    console.error("[publish]", err);
    // The reason travels with the code (M54): on the iPad this log is in a
    // Worker's console nobody is watching, and "Publish failed." alone left a
    // device failure undiagnosable.
    return json({ error: "publish_failed", detail: err instanceof Error ? err.message : String(err) }, 500);
  }
});

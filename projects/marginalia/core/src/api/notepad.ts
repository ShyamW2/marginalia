import { createRouter, json, readJson, LLM_ERROR_STATUS } from "./http.js";
import { UpdateNotepadBodySchema } from "@marginalia/shared";
import { getNotepad, updateNotepadContent } from "../notepad/store.js";
import { getProvider, LLMError } from "../llm/provider.js";
import { getRawSettings } from "../settings/store.js";
import { publishNotepad } from "../vault/compiler.js";

export const notepadRouter = createRouter("/api/notepad");

notepadRouter.get("/", (_request, { db }) => {
  return json(getNotepad(db));
});

notepadRouter.put("/", async (request, { db }) => {
  const parsed = UpdateNotepadBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  return json(updateNotepadContent(db, parsed.data.content));
});

notepadRouter.post("/publish", async (_request, { db }) => {
  const { vaultPath } = getRawSettings(db);
  if (!vaultPath) {
    return json({ error: "vault_path_unset" }, 400);
  }

  const provider = getProvider(db, "digest", "extract");
  if (!provider) {
    return json({ error: "provider_unconfigured" }, 400);
  }

  try {
    const result = await publishNotepad(db, provider, vaultPath);
    return json(result);
  } catch (err) {
    if (err instanceof LLMError) {
      // eslint-disable-next-line no-console
      console.error(`[notepad publish] ${err.code}: ${err.message}`);
      return json({ error: err.code }, LLM_ERROR_STATUS[err.code]);
    }
    // eslint-disable-next-line no-console
    console.error("[notepad publish]", err);
    // The reason travels with the code (M54): on the iPad this log is in a
    // Worker's console nobody is watching, and "Publish failed." alone left a
    // device failure undiagnosable.
    return json({ error: "publish_failed", detail: err instanceof Error ? err.message : String(err) }, 500);
  }
});

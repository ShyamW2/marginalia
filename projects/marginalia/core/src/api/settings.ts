import { createRouter, json, readJson } from "./http.js";
import { SettingsUpdateSchema } from "@marginalia/shared";
import { getSettings, updateSettings } from "../settings/store.js";

export const settingsRouter = createRouter("/api/settings");

settingsRouter.get("/", (_request, { db }) => {
  return json(getSettings(db));
});

settingsRouter.put("/", async (request, { db }) => {
  const parsed = SettingsUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  return json(updateSettings(db, parsed.data));
});

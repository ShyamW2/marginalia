/**
 * `/api/vault/folder`: the iOS host's own route for the vault folder (IPAD.md §1:
 * "publishing is supported to a folder the reader picks in the Files app ... held
 * through a security-scoped bookmark"). Not one of core's routes, because only a
 * host with a picker has it; the UI shows it when `vaultPicker` is true.
 *
 *   GET  → { name }  the picked folder's name, or null
 *   POST → { name, vaultPath }  presents the picker; the vault path becomes `vault:/`
 *
 * Settings keeps `vault:/` as the vault path, so core publishes through `Files`
 * exactly as it does to a path on the desktop.
 */
import { json } from "@marginalia/core/api/http.js";
import type { Db } from "@marginalia/core/platform/db.js";
import { getRawSettings, updateSettings } from "@marginalia/core/settings/store.js";
import { callPage } from "./pageCalls.js";
import { VAULT_ROOT } from "./opfsFiles.js";

export async function vaultFolderResponse(request: Request, db: Db): Promise<Response | null> {
  if (new URL(request.url).pathname !== "/api/vault/folder") return null;
  if (request.method === "GET") {
    const name = await callPage<string | null>({ op: "vault.current" });
    return json({ name: name && getRawSettings(db).vaultPath === VAULT_ROOT ? name : null });
  }
  if (request.method === "POST") {
    const name = await callPage<string | null>({ op: "vault.pick" });
    if (name) updateSettings(db, { vaultPath: VAULT_ROOT });
    return json({ name: name ?? null, vaultPath: getRawSettings(db).vaultPath });
  }
  return null;
}

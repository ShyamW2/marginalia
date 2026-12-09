// The database the suite runs against. The one place core's tests name a host.
// IPAD.md §7: `MARGINALIA_TEST_DB=wasm` runs the same suite against the iOS
// host's WASM SQLite `Db` (ios/src/worker/wasmDb.ts) instead of better-sqlite3.
import { createDb as nodeCreateDb } from "../../server/src/db.js";

export const createDb =
  process.env.MARGINALIA_TEST_DB === "wasm"
    ? (await import("../../ios/testing/wasmCreateDb.js")).createDb
    : nodeCreateDb;
export { WORKSPACE_ROOT } from "../../server/src/paths.js";

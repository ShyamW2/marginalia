/**
 * IPAD.md §7: "core/'s suite runs against better-sqlite3 and against WASM
 * SQLite." This is the second: the same `wrapDatabase` the Worker uses, over an
 * in-memory oo1 database, migrated exactly as server/src/db.ts migrates.
 * Selected by `MARGINALIA_TEST_DB=wasm` in core/testing/db.ts.
 */
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import type { Db } from "@marginalia/core/platform/db.js";
import { runMigrations } from "@marginalia/core/migrate.js";
import { configure, wrapDatabase } from "../src/worker/wasmDb.js";

const sqlite3 = await sqlite3InitModule();

export function createDb(dbPath: string): Db {
  if (dbPath !== ":memory:") throw new Error("the WASM test host only opens :memory: databases");
  const db = configure(wrapDatabase(sqlite3, new sqlite3.oo1.DB(":memory:", "c")));
  runMigrations(db);
  return db;
}

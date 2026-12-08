import Database from "better-sqlite3";
import type { Db } from "@marginalia/core/platform/db.js";
import { runMigrations } from "@marginalia/core/migrate.js";
import { DB_PATH, ensureDataDirs } from "./paths.js";
// Everything that reaches the data goes through this module, so this is where
// the Node host is installed for the server, the CLIs and the tests alike.
import "./host/install.js";

let db: Db | undefined;

/**
 * Opens a database at the given path (or ':memory:') and runs any pending
 * migrations against it. Exposed separately from getDb() so tests can spin
 * up an isolated database instead of touching the real data directory.
 */
export function createDb(dbPath: string): Db {
  const database = new Database(dbPath);
  database.pragma("journal_mode = WAL");
  database.pragma("foreign_keys = ON");
  runMigrations(database);
  return database;
}

/** Returns the singleton SQLite connection for the app's data directory. */
export function getDb(): Db {
  if (db) return db;
  ensureDataDirs();
  db = createDb(DB_PATH);
  return db;
}

/** Closes the singleton connection. Used by graceful shutdown. */
export function closeDb(): void {
  db?.close();
  db = undefined;
}

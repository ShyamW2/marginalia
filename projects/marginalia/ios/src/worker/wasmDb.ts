/**
 * core's `Db` seam (core/src/platform/db.ts) over WASM SQLite's oo1 API, with
 * better-sqlite3's semantics wherever core can see the difference:
 *
 * - **Binding.** Positional arguments, or one plain object whose keys are the
 *   parameter names *without* their `@`/`:`/`$` prefix. oo1 wants the prefix in
 *   the key, so names are resolved here from the statement's own parameters.
 * - **Results.** `get` returns a row object or `undefined`; `all` an array of
 *   row objects; blobs are `Uint8Array` (core never sees a Node `Buffer`).
 * - **Errors** carry better-sqlite3's string `code` (`SQLITE_CONSTRAINT_UNIQUE`),
 *   which `annotations/threads.ts` checks.
 * - **Transactions** nest with savepoints, as better-sqlite3's do.
 *
 * Prepared statements are cached per SQL string. Core writes `db.prepare(sql).get()`
 * inline on hot paths, and preparing afresh each time would both cost a compile
 * and leak the statement, since nothing would finalize it.
 */
import type { Database, PreparedStatement, Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import type { Db, RunResult, Statement } from "@marginalia/core/platform/db.js";

type Bindable = string | number | bigint | Uint8Array | null;

function toBindable(value: unknown): Bindable {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") return value;
  throw new TypeError(`SQLite can only bind numbers, strings, bigints, buffers, and null (got ${typeof value})`);
}

function isNamedBinding(params: unknown[]): params is [Record<string, unknown>] {
  if (params.length !== 1) return false;
  const only = params[0];
  return typeof only === "object" && only !== null && !(only instanceof Uint8Array) && !(only instanceof ArrayBuffer);
}

export function wrapDatabase(sqlite3: Sqlite3Static, database: Database): Db {
  const cache = new Map<string, PreparedStatement>();
  let depth = 0;

  function withCode<T>(fn: () => T): T {
    try {
      return fn();
    } catch (err) {
      throw withSqliteCode(sqlite3, err);
    }
  }

  function compiled(sql: string): PreparedStatement {
    let stmt = cache.get(sql);
    if (!stmt) {
      stmt = withCode(() => database.prepare(sql));
      cache.set(sql, stmt);
    }
    return stmt;
  }

  function bind(stmt: PreparedStatement, params: unknown[]): void {
    stmt.reset(true);
    if (stmt.parameterCount === 0) return;
    if (isNamedBinding(params)) {
      const values = params[0];
      for (let i = 1; i <= stmt.parameterCount; i++) {
        const name = sqlite3.capi.sqlite3_bind_parameter_name(stmt.pointer!, i);
        if (!name) throw new RangeError(`parameter ${i} has no name, but an object was bound`);
        const key = name.slice(1);
        if (!(key in values)) throw new RangeError(`Missing named parameter "${key}"`);
        stmt.bind(i, toBindable(values[key]));
      }
      return;
    }
    if (params.length > stmt.parameterCount) throw new RangeError("Too many parameter values were provided");
    if (params.length < stmt.parameterCount) throw new RangeError("Too few parameter values were provided");
    stmt.bind(params.map(toBindable));
  }

  function rowObject(stmt: PreparedStatement): Record<string, unknown> {
    const row: Record<string, unknown> = {};
    for (let i = 0; i < stmt.columnCount; i++) row[stmt.getColumnName(i)] = stmt.get(i);
    return row;
  }

  function statement(sql: string): Statement {
    return {
      run(...params) {
        return withCode((): RunResult => {
          const stmt = compiled(sql);
          try {
            bind(stmt, params);
            while (stmt.step()) {
              /* a RETURNING clause, or a statement run for its effect */
            }
          } finally {
            stmt.reset(true);
          }
          return { changes: database.changes() as number };
        });
      },
      get(...params) {
        return withCode(() => {
          const stmt = compiled(sql);
          try {
            bind(stmt, params);
            return stmt.step() ? rowObject(stmt) : undefined;
          } finally {
            stmt.reset(true);
          }
        });
      },
      all(...params) {
        return withCode(() => {
          const stmt = compiled(sql);
          const rows: unknown[] = [];
          try {
            bind(stmt, params);
            while (stmt.step()) rows.push(rowObject(stmt));
          } finally {
            stmt.reset(true);
          }
          return rows;
        });
      },
    };
  }

  return {
    prepare(sql) {
      compiled(sql); // a syntax error throws here, as better-sqlite3's does
      return statement(sql);
    },
    exec(sql) {
      withCode(() => database.exec(sql));
      return this;
    },
    pragma(source, options) {
      const rows = statement(`PRAGMA ${source}`).all() as Record<string, unknown>[];
      if (!options?.simple) return rows;
      const first = rows[0];
      return first === undefined ? undefined : Object.values(first)[0];
    },
    transaction(fn) {
      return (...args) => {
        const savepoint = `tx${depth}`;
        const outer = depth === 0;
        withCode(() => database.exec(outer ? "BEGIN" : `SAVEPOINT ${savepoint}`));
        depth++;
        try {
          const result = fn(...args);
          depth--;
          withCode(() => database.exec(outer ? "COMMIT" : `RELEASE ${savepoint}`));
          return result;
        } catch (err) {
          depth--;
          if (outer) {
            if (database.isOpen() && !sqlite3.capi.sqlite3_get_autocommit(database.pointer!)) database.exec("ROLLBACK");
          } else {
            database.exec(`ROLLBACK TO ${savepoint}`);
            database.exec(`RELEASE ${savepoint}`);
          }
          throw err;
        }
      };
    },
    close() {
      for (const stmt of cache.values()) stmt.finalize();
      cache.clear();
      database.close();
    },
  };
}

/** better-sqlite3 names the extended result code (`SQLITE_CONSTRAINT_UNIQUE`). */
export function withSqliteCode(sqlite3: Sqlite3Static, err: unknown): unknown {
  if (!(err instanceof sqlite3.SQLite3Error) || (err as { code?: unknown }).code) return err;
  const name = sqlite3.capi.sqlite3_js_rc_str(err.resultCode);
  if (name) Object.assign(err, { code: name });
  return err;
}

/** Opens and configures a database the way server/src/db.ts does, minus WAL
 * (the SAH pool VFS has no shared memory, so its journal mode is `delete`). */
export function configure(db: Db): Db {
  db.pragma("foreign_keys = ON");
  return db;
}

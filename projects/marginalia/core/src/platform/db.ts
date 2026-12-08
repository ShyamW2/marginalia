/**
 * The `Db` seam (IPAD.md §3.2): exactly the slice of better-sqlite3 this
 * codebase uses, and **synchronous** on purpose — every query site is written
 * that way, and WASM SQLite in a Worker can honour it.
 *
 * Desktop: a `better-sqlite3` Database, which satisfies this as it is.
 * iOS: WASM SQLite over an OPFS sync access handle (M53). Statements bind
 * either positional arguments or one object of `@name` parameters.
 */
export interface RunResult {
  changes: number;
}

export interface Statement {
  run(...params: unknown[]): RunResult;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface Db {
  prepare(sql: string): Statement;
  exec(sql: string): unknown;
  /** `{ simple: true }` returns the first column of the first row. */
  pragma(source: string, options?: { simple?: boolean }): unknown;
  /** Returns a function that runs `fn` in a transaction, rolling back if it throws. */
  transaction<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R;
  close(): unknown;
}

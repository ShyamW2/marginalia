// M50 probe 2: replay the recorded SQL trace (bench/trace.ts) against one database driver.
// Runs unchanged in Node on the Mac (better-sqlite3, and WASM SQLite in memory) and in the
// iPad's Worker (WASM SQLite on OPFS, and in memory), so every number in the comparison
// comes from the same statements, the same arguments and the same loop.

/** better-sqlite3: `db` is a better-sqlite3 Database. */
export function betterSqliteDriver(db) {
  const cache = new Map();
  return {
    name: "better-sqlite3",
    run(entry) {
      if (entry.method === "exec") {
        db.exec(entry.sql);
        return 0;
      }
      let stmt = cache.get(entry.sql);
      if (!stmt) cache.set(entry.sql, (stmt = db.prepare(entry.sql)));
      if (stmt.reader) {
        stmt.raw(false);
        stmt.pluck(false);
        if (entry.pluck) stmt.pluck(true);
        else if (entry.raw) stmt.raw(true);
      }
      const args = entry.args;
      switch (entry.method) {
        case "get":
          return stmt.get(...args) === undefined ? 0 : 1;
        case "all":
          return stmt.all(...args).length;
        case "iterate": {
          let n = 0;
          for (const _ of stmt.iterate(...args)) n++;
          return n;
        }
        default:
          stmt.run(...args);
          return 0;
      }
    },
    close() {},
  };
}

/** WASM SQLite (oo1 API): `db` is an oo1.DB / OpfsSAHPoolDb, `sqlite3` the module. */
export function wasmDriver(sqlite3, db, name) {
  const cache = new Map();
  const bindArgs = (stmt, args) => {
    if (args.length === 0) return;
    const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    const only = flat[0];
    if (flat.length === 1 && only !== null && typeof only === "object" && !(only instanceof Uint8Array)) {
      // better-sqlite3 takes named parameters without their prefix; SQLite wants it.
      const named = {};
      for (let i = 1; i <= stmt.parameterCount; i++) {
        const p = sqlite3.capi.sqlite3_bind_parameter_name(stmt.pointer, i);
        if (p) named[p] = only[p.slice(1)];
      }
      stmt.bind(named);
    } else {
      stmt.bind(flat);
    }
  };
  // Materialize rows the way better-sqlite3 does (objects, or the first column for pluck),
  // otherwise the WASM side skips work the native side pays for and the comparison flatters it.
  const row = (stmt, entry) => (entry.pluck ? stmt.get(0) : entry.raw ? stmt.get([]) : stmt.get({}));
  return {
    name,
    run(entry) {
      if (entry.method === "exec") {
        db.exec(entry.sql);
        return 0;
      }
      let stmt = cache.get(entry.sql);
      if (!stmt) cache.set(entry.sql, (stmt = db.prepare(entry.sql)));
      stmt.reset(true);
      bindArgs(stmt, entry.args);
      let n = 0;
      if (entry.method === "get") {
        if (stmt.step()) {
          row(stmt, entry);
          n = 1;
        }
      } else if (entry.method === "all" || entry.method === "iterate") {
        while (stmt.step()) {
          row(stmt, entry);
          n++;
        }
      } else {
        stmt.step();
      }
      stmt.reset();
      return n;
    },
    close() {
      for (const s of cache.values()) s.finalize();
      cache.clear();
    },
  };
}

/** Load a database file's bytes into an in-memory WASM SQLite database. */
export function wasmMemoryDb(sqlite3, bytes) {
  const db = new sqlite3.oo1.DB(":memory:");
  const p = sqlite3.wasm.allocFromTypedArray(bytes);
  const { capi } = sqlite3;
  const rc = capi.sqlite3_deserialize(
    db.pointer,
    "main",
    p,
    bytes.byteLength,
    bytes.byteLength,
    capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE,
  );
  if (rc !== 0) throw new Error(`sqlite3_deserialize failed: ${rc}`);
  return db;
}

const now = () => (globalThis.performance ?? Date).now();

/**
 * Replay every workload `iterations` times after `warmup` runs. Per workload: median, p95,
 * min (per single run), and the rows returned per run, which must match across drivers. A
 * mismatch means the replay is not doing the same work, and its timing should not be believed.
 *
 * Each sample repeats the workload `reps` times and divides, with `reps` chosen so a sample
 * lasts at least SAMPLE_MS. WKWebView without cross-origin isolation coarsens
 * performance.now() to 1 ms, and these workloads take 1-3 ms, so single-run timings would
 * be mostly quantization. Both sides use the same loop, so the comparison stays fair.
 */
const SAMPLE_MS = 25;
export function replayTrace(driver, trace, { iterations = 30, warmup = 3 } = {}) {
  const out = {};
  for (const w of trace.workloads) {
    let rows = 0;
    const once = () => {
      rows = 0;
      for (const e of w.entries) rows += driver.run(e);
    };
    for (let i = 0; i < warmup; i++) once();
    let reps = 1;
    for (;;) {
      const t0 = now();
      for (let r = 0; r < reps; r++) once();
      if (now() - t0 >= SAMPLE_MS || reps >= 4096) break;
      reps *= 2;
    }
    const times = [];
    for (let i = 0; i < iterations; i++) {
      const t0 = now();
      for (let r = 0; r < reps; r++) once();
      times.push((now() - t0) / reps);
    }
    times.sort((a, b) => a - b);
    out[w.name] = {
      statements: w.entries.length,
      rows,
      medianMs: round(times[Math.floor(times.length / 2)]),
      p95Ms: round(times[Math.min(times.length - 1, Math.floor(times.length * 0.95))]),
      minMs: round(times[0]),
      runs: iterations,
      repsPerSample: reps,
    };
  }
  return { driver: driver.name, workloads: out };
}

/** Cold open: time from nothing to the first statement answered. */
export function timeFirstQuery(driver, trace) {
  const t0 = now();
  driver.run(trace.workloads[0].entries[0]);
  return round(now() - t0);
}

const round = (ms) => Math.round(ms * 1000) / 1000;

// M50 probes 1 and 2: everything that touches SQLite runs here, in one Worker, because the
// OPFS SAH-pool VFS (synchronous access handles, no SharedArrayBuffer, so no COOP/COEP
// headers needed under capacitor://) only exists in a Worker, and a pool can be held by
// exactly one Worker at a time. This is the architecture IPAD.md §1 proposes for the server.
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { wasmDriver, wasmMemoryDb, replayTrace, timeFirstQuery } from "./bench-core.js";

const DURABILITY = "/durability.sqlite3";
const BENCH = "/bench.sqlite3";
const MB = 1024 * 1024;

let sqlite3;
let pool;
let poolError = null;

async function init() {
  if (!sqlite3) sqlite3 = await sqlite3InitModule();
  if (!pool && !poolError) {
    try {
      pool = await sqlite3.installOpfsSAHPoolVfs({ name: "marginalia-spike", initialCapacity: 8 });
    } catch (e) {
      poolError = `${e?.name ?? "Error"}: ${e?.message ?? e}`;
    }
  }
  if (!pool) throw new Error(`OPFS SAH pool unavailable: ${poolError}`);
}

async function storage() {
  const s = navigator.storage;
  const est = s?.estimate ? await s.estimate() : null;
  return {
    persisted: s?.persisted ? await s.persisted() : "n/a",
    usageBytes: est?.usage ?? null,
    quotaBytes: est?.quota ?? null,
  };
}

async function sha256(bytes) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomMB() {
  const b = new Uint8Array(MB);
  for (let o = 0; o < MB; o += 65536) crypto.getRandomValues(b.subarray(o, o + 65536));
  return b;
}

const ops = {
  async env() {
    let sahpool;
    try {
      await init();
      sahpool = { ok: true, files: pool.getFileNames(), capacity: pool.getCapacity() };
    } catch (e) {
      sahpool = { ok: false, error: String(e.message ?? e) };
    }
    return {
      sqlite: sqlite3?.version?.libVersion,
      sahpool,
      storage: await storage(),
      hardwareConcurrency: navigator.hardwareConcurrency,
      userAgent: navigator.userAgent,
    };
  },

  /** 50 rows of 1 MB incompressible bytes, each with its SHA-256, in one transaction. */
  async durabilityWrite({ mb = 50 } = {}) {
    await init();
    if (pool.getFileNames().includes(DURABILITY)) pool.unlink(DURABILITY);
    const t0 = performance.now();
    const db = new pool.OpfsSAHPoolDb(DURABILITY);
    db.exec(`CREATE TABLE blobs (i INTEGER PRIMARY KEY, sha TEXT NOT NULL, data BLOB NOT NULL);
             CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
             CREATE TABLE verifies (at TEXT NOT NULL, ok INTEGER NOT NULL, note TEXT);`);
    const rows = [];
    for (let i = 0; i < mb; i++) {
      const data = randomMB();
      rows.push([i, await sha256(data), data]);
    }
    db.transaction(() => {
      for (const r of rows) db.exec({ sql: "INSERT INTO blobs VALUES (?, ?, ?)", bind: r });
      db.exec({ sql: "INSERT INTO meta VALUES ('written_at', ?), ('mb', ?)", bind: [new Date().toISOString(), String(mb)] });
    });
    const pageCount = db.selectValue("PRAGMA page_count");
    const pageSize = db.selectValue("PRAGMA page_size");
    const journal = db.selectValue("PRAGMA journal_mode");
    db.close();
    return {
      writeMs: Math.round(performance.now() - t0),
      fileBytes: pageCount * pageSize,
      journal,
      poolFiles: pool.getFileNames(),
      storage: await storage(),
    };
  },

  /** Re-read and re-hash every row. Appends to `verifies`, so the log itself shows survival. */
  async durabilityVerify({ note = "" } = {}) {
    await init();
    if (!pool.getFileNames().includes(DURABILITY)) {
      return { present: false, poolFiles: pool.getFileNames(), storage: await storage() };
    }
    const t0 = performance.now();
    const db = new pool.OpfsSAHPoolDb(DURABILITY);
    let integrity = "";
    let checked = 0;
    let bad = 0;
    let meta = {};
    try {
      integrity = db.selectValue("PRAGMA integrity_check");
      meta = Object.fromEntries(db.selectArrays("SELECT k, v FROM meta"));
      const stmt = db.prepare("SELECT sha, data FROM blobs ORDER BY i");
      try {
        while (stmt.step()) {
          const sha = stmt.get(0);
          const data = stmt.get(1);
          if ((await sha256(data)) !== sha) bad++;
          checked++;
        }
      } finally {
        stmt.finalize();
      }
      const ok = integrity === "ok" && bad === 0 && checked === Number(meta.mb);
      db.exec({ sql: "INSERT INTO verifies VALUES (?, ?, ?)", bind: [new Date().toISOString(), ok ? 1 : 0, note] });
      const history = db.selectObjects("SELECT at, ok, note FROM verifies ORDER BY rowid");
      return {
        present: true,
        ok,
        integrity,
        checked,
        bad,
        writtenAt: meta.written_at,
        expectedRows: Number(meta.mb),
        verifyMs: Math.round(performance.now() - t0),
        history,
        storage: await storage(),
      };
    } finally {
      db.close();
    }
  },

  /** Probe 2: the recorded trace, on OPFS and in memory, plus import and cold-open costs. */
  async bench({ iterations = 30 } = {}) {
    await init();
    const t0 = performance.now();
    const trace = await (await fetch("/bench/trace.json")).json();
    const bytes = new Uint8Array(await (await fetch("/bench/marginalia.sqlite")).arrayBuffer());
    const fetchMs = performance.now() - t0;

    if (pool.getFileNames().includes(BENCH)) pool.unlink(BENCH);
    const t1 = performance.now();
    await pool.importDb(BENCH, bytes);
    const importMs = performance.now() - t1;

    const t2 = performance.now();
    const opfsDb = new pool.OpfsSAHPoolDb(BENCH);
    const opfs = wasmDriver(sqlite3, opfsDb, "wasm-opfs (iPad)");
    timeFirstQuery(opfs, trace);
    const firstQueryMs = performance.now() - t2; // open + prepare + first answer
    const opfsResult = replayTrace(opfs, trace, { iterations: 15 });
    opfs.close();
    opfsDb.close();

    const memDb = wasmMemoryDb(sqlite3, bytes);
    const mem = wasmDriver(sqlite3, memDb, "wasm-memory (iPad)");
    const memResult = replayTrace(mem, trace, { iterations: 15 });
    mem.close();
    memDb.close();

    return {
      dbBytes: bytes.byteLength,
      fetchMs: Math.round(fetchMs),
      importMs: Math.round(importMs),
      coldOpenAndFirstQueryMs: Math.round(firstQueryMs * 1000) / 1000,
      traceMeta: trace.meta,
      results: [opfsResult, memResult],
    };
  },

  async listFiles() {
    await init();
    return { files: pool.getFileNames(), storage: await storage() };
  },
};

self.onmessage = async ({ data: { id, op, args } }) => {
  try {
    self.postMessage({ id, ok: true, result: await ops[op](args) });
  } catch (e) {
    self.postMessage({ id, ok: false, error: `${e?.name ?? "Error"}: ${e?.message ?? e}` });
  }
};

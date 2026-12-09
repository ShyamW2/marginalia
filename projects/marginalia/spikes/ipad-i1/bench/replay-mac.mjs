// M50 probe 2, step 2 (Mac): the baseline the iPad is compared against.
//
//   node bench/replay-mac.mjs        (Node 20: the project's better-sqlite3 is built for it)
//
// Replays public/bench/trace.json with better-sqlite3 (what the server uses today) and with
// WASM SQLite in memory under Node (the same engine the iPad runs, on the Mac's CPU). The
// second number separates "WASM is slower" from "the iPad is slower". The result lands in
// public/bench/mac.json, and the iPad's probe page shows it beside its own numbers.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { betterSqliteDriver, wasmDriver, wasmMemoryDb, replayTrace } from "../src/bench-core.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const benchDir = path.resolve(here, "../public/bench");
const require = createRequire(path.resolve(here, "../../../server/package.json"));
const Database = require("better-sqlite3");

const trace = JSON.parse(fs.readFileSync(path.join(benchDir, "trace.json"), "utf8"));
const dbPath = path.join(benchDir, "marginalia.sqlite");

const native = new Database(dbPath, { readonly: true });
const nativeResult = replayTrace(betterSqliteDriver(native), trace, { iterations: 15 });
native.close();

const sqlite3 = await sqlite3InitModule();
const memDb = wasmMemoryDb(sqlite3, new Uint8Array(fs.readFileSync(dbPath)));
const wasmDrv = wasmDriver(sqlite3, memDb, "wasm-memory (node)");
const wasmResult = replayTrace(wasmDrv, trace, { iterations: 15 });
wasmDrv.close();
memDb.close();

for (const [name, r] of Object.entries(nativeResult.workloads)) {
  if (wasmResult.workloads[name].rows !== r.rows) {
    throw new Error(`row mismatch in ${name}: native ${r.rows}, wasm ${wasmResult.workloads[name].rows}`);
  }
}

const out = {
  host: { cpu: os.cpus()[0]?.model, node: process.version, sqliteWasm: sqlite3.version.libVersion },
  at: new Date().toISOString(),
  traceMeta: trace.meta,
  results: [nativeResult, wasmResult],
};
fs.writeFileSync(path.join(benchDir, "mac.json"), JSON.stringify(out, null, 2));

const pad = (s, n) => String(s).padEnd(n);
console.log(`${pad("workload", 16)}${pad("stmts", 7)}${pad("rows", 7)}${pad("native ms", 12)}${pad("wasm(node) ms", 14)}x`);
for (const [name, r] of Object.entries(nativeResult.workloads)) {
  const w = wasmResult.workloads[name];
  console.log(
    `${pad(name, 16)}${pad(r.statements, 7)}${pad(r.rows, 7)}${pad(r.medianMs, 12)}${pad(w.medianMs, 14)}${(w.medianMs / r.medianMs).toFixed(2)}`,
  );
}

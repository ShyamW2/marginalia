/**
 * M50 probe 2, step 1 (Mac): make the bench copy and record the SQL trace.
 *
 *   ../../server/node_modules/.bin/tsx bench/trace.ts     (or: npm run bench:mac)
 *
 * 1. `VACUUM INTO` a copy of the operator's real database (read-only open of the
 *    original, so the live library is never written), then scrub the copy: API keys
 *    and the vault path are blanked. The copy is gitignored (public/bench/).
 * 2. Run the REAL server code paths (buildScanData, searchResource, resolveContext)
 *    for the heaviest book through a recording proxy around better-sqlite3, and
 *    write every statement plus its arguments to public/bench/trace.json. The iPad
 *    replays exactly that trace against WASM SQLite. The SQL is not copied by hand,
 *    so it cannot drift from what the server actually runs.
 * 3. Time the same real functions end to end on the Mac (JS + SQL), so the report
 *    can say how much of each workload SQLite actually is.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { buildScanData } from "../../../server/src/annotations/scan.ts";
import { searchResource } from "../../../server/src/annotations/search.ts";
import { listHighlightsWithThreadsForResource } from "../../../server/src/annotations/highlights.ts";
import { getResourceById } from "../../../server/src/library/store.ts";
import { resolveContext } from "../../../server/src/routes/threads.ts";
import { setContextLadderDepth } from "../../../server/src/digest/ladder.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const spikeRoot = path.resolve(here, "..");
const projectRoot = path.resolve(spikeRoot, "../..");
const require = createRequire(path.join(projectRoot, "server", "package.json"));
const Database = require("better-sqlite3");

const dataDir = process.env.MARGINALIA_DATA_DIR ?? path.join(projectRoot, "data");
const source = path.join(dataDir, "marginalia.sqlite");
const outDir = path.join(spikeRoot, "public", "bench");
const copy = path.join(outDir, "marginalia.sqlite");
const SEARCH_TERM = process.env.SPIKE_SEARCH ?? "the";

fs.mkdirSync(outDir, { recursive: true });
fs.rmSync(copy, { force: true });

// -- 1. the bench copy -------------------------------------------------------
{
  const src = new Database(source, { readonly: true, fileMustExist: true });
  src.exec(`VACUUM INTO '${copy.replaceAll("'", "''")}'`);
  src.close();
  const db = new Database(copy);
  db.exec(`UPDATE provider_profiles SET anthropic_api_key = '', openai_api_key = ''`);
  db.exec(`DELETE FROM settings WHERE key IN ('vault_path')`);
  db.pragma("journal_mode = DELETE"); // one self-contained file for the app bundle
  db.close();
}

// -- 2. the recording proxy ---------------------------------------------------
type Entry = { sql: string; method: string; args: unknown[]; pluck: boolean; raw: boolean };

function recorder(real: any, log: Entry[]) {
  const wrapStmt = (stmt: any, sql: string) => {
    const flags = { pluck: false, raw: false };
    const proxy: any = new Proxy(stmt, {
      get(target, prop) {
        const value = target[prop];
        if (typeof value !== "function") return value;
        if (prop === "pluck" || prop === "raw") {
          return (on = true) => {
            flags[prop] = on;
            target[prop](on);
            return proxy;
          };
        }
        if (prop === "get" || prop === "all" || prop === "run" || prop === "iterate") {
          return (...args: unknown[]) => {
            log.push({ sql, method: prop, args, pluck: flags.pluck, raw: flags.raw });
            return target[prop](...args);
          };
        }
        return value.bind(target);
      },
    });
    return proxy;
  };
  return new Proxy(real, {
    get(target, prop) {
      const value = target[prop];
      if (prop === "prepare") return (sql: string) => wrapStmt(target.prepare(sql), sql);
      if (prop === "exec")
        return (sql: string) => {
          log.push({ sql, method: "exec", args: [], pluck: false, raw: false });
          return target.exec(sql);
        };
      if (prop === "pragma")
        return (p: string, opts?: unknown) => {
          log.push({ sql: `PRAGMA ${p}`, method: "all", args: [], pluck: false, raw: false });
          return target.pragma(p, opts);
        };
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

// -- the heaviest book, and a real highlight in it ----------------------------
const db = new Database(copy); // the copy: the depth pin below writes to it, never the original
const heaviest = db
  .prepare(
    `SELECT r.id, r.title, SUM(LENGTH(t.text)) AS chars,
            (SELECT COUNT(*) FROM highlights h WHERE h.resource_id = r.id) AS highlights
       FROM resources r JOIN resource_text t ON t.resource_id = r.id
      GROUP BY r.id ORDER BY highlights > 0 DESC, chars DESC LIMIT 1`,
  )
  .get() as { id: string; title: string; chars: number; highlights: number };
const resource = getResourceById(db, heaviest.id)!;
const highlights = listHighlightsWithThreadsForResource(db, heaviest.id);
const highlight = highlights.find((h) => h.thread) ?? highlights[0];
const provider = { capabilities: () => ({ contextTokens: 200_000, supportsCaching: true }) } as any;

const context = (d: any) => resolveContext(d, provider, getResourceById(d, heaviest.id)!, highlight as any);
// Every rung of the context ladder, pinned in turn (outside the recording), so the
// heaviest real assembly is measured rather than whichever rung the book is set to.
const workloads: Record<string, { before?: () => void; run: (d: any) => unknown }> = {
  scan: { run: (d) => buildScanData(d, heaviest.id) },
  search: { run: (d) => searchResource(d, heaviest.id, SEARCH_TERM, "word") },
  "context-off": { before: () => setContextLadderDepth(db, heaviest.id, "off"), run: context },
  "context-digest": { before: () => setContextLadderDepth(db, heaviest.id, "digest"), run: context },
  "context-full": { before: () => setContextLadderDepth(db, heaviest.id, "full"), run: context },
};

const trace: { name: string; entries: Entry[]; rows: number }[] = [];
const macJs: Record<string, { medianMs: number; p95Ms: number; runs: number }> = {};
const contextDepths: Record<string, string> = {};

for (const [name, { before, run }] of Object.entries(workloads)) {
  before?.();
  const entries: Entry[] = [];
  const result: any = run(recorder(db, entries));
  if (name.startsWith("context")) contextDepths[name] = result.contextDepth;
  trace.push({ name, entries, rows: Array.isArray(result) ? result.length : 0 });

  run(db); // warm
  const times: number[] = [];
  for (let i = 0; i < 25; i++) {
    const t0 = performance.now();
    run(db);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  macJs[name] = { medianMs: times[12], p95Ms: times[23], runs: 25 };
}
db.close();

const meta = {
  generatedAt: new Date().toISOString(),
  resource: { title: heaviest.title, chars: heaviest.chars, highlights: heaviest.highlights },
  searchTerm: SEARCH_TERM,
  contextDepths,
  dbBytes: fs.statSync(copy).size,
  macJs,
};
fs.writeFileSync(path.join(outDir, "trace.json"), JSON.stringify({ meta, workloads: trace }));
console.log(
  JSON.stringify(
    { ...meta, statements: Object.fromEntries(trace.map((w) => [w.name, w.entries.length])) },
    null,
    2,
  ),
);

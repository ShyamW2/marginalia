// M50 spike controller: wires the four probes to the page and keeps every result.
import { registerPlugin, Capacitor } from "@capacitor/core";
import { runEpubTransports, runHighlight, highlightCfi, turnPage, runSnapshot, runPdf } from "./render.js";

const SpikeNative = registerPlugin("SpikeNative");
const native = Capacitor.isNativePlatform();
const $ = (id) => document.getElementById(id);

// -- results: kept in localStorage so they survive the force-quit and reboot steps -------
const KEY = "spike.results";
const results = () => JSON.parse(localStorage.getItem(KEY) ?? "[]");
function record(probe, step, data) {
  const all = results();
  all.push({ probe, step, at: new Date().toISOString(), data });
  localStorage.setItem(KEY, JSON.stringify(all));
  console.log(`SPIKE_RESULT ${JSON.stringify({ probe, step, data })}`);
}
const show = (id, data) => ($(id).textContent = typeof data === "string" ? data : JSON.stringify(data, null, 2));

// -- the SQLite worker -----------------------------------------------------------------------
const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
let nextId = 0;
const pending = new Map();
worker.onmessage = ({ data }) => {
  const p = pending.get(data.id);
  pending.delete(data.id);
  data.ok ? p.resolve(data.result) : p.reject(new Error(data.error));
};
const call = (op, args) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, op, args });
  });

async function step(outId, probe, name, fn) {
  show(outId, `${name}…`);
  try {
    const data = await fn();
    record(probe, name, data);
    show(outId, { step: name, ...data });
    return data;
  } catch (e) {
    const data = { error: String(e.message ?? e) };
    record(probe, name, data);
    show(outId, { step: name, ...data });
    return data;
  }
}

const fmtMB = (b) => (b == null || b < 0 ? "?" : `${(b / 1048576).toFixed(0)} MB`);

async function nativeInfo() {
  return native ? SpikeNative.info() : { note: "not running in the native shell" };
}

async function refreshEnv() {
  const [env, info] = await Promise.all([call("env").catch((e) => ({ error: e.message })), nativeInfo().catch(() => ({}))]);
  const d = info.device ?? {};
  $("env").textContent =
    `${d.model ?? "browser"} ${d.system ?? ""} · RAM ${fmtMB(d.physicalMemoryBytes)} · SQLite ${env.sqlite ?? "?"} · ` +
    `SAH pool ${env.sahpool?.ok ? "ok" : "FAILED: " + (env.sahpool?.error ?? env.error)} · persisted ${env.storage?.persisted} · ` +
    `quota ${fmtMB(env.storage?.quotaBytes)} · disk free ${fmtMB(info.disk?.freeBytes)}`;
  return { env, info };
}

// -- probe 2's table -------------------------------------------------------------------------
async function benchTable(ipad) {
  let mac = null;
  try {
    mac = await (await fetch("./bench/mac.json")).json();
  } catch {}
  const cols = [...ipad.results, ...(mac?.results ?? [])];
  const names = Object.keys(ipad.results[0].workloads);
  const head = `<tr><th>workload</th><th>stmts</th><th>rows</th>${cols.map((c) => `<th>${c.driver}<br>median ms</th>`).join("")}<th>OPFS ÷ native</th></tr>`;
  const native = mac?.results.find((r) => r.driver === "better-sqlite3");
  const rows = names
    .map((n) => {
      const w0 = ipad.results[0].workloads[n];
      const ratio = native ? (w0.medianMs / native.workloads[n].medianMs).toFixed(1) + "×" : "—";
      const mismatch = native && native.workloads[n].rows !== w0.rows ? ' <span class="bad">rows differ</span>' : "";
      return `<tr><td>${n}${mismatch}</td><td>${w0.statements}</td><td>${w0.rows}</td>${cols
        .map((c) => `<td>${c.workloads[n].medianMs}</td>`)
        .join("")}<td>${ratio}</td></tr>`;
    })
    .join("");
  $("bench-table").innerHTML = `<table>${head}${rows}</table>`;
  $("bench-meta").textContent = `${ipad.traceMeta.resource.title} · ${ipad.traceMeta.resource.chars.toLocaleString()} chars · ${fmtMB(ipad.dbBytes)} DB · import ${ipad.importMs} ms · cold open ${ipad.coldOpenAndFirstQueryMs} ms`;
}

// -- probe 3 helpers -------------------------------------------------------------------------
let bookBytes = null;
let lastSelection = null;
const fixture = async (name) => new Uint8Array(await (await fetch(`./fixtures/${name}`)).arrayBuffer());

function onSelected(cfiRange, contents) {
  lastSelection = cfiRange;
  const sel = contents.window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const r = sel.getRangeAt(0).getBoundingClientRect();
  const frame = contents.document.defaultView.frameElement.getBoundingClientRect();
  const c = $("callout");
  c.style.display = "block";
  c.style.left = `${Math.max(8, frame.left + r.left + r.width / 2 - 50)}px`;
  c.style.top = `${Math.max(8, frame.top + r.top - 52)}px`;
}

// -- observations (yes / no buttons, recorded like any other result) -------------------------
for (const group of document.querySelectorAll(".obs")) {
  for (const slot of group.querySelectorAll("[data-obs]")) {
    for (const answer of ["yes", "no"]) {
      const b = document.createElement("button");
      b.textContent = answer;
      b.onclick = () => {
        const note = answer === "no" ? prompt(`Note for "${slot.previousElementSibling.textContent}" (optional)`) ?? "" : "";
        record(group.dataset.probe, `observed: ${slot.dataset.obs}`, { answer, note });
        slot.querySelectorAll("button").forEach((x) => (x.className = ""));
        b.className = answer === "yes" ? "ok" : "bad";
      };
      slot.appendChild(b);
    }
  }
}

// -- actions ---------------------------------------------------------------------------------
const actions = {
  "persist": () =>
    step("p1-out", "durability", "request persistence", async () => ({
      granted: navigator.storage?.persist ? await navigator.storage.persist() : "navigator.storage.persist unavailable",
    })),
  "dur-write": () => step("p1-out", "durability", "write 50 MB", () => call("durabilityWrite", { mb: 50 })),
  "dur-verify": () =>
    step("p1-out", "durability", `verify (${$("verify-note").value})`, () =>
      call("durabilityVerify", { note: $("verify-note").value }),
    ),
  "ballast-fill": () => {
    if (!native) return show("p1-out", "Fill disk needs the native shell.");
    if (fillRunning) return show("p1-out", "A fill is already running.");
    const leaveMB = Number($("leave-mb").value) || 500;
    if (!confirm(`Fill this iPad's storage until only ${leaveMB} MB is free? Use Release afterwards (or delete the app).`)) return;
    // Round 2 ran two fills at once and a Release mid-fill, which broke each fill's accounting.
    fillRunning = true;
    show("p1-out", "Filling… (Fill and Release are locked until it finishes)");
    return Promise.resolve(
      step("p1-out", "durability", `fill disk (leave ${leaveMB} MB)`, () => SpikeNative.fillBallast({ leaveMB })),
    ).finally(() => (fillRunning = false));
  },
  "ballast-release": () => {
    if (fillRunning) return show("p1-out", "A fill is still running: wait for its result before releasing.");
    return native && step("p1-out", "durability", "release ballast", () => SpikeNative.releaseBallast());
  },
  "disk": async () => {
    const info = await nativeInfo();
    const storage = (await call("listFiles").catch((e) => ({ error: e.message }))) ?? {};
    show("p1-out", { ...info, opfs: storage });
    show("p4-out", { memory: info.memory, disk: info.disk });
  },

  "bench": async () => {
    const r = await step("p2-out", "bench", "replay trace", () => call("bench", { iterations: 30 }));
    if (r?.results) await benchTable(r);
  },

  "epub-transports": async () => {
    bookBytes = bookBytes ?? (await fixture("alice-in-wonderland.epub"));
    await step("p3-out", "render", "epub transports", () => runEpubTransports($("viewer"), bookBytes));
  },
  "prev": () => turnPage(-1),
  "next": () => turnPage(1),
  "highlight": () => step("p3-out", "render", "programmatic highlight", () => runHighlight(onSelected)),
  "snapshot": () => step("p3-out", "render", "page snapshot", () => runSnapshot($("snap"))),
  "pdf": async () => {
    const bytes = await fixture("pdf-renderer-sample.pdf");
    await step("p3-out", "render", "pdf.js page 1", () => runPdf($("pdf"), bytes));
  },
  "callout-hl": () => {
    if (lastSelection) highlightCfi(lastSelection);
    $("callout").style.display = "none";
  },

  "open-real": () => {
    const url = $("mac-url").value.trim();
    if (!/^https?:\/\//.test(url)) return show("p4-out", "Enter the Mac dev server URL, starting with http:// or https://");
    localStorage.setItem("spike.macUrl", url);
    record("memory", "open real app", { url });
    location.href = url;
  },
  // Recorded, not just shown: round 3 lost the log because Copy results only exports records.
  "loads": async () => {
    if (!native) return show("p4-out", "native shell only");
    const log = await SpikeNative.loads();
    record("memory", "load log", log);
    show("p4-out", log);
  },
  "clear-loads": async () => native && (await SpikeNative.clearLoads(), show("p4-out", "load log cleared")),

  "copy-json": () => copy(JSON.stringify(results(), null, 2)),
  "copy-md": () => copy(markdown()),
  "clear-results": () => confirm("Clear every recorded result?") && (localStorage.removeItem(KEY), show("p1-out", "cleared")),
};

function markdown() {
  const lines = ["### M50 spike results", "", `_${$("env").textContent}_`, ""];
  for (const r of results()) lines.push(`- **${r.probe} · ${r.step}** (${r.at})`, "  ```json", "  " + JSON.stringify(r.data), "  ```");
  return lines.join("\n");
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    show("p1-out", `Copied ${text.length.toLocaleString()} characters.`);
  } catch {
    show("p1-out", text); // fall back to something selectable
  }
}

let fillRunning = false;
document.addEventListener("click", (e) => {
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act && actions[act]) actions[act]();
});
$("epub-file").addEventListener("change", async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  bookBytes = new Uint8Array(await f.arrayBuffer());
  record("render", "picked book", { name: f.name, bytes: f.size });
  actions["epub-transports"]();
});
$("mac-url").value = localStorage.getItem("spike.macUrl") ?? "";

// -- boot ------------------------------------------------------------------------------------
const boot = await refreshEnv();
record("env", "boot", { env: boot.env, device: boot.info.device, disk: boot.info.disk });

// Simulator / unattended runs: SIMCTL_CHILD_SPIKE_AUTORUN=durability,bench,render
const autorun = (window.__SPIKE_AUTORUN__ ?? new URLSearchParams(location.search).get("autorun") ?? "")
  .split(",")
  .filter(Boolean);
for (const what of autorun) {
  if (what === "durability") {
    await actions["dur-write"]();
    await actions["dur-verify"]();
  } else if (what === "verify") {
    await actions["dur-verify"]();
  } else if (what === "bench") {
    await actions["bench"]();
  } else if (what === "render") {
    await actions["epub-transports"]();
    await actions["highlight"]();
    await actions["snapshot"]();
    await actions["pdf"]();
  }
}
if (autorun.length) {
  const last = { durability: "p1", verify: "p1", bench: "p2", render: "p3" }[autorun.at(-1)];
  if (last) $(last).scrollIntoView();
  console.log("SPIKE_AUTORUN_DONE");
}

// M50 probe 3: epub.js and pdf.js inside WKWebView, under capacitor://.
//
// Three questions, each answered by a measurement rather than a look:
//  1. Which transport can hand epub.js a book? The real EpubRenderer calls
//     ePub("/api/resources/:id/file") and epub.js fetches with XMLHttpRequest, so the
//     fetch-only /api interceptor IPAD.md §3.3 proposes may never see that request.
//     Modes: ArrayBuffer, blob URL, /api via a fetch-only interceptor, /api via an XHR shim.
//  2. Do highlighting and selection work? (marks-pane SVG count; the `selected` event)
//  3. Does the REAL page snapshot (web/src/reader/pageSnapshot.ts, imported, not copied)
//     produce an untainted bitmap of the right extent with ink in it? PAGE_CURL.md §5's
//     open fifth failure is "≈2x, cropped to a band, gaps above and below" on iPad.
import ePub from "epubjs";
import { capturePageSnapshot, captureViewport } from "../../../web/src/reader/pageSnapshot.ts";

// pageSnapshot.ts's own cap (MAX_CAPTURE_SCALE, not exported): the bitmap is min(dpr, 1.5)x.
const MAX_CAPTURE_SCALE = 1.5;
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const withTimeout = (p, ms, label) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout after ${ms} ms (${label})`)), ms))]);

// -- /api interceptors (installed only for the duration of one mode) ---------------------
const API_PATH = "/api/spike/book.epub";

function installFetchInterceptor(bytes) {
  const real = window.fetch;
  let hits = 0;
  window.fetch = (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    if (url.pathname.startsWith("/api/")) {
      hits++;
      return Promise.resolve(new Response(bytes.slice(0), { headers: { "content-type": "application/epub+zip" } }));
    }
    return real(input, init);
  };
  return { hits: () => hits, uninstall: () => (window.fetch = real) };
}

function installXhrShim(bytes) {
  const proto = XMLHttpRequest.prototype;
  const realOpen = proto.open;
  const realSend = proto.send;
  let hits = 0;
  proto.open = function (method, url, ...rest) {
    this.__spikeApi = new URL(url, location.href).pathname.startsWith("/api/");
    return realOpen.call(this, method, url, ...rest);
  };
  proto.send = function (body) {
    if (!this.__spikeApi) return realSend.call(this, body);
    hits++;
    // Answer with the bytes as if from the network, in the shape epub.js reads.
    const xhr = this;
    const buf = bytes.slice(0).buffer;
    const define = (k, v) => Object.defineProperty(xhr, k, { configurable: true, get: () => v });
    setTimeout(() => {
      define("readyState", 4);
      define("status", 200);
      define("response", xhr.responseType === "blob" ? new Blob([buf]) : buf);
      define("responseURL", location.origin + API_PATH);
      xhr.onreadystatechange?.call(xhr);
      xhr.onload?.call(xhr, new ProgressEvent("load"));
      xhr.dispatchEvent(new ProgressEvent("load"));
      xhr.dispatchEvent(new ProgressEvent("loadend"));
    }, 0);
  };
  return { hits: () => hits, uninstall: () => ((proto.open = realOpen), (proto.send = realSend)) };
}

// -- epub.js ------------------------------------------------------------------------------
let current = null; // { book, rendition, el }

function destroyCurrent() {
  try {
    current?.rendition?.destroy();
    current?.book?.destroy();
  } catch {}
  current = null;
}

async function openEpub(el, source, opts) {
  destroyCurrent();
  el.innerHTML = "";
  const t0 = performance.now();
  const book = ePub(source, opts);
  const rendition = book.renderTo(el, {
    width: "100%",
    height: "100%",
    flow: "paginated",
    manager: "default",
    spread: "none",
    allowScriptedContent: false,
  });
  current = { book, rendition, el };
  await withTimeout(book.ready, 10000, "book.ready");
  const readyMs = performance.now() - t0;
  // Skip a cover-only first section so there is text to select and snapshot.
  const spine = book.spine.spineItems;
  const target = spine[Math.min(2, spine.length - 1)]?.href;
  await withTimeout(rendition.display(target), 10000, "rendition.display");
  return { readyMs: Math.round(readyMs), displayMs: Math.round(performance.now() - t0), sections: spine.length };
}

/** Probe 3a: every transport, one after another, each recorded yes/no with timings. */
export async function runEpubTransports(el, bytes) {
  const results = {};
  const attempt = async (name, fn) => {
    try {
      results[name] = { ok: true, ...(await fn()) };
    } catch (e) {
      results[name] = { ok: false, error: String(e.message ?? e) };
    }
  };

  await attempt("arraybuffer", () => openEpub(el, bytes.slice(0).buffer));

  await attempt("blob-url", async () => {
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/epub+zip" }));
    try {
      return await openEpub(el, url, { openAs: "epub" });
    } finally {
      URL.revokeObjectURL(url);
    }
  });

  await attempt("api-fetch-interceptor-only", async () => {
    const icpt = installFetchInterceptor(bytes);
    try {
      const r = await openEpub(el, API_PATH, { openAs: "epub" });
      return { ...r, fetchHits: icpt.hits() };
    } catch (e) {
      throw new Error(`${e.message}; fetch interceptor hits: ${icpt.hits()}`);
    } finally {
      icpt.uninstall();
    }
  });

  await attempt("api-xhr-shim", async () => {
    const shim = installXhrShim(bytes);
    try {
      const r = await openEpub(el, API_PATH, { openAs: "epub" });
      return { ...r, xhrHits: shim.hits() };
    } finally {
      shim.uninstall();
    }
  });

  // Leave a working rendition on screen for the selection, highlight and snapshot probes.
  if (!current || !results["arraybuffer"]?.ok) await openEpub(el, bytes.slice(0).buffer).catch(() => {});
  return results;
}

/** Probe 3b: a programmatic highlight on the first paragraph, plus the live selection hook. */
export async function runHighlight(onSelected) {
  if (!current) throw new Error("no rendition: run the transports first");
  const { rendition, el } = current;
  rendition.on("selected", (cfiRange, contents) => onSelected(cfiRange, contents));
  const contents = rendition.getContents()[0];
  const doc = contents.document;
  const p = [...doc.querySelectorAll("p")].find((n) => n.textContent.trim().length > 40);
  if (!p) throw new Error("no paragraph with text in the displayed section");
  const range = doc.createRange();
  range.selectNodeContents(p);
  const cfi = contents.cfiFromRange(range);
  rendition.annotations.highlight(cfi, {}, () => {}, "spike-hl", { fill: "#e0a96d", "fill-opacity": "0.35" });
  await new Promise((r) => setTimeout(r, 300));
  const marks = el.querySelectorAll("svg g.spike-hl, svg .spike-hl").length;
  return { cfi, marks, ok: marks > 0 };
}

export function highlightCfi(cfi) {
  current?.rendition.annotations.highlight(cfi, {}, () => {}, "spike-hl", { fill: "#7aa37a", "fill-opacity": "0.35" });
}

export async function turnPage(dir) {
  if (!current) return;
  await (dir > 0 ? current.rendition.next() : current.rendition.prev());
}

/** Probe 3c: the real capture, measured: extent vs. what pageSnapshot.ts itself intends
 * (its own captureViewport x min(dpr, 1.5)), taint, and ink. The M31 "2x band" fault is in
 * how a consumer lays this bitmap out, so the operator also compares it with the live page. */
export async function runSnapshot(previewImg) {
  if (!current) throw new Error("no rendition: run the transports first");
  const { el } = current;
  const frame = el.querySelector("iframe");
  const vp = captureViewport(el, frame);
  const dpr = window.devicePixelRatio;
  const scale = Math.min(dpr || 1, MAX_CAPTURE_SCALE);
  const expected = { w: Math.round(vp.width * scale), h: Math.round(vp.height * scale) };
  const t0 = performance.now();
  const dataUrl = await capturePageSnapshot(el);
  const captureMs = Math.round(performance.now() - t0);
  if (!dataUrl) return { ok: false, captureMs, error: "capturePageSnapshot returned null (threw or timed out)" };

  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  previewImg.src = dataUrl;

  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  let px;
  try {
    px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  } catch (e) {
    return { ok: false, captureMs, tainted: true, error: String(e) };
  }
  // Paper = the most common opaque colour (quantized); ink = anything far from it.
  const hist = new Map();
  for (let i = 0; i < px.length; i += 16) {
    if (px[i + 3] < 8) continue;
    const k = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3);
    hist.set(k, (hist.get(k) ?? 0) + 1);
  }
  const mode = [...hist.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const paper = [((mode >> 10) & 31) << 3, ((mode >> 5) & 31) << 3, (mode & 31) << 3];
  let ink = 0;
  let transparent = 0;
  let firstInkRow = -1;
  let lastInkRow = -1;
  for (let y = 0; y < canvas.height; y++) {
    let rowInk = false;
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4;
      if (px[i + 3] < 8) {
        transparent++;
        continue;
      }
      if (Math.abs(px[i] - paper[0]) + Math.abs(px[i + 1] - paper[1]) + Math.abs(px[i + 2] - paper[2]) > 96) {
        ink++;
        rowInk = true;
      }
    }
    if (rowInk) {
      if (firstInkRow < 0) firstInkRow = y;
      lastInkRow = y;
    }
  }
  const total = canvas.width * canvas.height;
  const extentOk = img.naturalWidth === expected.w && img.naturalHeight === expected.h;
  const inkPct = Math.round((ink / total) * 10000) / 100;
  return {
    ok: extentOk && inkPct > 0.5 && inkPct < 40 && transparent === 0,
    captureMs,
    tainted: false,
    extentOk,
    viewportCss: { w: vp.width, h: vp.height, scrollX: vp.scrollX },
    dpr,
    scale,
    expected,
    image: { w: img.naturalWidth, h: img.naturalHeight },
    paper: `rgb(${paper.join(",")})`,
    inkPct,
    transparentPct: Math.round((transparent / total) * 10000) / 100,
    inkRows: { first: firstInkRow, last: lastInkRow, of: canvas.height },
  };
}

// -- pdf.js -------------------------------------------------------------------------------
export async function runPdf(canvas, bytes) {
  const t0 = performance.now();
  const loadingTask = getDocument({ data: bytes.slice(0) });
  const doc = await withTimeout(loadingTask.promise, 15000, "getDocument");
  const openMs = performance.now() - t0;
  const page = await doc.getPage(1);
  const dpr = window.devicePixelRatio;
  const base = page.getViewport({ scale: 1 });
  const scale = (canvas.parentElement.clientWidth / base.width) * dpr;
  const vp = page.getViewport({ scale });
  canvas.width = Math.floor(vp.width);
  canvas.height = Math.floor(vp.height);
  canvas.style.width = `${Math.floor(vp.width / dpr)}px`;
  const t1 = performance.now();
  await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp, canvas }).promise;
  const renderMs = performance.now() - t1;
  const text = await page.getTextContent();
  const result = {
    ok: true,
    pages: doc.numPages,
    openMs: Math.round(openMs),
    renderPage1Ms: Math.round(renderMs),
    textItems: text.items.length,
    workerSrc: String(pdfWorkerUrl),
  };
  await loadingTask.destroy(); // pdfjs 6: the task owns teardown, not the document
  return result;
}

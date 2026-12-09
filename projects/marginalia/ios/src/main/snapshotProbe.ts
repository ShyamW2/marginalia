/**
 * M54: M50's automated page-snapshot check, re-run inside the app against the
 * real reader (M50 measured 4.62% transparent pixels in `WKWebView` only; M50.5
 * saw no hole in Safari after B5b). With a book open, in the Web Inspector
 * console attached to the app:
 *
 *     await __marginaliaSnapshotProbe()
 *
 * `transparentPct` near 0 closes TASKS.md M54's snapshot item. This reads the
 * page and changes nothing, so it is left installed rather than built per run.
 * The logic is the spike's (spikes/ipad-i1/src/render.js `runSnapshot`).
 */
import { capturePageSnapshot } from "../../../web/src/reader/pageSnapshot.js";

export interface PixelStats {
  inkPct: number;
  transparentPct: number;
  paper: string;
  inkRows: { first: number; last: number; of: number };
}

/** Paper is the most common opaque colour (quantized); ink is anything far
 * from it; a pixel with alpha < 8 is a hole the curl would show. */
export function pixelStats(px: Uint8ClampedArray, width: number, height: number): PixelStats {
  const hist = new Map<number, number>();
  for (let i = 0; i < px.length; i += 16) {
    if (px[i + 3] < 8) continue;
    const k = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3);
    hist.set(k, (hist.get(k) ?? 0) + 1);
  }
  const mode = [...hist.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const paper = [((mode >> 10) & 31) << 3, ((mode >> 5) & 31) << 3, (mode & 31) << 3];
  let ink = 0;
  let transparent = 0;
  let first = -1;
  let last = -1;
  for (let y = 0; y < height; y++) {
    let rowInk = false;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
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
      if (first < 0) first = y;
      last = y;
    }
  }
  const total = Math.max(1, width * height);
  return {
    inkPct: Math.round((ink / total) * 10000) / 100,
    transparentPct: Math.round((transparent / total) * 10000) / 100,
    paper: `rgb(${paper.join(",")})`,
    inkRows: { first, last, of: height },
  };
}

/** The element epub.js rendered into: the parent of its `.epub-container`.
 * A debugging probe may lean on that class; the reader itself never does. */
function readerContainer(): HTMLElement | null {
  return (document.querySelector(".epub-container")?.parentElement as HTMLElement | null) ?? null;
}

export async function snapshotProbe(container: HTMLElement | null = readerContainer()) {
  if (!container) return { ok: false, error: "no open book (no .epub-container)" };
  const t0 = performance.now();
  const dataUrl = await capturePageSnapshot(container);
  const captureMs = Math.round(performance.now() - t0);
  if (!dataUrl) return { ok: false, captureMs, error: "capturePageSnapshot returned null" };
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { ok: false, captureMs, error: "no 2d context" };
  ctx.drawImage(img, 0, 0);
  let px: Uint8ClampedArray;
  try {
    px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  } catch (err) {
    return { ok: false, captureMs, tainted: true, error: String(err) };
  }
  const stats = pixelStats(px, canvas.width, canvas.height);
  return {
    ok: stats.transparentPct === 0 && stats.inkPct > 0.5 && stats.inkPct < 40,
    captureMs,
    dpr: window.devicePixelRatio,
    image: { w: canvas.width, h: canvas.height },
    ...stats,
  };
}

export function installSnapshotProbe(): void {
  (globalThis as { __marginaliaSnapshotProbe?: typeof snapshotProbe }).__marginaliaSnapshotProbe = snapshotProbe;
}

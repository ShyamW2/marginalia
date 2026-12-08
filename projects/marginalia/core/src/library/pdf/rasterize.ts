/**
 * PDF.md §3 / decisions.md 2026-09-03: rasterization (equation bands,
 * figures) goes through the host's `Canvas` seam — `@napi-rs/canvas` on the
 * desktop, `OffscreenCanvas` in a Worker.
 *
 * ⚠️ Rasterization degrades, never fails the import (PDF.md §3 ⚠️). If the
 * canvas is unavailable or throws, every function here returns null and
 * logs once per page rather than throwing — extraction continues text-only.
 */
import { getHost } from "../../platform/host.js";

let warnedOnce = false;

function warnDegraded(err: unknown): void {
  if (warnedOnce) return;
  warnedOnce = true;
  console.warn(
    "[pdf] rasterization degraded — continuing text-only for this and any later figures/equations:",
    err instanceof Error ? err.message : err,
  );
}

// Minimal shape of what we need from a pdfjs PDFPageProxy — avoids a hard
// type dependency on pdfjs-dist's own types here.
export interface RenderablePage {
  getViewport(params: { scale: number }): { width: number; height: number };
  render(params: { canvasContext: unknown; viewport: unknown }): { promise: Promise<void> };
}

// Bumped 2×→4× 2026-09-09 (M43 §F1, PDF.md §3.5 amended 2026-09-08): 2× was
// tuned for legibility at the extractor's own default render, not against a
// HiDPI reading surface, and read soft next to the native pane once M43 §B's
// canvas fix made *that* pane DPR-correct. Fixed (not per-viewer-DPR-aware)
// on purpose — the PNG is generated once at import and read by every
// viewer/device that opens the book afterward.
const RASTER_SCALE = 4;

/** Renders a full page to a PNG buffer at `RASTER_SCALE`, once, so individual
 *  regions can be cropped from it. Null on any failure (degraded). */
export async function renderPageToBuffer(
  page: RenderablePage,
): Promise<{ png: Uint8Array; scale: number; pageWidth: number; pageHeight: number } | null> {
  try {
    const unscaledViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: RASTER_SCALE });
    const surface = await getHost().canvas.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvasContext: surface.context, viewport }).promise;
    const png = await surface.toPng();
    return {
      png,
      scale: RASTER_SCALE,
      pageWidth: unscaledViewport.width,
      pageHeight: unscaledViewport.height,
    };
  } catch (err) {
    warnDegraded(err);
    return null;
  }
}

/** Crops a region (PDF user space, origin bottom-left) out of a
 *  full-page raster (canvas pixel space, origin top-left) to its own PNG. */
export async function cropRegion(
  fullPagePng: Uint8Array,
  scale: number,
  pageHeight: number,
  region: { x0: number; x1: number; y0: number; y1: number },
): Promise<Uint8Array | null> {
  try {
    const { canvas } = getHost();
    const image = await canvas.decodePng(fullPagePng);

    const cx0 = region.x0 * scale;
    const cx1 = region.x1 * scale;
    // PDF y grows upward from the bottom; canvas y grows downward from the
    // top — flip, and region.y1 (the higher PDF y) becomes the smaller
    // (top) canvas y.
    const cy0 = (pageHeight - region.y1) * scale;
    const cy1 = (pageHeight - region.y0) * scale;

    const width = Math.max(1, Math.round(cx1 - cx0));
    const height = Math.max(1, Math.round(cy1 - cy0));

    const surface = await canvas.create(width, height);
    surface.context.drawImage(image as never, -cx0, -cy0);
    return await surface.toPng();
  } catch (err) {
    warnDegraded(err);
    return null;
  }
}

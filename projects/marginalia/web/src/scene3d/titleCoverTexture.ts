import { CanvasTexture, LinearFilter, SRGBColorSpace } from "three";
import type { SpinePalette } from "./coverPalette.js";
import { LruCache } from "./lruCache.js";

/**
 * The front board of a book with no cover art: its binding cloth, with the
 * title lettered near the head (M56 device feedback, 2026-12-14: "if there is
 * no cover loaded, we can have the book title rendered on the top").
 *
 * Before this, a coverless book was a plain dyed board, identifiable only from
 * its spine. The DOM tile (`library/BookCover.tsx`) letters the same title the
 * same way, so a coverless book looks like itself on every surface.
 *
 * Painted like `spineTexture.ts`: same cloth colour, same ink, same serif.
 * `CanvasTexture` keeps three's default `flipY`, so canvas row 0 is the head
 * of the cover, as it is for a real cover image.
 */

const FONT_STACK = `"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif`;
/** Wide enough that the lettering stays crisp at the Desk's largest cover
 * (168 CSS px on a 2× screen); the cover art itself is capped at 576 on the
 * long edge (`useCoverTexture.ts`), and this stays under that. */
const CANVAS_WIDTH = 384;
const MAX_LINES = 4;

const MAX_CACHED = 120;
const cache = new LruCache<string, CanvasTexture>(MAX_CACHED, (texture) => texture.dispose());

/**
 * Greedy word wrap into at most `maxLines`, at the largest font size from
 * `sizes` that fits. Exported for tests; `measure` is the canvas's own.
 */
export function wrapTitle(
  title: string,
  maxWidth: number,
  sizes: number[],
  measure: (text: string, fontPx: number) => number,
  maxLines = MAX_LINES,
): { fontPx: number; lines: string[] } {
  const words = title.trim().split(/\s+/).filter(Boolean);
  let last: { fontPx: number; lines: string[] } = { fontPx: sizes[sizes.length - 1] ?? 12, lines: [] };
  for (const fontPx of sizes) {
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (!line || measure(candidate, fontPx) <= maxWidth) line = candidate;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    const fits = lines.length <= maxLines && lines.every((l) => measure(l, fontPx) <= maxWidth);
    last = { fontPx, lines };
    if (fits) return last;
  }
  // Nothing fit: the smallest size, truncated to the line budget.
  if (last.lines.length > maxLines) {
    last.lines = last.lines.slice(0, maxLines);
    last.lines[maxLines - 1] = `${last.lines[maxLines - 1]}…`;
  }
  return last;
}

function paint(title: string, palette: SpinePalette, aspect: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const width = CANVAS_WIDTH;
  const height = Math.round(CANVAS_WIDTH * aspect);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = palette.binding;
  ctx.fillRect(0, 0, width, height);

  // A quiet frame inset from the edge, like a blind-stamped border.
  ctx.strokeStyle = palette.ink;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 2;
  const inset = width * 0.07;
  ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  ctx.globalAlpha = 1;

  const textWidth = width - inset * 4;
  const sizes = [40, 36, 32, 28, 25, 22, 20, 18];
  const set = wrapTitle(title, textWidth, sizes, (text, fontPx) => {
    ctx.font = `500 ${fontPx}px ${FONT_STACK}`;
    return ctx.measureText(text).width;
  });

  ctx.fillStyle = palette.ink;
  ctx.font = `500 ${set.fontPx}px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const lineHeight = set.fontPx * 1.18;
  const top = height * 0.16;
  set.lines.forEach((line, i) => ctx.fillText(line, width / 2, top + i * lineHeight));

  // The rule under the title, as on the spine.
  const ruleY = top + set.lines.length * lineHeight + set.fontPx * 0.5;
  ctx.globalAlpha = 0.6;
  ctx.fillRect(width * 0.38, ruleY, width * 0.24, 2);
  ctx.globalAlpha = 1;
  return canvas;
}

/**
 * The lettered cover for a coverless book, cached per title, binding and
 * aspect. `null` when there is no 2D canvas (jsdom under test), so `Book3D`
 * keeps its plain board.
 */
export function titleCoverTexture(
  resourceId: string,
  title: string,
  palette: SpinePalette,
  aspect: number,
): CanvasTexture | null {
  const key = [resourceId, title, palette.binding, palette.ink, aspect.toFixed(3)].join("|");
  const cached = cache.get(key);
  if (cached) return cached;
  const canvas = paint(title, palette, aspect);
  if (!canvas.getContext("2d")) return null;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  cache.set(key, texture);
  return texture;
}

/**
 * M56: the open highlight, painted *behind* the glyphs.
 *
 * The open highlight lifts to `hoverFillOpacity` (0.95 on paper). The SVG
 * marks sit in the parent document, laid over the section `<iframe>`, and the
 * glyphs stay legible only because the mark is `multiply`-blended. In the iOS
 * app's `WKWebView` that blend doesn't composite across the iframe (the
 * operator's device run, 2026-12-14: `mixBlendMode` computes to `multiply`,
 * and the text under the open mark is still hidden). There, the mark is a 95%
 * block of colour over the text.
 *
 * So the open mark's colour is painted inside the section document, with the
 * CSS Custom Highlight API (`::highlight()`). That paints under the text, the
 * same layer as `::selection`. The SVG rect for that mark drops to its resting
 * wash: it stays the hit-test target, and resting marks are unchanged.
 *
 * Built from the same `Range` the mark's CFI resolves to.
 */

export const ACTIVE_HIGHLIGHT_NAME = "mg-active";
const STYLE_ID = "marginalia-active-highlight";

/** Where the Custom Highlight API is missing, nothing paints behind the
 *  glyphs, so the SVG lift is capped instead (M56's fallback). */
export const ACTIVE_FALLBACK_OPACITY_CAP = 0.5;

type HighlightWindow = Window & {
  CSS?: { highlights?: Map<string, unknown> };
  Highlight?: new (...ranges: Range[]) => unknown;
};

/** Safari 17.2+, Chromium 105+, Firefox 140+. */
export function supportsHighlightApi(win: Window | null | undefined): boolean {
  const w = win as HighlightWindow | null | undefined;
  return Boolean(w?.CSS?.highlights && typeof w.Highlight === "function");
}

/** The rule that colours the named highlight. Only `background-color` (and
 *  `color`) apply to `::highlight`; the text keeps its own colour. */
export function activeHighlightCss(color: string, opacity: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, opacity)) * 100);
  return `::highlight(${ACTIVE_HIGHLIGHT_NAME}) { background-color: color-mix(in srgb, ${color} ${pct}%, transparent); }`;
}

/** Removes the active paint from one section document. Safe to call on any
 *  document, painted or not. True when there was a paint to remove. */
export function clearActiveBehind(doc: Document): boolean {
  const win = doc.defaultView as HighlightWindow | null;
  return win?.CSS?.highlights?.delete(ACTIVE_HIGHLIGHT_NAME) ?? false;
}

/** Paints `range` behind the glyphs of its own document. Returns false when
 *  that document's window has no Custom Highlight API. */
export function paintActiveBehind(range: Range, color: string, opacity: number): boolean {
  const doc = range.startContainer.ownerDocument;
  const win = doc?.defaultView as HighlightWindow | null | undefined;
  if (!doc || !win || !supportsHighlightApi(win)) return false;
  let style = doc.getElementById(STYLE_ID);
  if (!style) {
    style = doc.createElement("style");
    style.id = STYLE_ID;
    (doc.head ?? doc.documentElement).appendChild(style);
  }
  const css = activeHighlightCss(color, opacity);
  if (style.textContent !== css) style.textContent = css;
  const HighlightCtor = win.Highlight!;
  win.CSS!.highlights!.set(ACTIVE_HIGHLIGHT_NAME, new HighlightCtor(range));
  return true;
}

/**
 * Forces the section document to repaint.
 *
 * ⚠️ Found on the device (operator, 2026-12-14): in the iOS app's
 * `WKWebView`, registering the highlight didn't repaint the section iframe.
 * The text stayed buried until something else repainted that region, such
 * as dragging the annotation panel across it. Desktop WebKit repaints
 * correctly. A one-frame opacity change on `<body>` makes the engine repaint
 * the whole section, and 0.9999 can't be seen. Called on every paint and on
 * every clear, because a stale clear (a strong colour left behind after the
 * panel closes) would be the same bug in reverse.
 */
export function nudgeRepaint(doc: Document): void {
  const body = doc.body;
  const win = doc.defaultView;
  if (!body || !win) return;
  // A nudge already in flight owns the restore, so a second one inside the
  // same two frames doesn't capture 0.9999 as the value to put back.
  if (nudging.has(doc)) return;
  nudging.add(doc);
  const previous = body.style.opacity;
  body.style.opacity = "0.9999";
  win.requestAnimationFrame(() => {
    win.requestAnimationFrame(() => {
      body.style.opacity = previous;
      nudging.delete(doc);
    });
  });
}

const nudging = new WeakSet<Document>();

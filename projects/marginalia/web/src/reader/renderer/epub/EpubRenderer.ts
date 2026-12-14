import ePub, { EpubCFI } from "epubjs";
import type { Book, Contents, Location, Rendition } from "epubjs";
// M24.1 B: side-effect only — patches marks-pane's shared Highlight
// prototype before any mark is drawn. See marksPanePatch.ts.
import "./marksPanePatch.js";
import type { HighlightKind, HighlightWithThread } from "@marginalia/shared";
import { resolveAnchor, type RangeLike } from "../../anchorResolution.js";
import { getSelectionContext, rangeFromTextOffsets } from "../../selectionContext.js";
import { audioTintStyle, hoverFillOpacity, markStyleForKind, searchMarkStyle } from "../../highlightKinds.js";
import {
  ACTIVE_FALLBACK_OPACITY_CAP,
  clearActiveBehind,
  nudgeRepaint,
  paintActiveBehind,
  supportsHighlightApi,
} from "./activeMarkBehind.js";
import {
  chapterPageFromGeometry,
  decideTurn,
  installTurnFix,
  readScrollGeometry,
  readTurnGeometry,
  scrollPageFromGeometry,
  scrollProgressFromGeometry,
  shownSectionIndex,
  type PaginatedManager,
} from "../../pageTurn.js";
import { computeReaderGap, epubSpreadSetting, SPREAD_MIN_WIDTH } from "../../readerGeometry.js";
import { buildToc, type TocEntry } from "./toc.js";
import { hardenSectionDocument } from "./sectionSandbox.js";
import { sectionTouchRules } from "./sectionTouch.js";
import type {
  Locator,
  ReaderThemeVars,
  RendererCapabilities,
  RendererEvents,
  RendererOptions,
  ResourceRenderer,
} from "../types.js";

export const HIGHLIGHT_MARK_CLASS = "marginalia-highlight";
// M24: the find bar's own mark class — never shares cfiOwners' highlight
// ownership bookkeeping (a search mark and a highlight mark can legitimately
// coexist at the same CFI) and is cleared as a whole rather than diffed.
const SEARCH_MARK_CLASS = "marginalia-search-mark";
// M21: the playing sentence's mark — a distinct class from
// HIGHLIGHT_MARK_CLASS (never shares cfiOwners' ownership bookkeeping;
// exactly one tint is ever live, and it's ephemeral, not a real highlight a
// click should open a thread on).
const AUDIO_TINT_MARK_CLASS = "marginalia-audio-tint";
const SELECTION_CONTEXT_MAX_LEN = 64;
const LOCATIONS_CHAR_STEP = 1600;

// epub.js's View typings don't expose the `contents` it renders, though it
// exists at runtime (see managers/views/iframe.js) — narrow just that.
interface ViewWithContents {
  contents: Contents;
}

// epub.js's bundled RenditionOptions typings omit `gap`, though the runtime
// supports it (layout.js reads `this.settings.gap`) — see the SPEC-GAP
// comment at renderTo() below for why it's needed at all.
interface RenditionOptionsWithGap {
  width: string;
  height: string;
  flow: string;
  manager: string;
  spread: string;
  minSpreadWidth: number;
  allowScriptedContent: boolean;
  gap: number;
}

/** epub.js ships no types for its view manager — see pageTurn.ts's own note. */
function managerOf(rendition: Rendition | null): PaginatedManager | undefined {
  return (rendition as unknown as { manager?: PaginatedManager } | null)?.manager;
}

/**
 * Re-measures every highlight overlay against the text it is anchored to.
 * See pageTurn.ts/PAGE_CURL.md for the fuller history — moved here verbatim
 * from ReaderView.tsx's module scope at M40 §A. Real triggers: the deferred
 * `themes.fontSize()` once the settings fetch resolves, the gap/column-width
 * recompute behind a margin or text-size change, and web fonts finishing
 * loading after first paint.
 */
function refreshHighlightOverlays(rendition: Rendition | null): void {
  const manager = managerOf(rendition);
  if (!manager) return;
  const views = manager.views as unknown as {
    forEach?: (fn: (view: { pane?: { render(): void } }) => void) => void;
  };
  views.forEach?.((view) => {
    view.pane?.render();
  });
}

function applyEpubTheme(rendition: Rendition, vars: ReaderThemeVars, flow: RendererOptions["flow"]): void {
  const touch = sectionTouchRules(flow);
  rendition.themes.register("app", {
    "html, body": {
      background: `${vars.bg} !important`,
      color: `${vars.text} !important`,
      ...touch["html, body"],
    },
    ...(touch.html ? { html: touch.html } : {}),
    body: {
      "font-family": `${vars.fontSerif} !important`,
      "line-height": "1.65 !important",
      // Real page margin comes from the `gap` render option — epub.js
      // overwrites body padding with its own inline `!important` on every
      // layout pass, so this rule only matters for the brief pre-layout
      // flash and any non-paginated fallback rendering.
      padding: "0 3rem !important",
      // M31 C4: suppresses iOS's long-press callout on links and images
      // (Open / Save / Share). It does NOT suppress the Copy / Look Up menu on
      // selected text: web content cannot (M50.5 §A3), so the pill sits on the
      // other side of the selection from that menu instead (askPillPlacement.ts).
      "-webkit-touch-callout": "none !important",
      "user-select": "text !important",
    },
    a: { color: `${vars.accent} !important` },
    "::selection": { background: `${vars.highlightActive} !important` },
    [`.${HIGHLIGHT_MARK_CLASS}`]: {
      background: `${vars.highlight} !important`,
      cursor: "pointer",
    },
  });
  rendition.themes.select("app");
}

async function fetchCachedLocations(resourceId: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/resources/${resourceId}/locations`);
    if (!res.ok) return null;
    const data = (await res.json()) as { locations: string | null };
    return data.locations;
  } catch {
    return null;
  }
}

function saveCachedLocations(resourceId: string, locations: string): void {
  fetch(`/api/resources/${resourceId}/locations`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ locations }),
  }).catch(() => {
    // best-effort — worst case this book regenerates locations next open
  });
}

/** M40 §A: everything `ReaderView` still needs to receive from a rendered
 * section that isn't shaped like the standard interface events — chapter
 * page numbers (needs the epub.js manager's own geometry) for both a real
 * relocation and a repagination-only update (the section re-broke its lines
 * without the reader moving). */
export interface EpubRelocatedInfo {
  kind: "relocated" | "repaginated";
  spineIndex: number;
  /** null for "repaginated" — no new position, just a re-measured one. */
  cfi: string | null;
  atStart: boolean;
  atEnd: boolean;
  /** epub.js's own 0-1 location percentage, null until locations exist. */
  percent: number | null;
  /** null exactly when `publishPageNumbers`'s own original guard failed —
   * the epub.js manager wasn't ready yet. `ReaderView` falls back to the
   * percentage-based progress readout in that case, same as before. Under
   * `flow: "scrolled"` it is a page of *screenfuls* (M53.5,
   * `scrollPageFromGeometry`), measured off the same scroller as
   * `scrollPercent` — never epub.js's `location.start.displayed` pair, which
   * PDF.md §7.4 warns means something else in that flow. */
  chapterPage: { page: number; total: number } | null;
  /** M40 §C5: `scrollTop / (scrollHeight - clientHeight)` of the section's
   * own scroll container — the scrolled-flow sibling of `chapterPage`,
   * populated only under `flow: "scrolled"` (null under `"paginated"`).
   * Shown beside the page numbers there, not instead of them. Measured directly
   * off the manager's container per PDF.md §7.4, not derived from epub.js's
   * own paginated-only displayed-page pair. */
  scrollPercent: number | null;
  /** M40 §C8: true on exactly the relocation that is the *arrival* at the
   * bottom of a scrolled section — never on a later relocation still sitting
   * there. Mirrors the interface's own `sectionEnd` event (also emitted, for
   * a consumer that only holds the abstract `ResourceRenderer`); carried
   * here too so `ReaderView`'s single `onEpubRelocated` handler can act on
   * it inline, using `info.spineIndex` directly, rather than a second
   * listener racing this one over which fires first. Always false under
   * `flow: "paginated"` and for a `"repaginated"` update. */
  sectionEnd: boolean;
}

type Listener<T> = (arg: T) => void;

/**
 * M40 §A (PDF.md §7): the epub.js implementation of `ResourceRenderer`.
 * Every epubjs import in the app lives here (and in `./toc.js`,
 * `./marksPanePatch.js`) — nowhere else.
 *
 * Beyond the strict interface, this class exposes a small, named set of
 * EPUB-only extras — deliberate exceptions, not oversights, because forcing
 * every one of today's behaviors through the abstract interface before a
 * second renderer exists to prove it against would mean inventing
 * speculative interface members. See docs/marginalia/TASKS.md M40 §A.
 */
/** PDF.md §7.4's capability table — `flow` is a `mount()`-time construction
 * option (switching modes destroys and recreates the rendition, per that
 * section), so `capabilities` is resolved once at mount and held, not
 * recomputed per call. */
export const PAGINATED_CAPABILITIES: RendererCapabilities = {
  spread: true,
  fontScale: true,
  margins: true,
  pageFold: true,
  pageNumbers: true,
  textSelection: true,
  zoom: false,
  advance: "page",
};
const SCROLLED_CAPABILITIES: RendererCapabilities = {
  spread: false,
  fontScale: true,
  margins: true,
  pageFold: false,
  // M53.5 (decisions.md 2026-12-13): a page here is a screenful of the
  // section's scroller — see `scrollPageFromGeometry`.
  pageNumbers: true,
  textSelection: true,
  zoom: false,
  advance: "scroll",
};

export class EpubRenderer implements ResourceRenderer {
  capabilities: RendererCapabilities = PAGINATED_CAPABILITIES;

  private book: Book | null = null;
  private rendition: Rendition | null = null;
  private container: HTMLElement | null = null;
  private resourceId = "";

  private currentCfi: string | null = null;
  private currentSpineIndex: number | null = null;
  /** The live epub.js Contents for whatever section rendered most recently.
   * ⚠️ In spread mode epub.js's "rendered" event fires once per visible
   * view — this is last-write-wins across those, matching the original
   * `currentContentsRef` behavior exactly (not fixed here). */
  private currentContents: Contents | null = null;

  private themeVars: ReaderThemeVars | null = null;
  private focusModeHidden = false;
  private fontScale = 1;
  /** M43 §A corrective: the highlight whose annotation panel is currently
   * open, painted at `hoverFillOpacity` strength rather than its resting
   * kind wash. Null when no panel is open. */
  private activeHighlightId: string | null = null;
  /** M56: the open highlight's colour goes behind the glyphs
   * (activeMarkBehind.ts) wherever the Custom Highlight API exists. */
  private readonly paintsActiveBehind = supportsHighlightApi(typeof window === "undefined" ? null : window);

  /** The CFI the audio tint mark currently sits at, if any — tracked
   * separately from cfiOwners (real highlights) since exactly one tint is
   * ever live and it is never co-owned. */
  private tintCfi: string | null = null;
  /** The distinct CFIs the find bar currently has marks painted at. */
  private searchMarkCfis = new Set<string>();

  private highlights: HighlightWithThread[] = [];
  private resolvedIds = new Set<string>();
  /** Tracks the CFI each highlight's mark was actually attached at, which can
   * differ from the stored anchor when it was resolved via the text-search
   * fallback rather than the original CFI resolving clean. */
  private attachedCfi = new Map<string, string>();
  private markKind = new Map<string, HighlightKind>();
  /** Two different highlights can legitimately resolve to the identical CFI.
   * epub.js's View keys its internal highlight/mark tracking by the raw CFI
   * string and unconditionally creates a new SVG mark on every
   * `annotations.highlight()` call for that CFI without checking for an
   * existing one — so attaching twice at the same CFI leaves an orphaned,
   * untracked, unremovable mark. Only the first ("owner") ever gets a real
   * epub.js-level mark; ownership transfers to the next co-owner if the
   * owner is deleted. */
  private cfiOwners = new Map<string, string[]>();

  private lastGapWidth = 0;
  /** M56: the pinned height the current layout was computed for — see
   * `handleContainerResize`. */
  private lastLayoutHeight = 0;
  private redisplayTimer: number | undefined;
  /** Where `applyGapForWidth`'s pending re-display returns to: see there. */
  private redisplayAnchorCfi: string | null = null;
  private spreadMode: RendererOptions["spread"] = "auto";
  private marginPx = 0;
  private flow: RendererOptions["flow"] = "paginated";
  /** M40 §C8: `sectionEnd` fires once per *arrival* at the bottom of a
   * scrolled section, not once per scroll event while sitting at the
   * bottom. Reset whenever a new section renders or the reader scrolls back
   * up, so scrolling to the bottom again later is a new arrival. */
  private scrollEndFired = false;

  private lastSelectionViewportRect: DOMRect | null = null;

  private eventListeners: { [K in keyof RendererEvents]?: Set<Listener<Parameters<RendererEvents[K]>[0]>> } = {};
  private sectionRenderedListeners = new Set<Listener<{ document: Document; sectionIndex: number }>>();
  private epubRelocatedListeners = new Set<Listener<EpubRelocatedInfo>>();
  private unanchoredListeners = new Set<Listener<string>>();

  private resizeObserver: ResizeObserver | null = null;
  private cancelled = false;

  async mount(container: HTMLElement, resource: { id: string }, opts: RendererOptions): Promise<void> {
    this.container = container;
    // `container`'s own box is what gets pinned to an integer pixel size
    // (see `pinContainerSize`'s comment) and so can no longer be measured
    // from once pinned — the *available* space has to come from its parent
    // instead. `ReaderView`'s JSX nests `containerRef`'s element directly
    // inside the margin-wrapper div for exactly this reason, so this is
    // structural, not a guess.
    this.marginWrapper = container.parentElement;
    this.resourceId = resource.id;
    this.spreadMode = opts.spread;
    this.fontScale = opts.fontScale;
    this.marginPx = opts.marginPx;
    this.flow = opts.flow;
    this.capabilities = opts.flow === "scrolled" ? SCROLLED_CAPABILITIES : PAGINATED_CAPABILITIES;

    const { width: initialWidth, height: initialHeight } = this.pinContainerSize();

    // Our file route has no .epub extension for epub.js to sniff from the
    // URL, so it would otherwise be treated as an unpacked directory of
    // book files rather than a single archive to fetch and unzip.
    const book: Book = ePub(`/api/resources/${resource.id}/file`, { openAs: "epub" });
    this.book = book;
    // M50.5 B1: before anything can load a section (see sectionSandbox.ts for
    // why the order matters, and why this replaces the sandbox flag).
    book.spine.hooks.content.register((doc: Document) => hardenSectionDocument(doc));
    const rendition = book.renderTo(container, {
      width: "100%",
      height: "100%",
      flow: opts.flow === "scrolled" ? "scrolled-doc" : "paginated",
      manager: "default",
      // M12: "auto" lets epub.js show two facing pages once the stage is at
      // least minSpreadWidth wide, falling back to one page below it. Mapped,
      // never passed as it is: see `epubSpreadSetting` (M53.5).
      spread: epubSpreadSetting(opts.spread),
      minSpreadWidth: SPREAD_MIN_WIDTH,
      // M50.5 B1: true so WebKit runs the reader's own listeners inside the
      // page. The book's scripts are kept dead by `hardenSectionDocument`'s
      // CSP instead of by the sandbox flag. Never set this without that hook.
      allowScriptedContent: true,
      // SPEC-GAP: epub.js's own column layout recomputes and re-applies
      // inline `padding-left/right: <gap/2>px !important` on every
      // render/resize, discarding theme-set body padding. Passing `gap`
      // here is what actually reaches the page edge.
      gap: computeReaderGap(initialWidth, opts.spread, opts.fontScale),
    } as RenditionOptionsWithGap);
    this.rendition = rendition;

    // M19.6: take over the "scroll one more page vs. advance the section"
    // decision from epub.js, whose own comparison loses to sub-pixel scroll
    // rounding at any fractional browser zoom. Awaits `started`, not
    // `renderTo`: epub.js builds the manager inside `Rendition#init`, which
    // only runs once the book has finished opening.
    void rendition.started.then(() => {
      if (this.cancelled) return;
      installTurnFix(managerOf(rendition));
      managerOf(rendition)?.on?.("resize", (section: unknown) => this.handleSectionRepaginated(section));
    });

    if (this.themeVars) applyEpubTheme(rendition, this.themeVars, this.flow);
    rendition.themes.fontSize(`${Math.round(opts.fontScale * 100)}%`);

    this.lastGapWidth = initialWidth;
    this.lastLayoutHeight = initialHeight;
    const resizeObserver = new ResizeObserver(() => this.handleContainerResize());
    this.resizeObserver = resizeObserver;
    if (this.marginWrapper) resizeObserver.observe(this.marginWrapper);

    rendition.on("relocated", (location: Location) => this.handleRelocated(location));
    rendition.on("rendered", (section: unknown, view: unknown) => this.handleRendered(section, view));
    rendition.on("selected", (cfiRange: string, contents: Contents) => this.handleSelected(cfiRange, contents));
    rendition.on("markClicked", (_cfiRange: string, data: { highlightId?: string }) => {
      if (data.highlightId) this.emit("markClicked", data.highlightId);
    });

    await book.ready;
  }

  private marginWrapper: HTMLElement | null = null;

  destroy(): void {
    this.cancelled = true;
    window.clearTimeout(this.redisplayTimer);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    const rendition = this.rendition;
    const book = this.book;
    this.rendition = null;
    this.book = null;
    rendition?.destroy();
    book?.destroy();
  }

  // ── Navigation ────────────────────────────────────────────────────────

  async goTo(loc: Locator): Promise<void> {
    if (!this.rendition) return;
    if (loc.cfi) {
      await this.rendition.display(loc.cfi);
      return;
    }
    // M40 §B step 3: no CFI — resolve against the current section's text if
    // it's the one showing. M41 §A1 follow-up: a cfi-less Locator is routine
    // now that native mode saves position this way, and on first mount
    // nothing is ever "current" yet — display the section itself first (the
    // same call `goToSpineIndex` makes) so there's something to resolve the
    // offset against, instead of silently rendering nothing at all (found
    // live: switching from native back to reflow hung with no iframe).
    if (!this.currentContents || this.currentContents.sectionIndex !== loc.sectionIndex) {
      await this.rendition.display(loc.sectionIndex);
    }
    if (this.currentContents && this.currentContents.sectionIndex === loc.sectionIndex) {
      const range = rangeFromTextOffsets(this.currentContents.document.body, loc.offset, loc.offset + loc.length);
      if (range) {
        await this.rendition.display(this.currentContents.cfiFromRange(range));
        return;
      }
    }
  }

  /** EPUB-only: spine `href` navigation (TOC entries, chapter stepping) —
   * `Locator` has no field for a bare href. */
  async goToHref(href: string): Promise<void> {
    await this.rendition?.display(href);
  }

  /** EPUB-only: jump to the *start* of a spine section by its numeric index
   * (`usePageTurnAnimation`'s cross-section slide, and the audio tint's own
   * follow-jump) - distinct from `goTo`'s `Locator`, which always names a
   * position *within* a section. */
  async goToSpineIndex(index: number): Promise<void> {
    await this.rendition?.display(index);
  }

  async next(): Promise<void> {
    await this.rendition?.next();
  }

  async prev(): Promise<void> {
    await this.rendition?.prev();
  }

  currentLocation(): Locator | null {
    if (!this.currentCfi || this.currentSpineIndex === null) return null;
    return { sectionIndex: this.currentSpineIndex, offset: 0, length: 0, cfi: this.currentCfi };
  }

  // ── Events (standard interface) ──────────────────────────────────────

  on<K extends keyof RendererEvents>(event: K, cb: RendererEvents[K]): () => void {
    const set = (this.eventListeners[event] ??= new Set()) as Set<Listener<Parameters<RendererEvents[K]>[0]>>;
    const listener = cb as unknown as Listener<Parameters<RendererEvents[K]>[0]>;
    set.add(listener);
    return () => set.delete(listener);
  }

  private emit<K extends keyof RendererEvents>(event: K, arg: Parameters<RendererEvents[K]>[0]): void {
    const set = this.eventListeners[event] as Set<Listener<Parameters<RendererEvents[K]>[0]>> | undefined;
    set?.forEach((cb) => cb(arg));
  }

  // ── Events (EPUB-only extras) ─────────────────────────────────────────

  /** Fires once per rendered section (up to twice in spread mode), with a
   * plain DOM `Document` — never an epubjs `Contents` — so `ReaderView` can
   * attach its own mousemove/click/touch/keydown listeners directly, using
   * only standard DOM APIs, exactly as it did when those were `rendition.on`
   * handlers. A new section is a genuinely new iframe/document (epub.js
   * destroys the old one), so there is nothing to detach and no stale state
   * to carry over when the next one arrives. */
  onSectionRendered(cb: Listener<{ document: Document; sectionIndex: number }>): () => void {
    this.sectionRenderedListeners.add(cb);
    return () => this.sectionRenderedListeners.delete(cb);
  }

  onEpubRelocated(cb: Listener<EpubRelocatedInfo>): () => void {
    this.epubRelocatedListeners.add(cb);
    return () => this.epubRelocatedListeners.delete(cb);
  }

  /** A highlight `resolveAnchor` could not place even with the text-search
   * fallback — the margin rail shows these differently. */
  onUnanchored(cb: Listener<string>): () => void {
    this.unanchoredListeners.add(cb);
    return () => this.unanchoredListeners.delete(cb);
  }

  // ── Marks ────────────────────────────────────────────────────────────

  paintMark(highlightId: string, loc: Locator, kind: HighlightKind): void {
    if (!loc.cfi) return;
    this.resolvedIds.add(highlightId);
    this.markKind.set(highlightId, kind);
    this.attachOwnedMark(highlightId, loc.cfi, kind);
    if (highlightId === this.activeHighlightId) this.syncActiveBehind();
  }

  removeMark(highlightId: string): void {
    const cfi = this.attachedCfi.get(highlightId);
    this.attachedCfi.delete(highlightId);
    this.markKind.delete(highlightId);
    this.resolvedIds.delete(highlightId);
    if (!cfi) return;
    const remaining = this.highlights.filter((h) => h.id !== highlightId);
    this.detachOwnedMark(highlightId, cfi, remaining);
  }

  setTint(loc: Locator | null): void {
    const cfi = this.resolveTintCfi(loc);
    if (this.tintCfi === cfi) return;
    if (this.tintCfi) this.rendition?.annotations.remove(this.tintCfi, "highlight");
    this.tintCfi = cfi;
    if (cfi && this.themeVars) {
      this.rendition?.annotations.highlight(
        cfi,
        {},
        undefined,
        AUDIO_TINT_MARK_CLASS,
        audioTintStyle(this.themeVars, this.focusModeHidden),
      );
    }
  }

  private resolveTintCfi(loc: Locator | null): string | null {
    if (!loc) return null;
    if (loc.cfi) return loc.cfi;
    if (!this.currentContents || this.currentContents.sectionIndex !== loc.sectionIndex) return null;
    const range = rangeFromTextOffsets(this.currentContents.document.body, loc.offset, loc.offset + loc.length);
    return range ? this.currentContents.cfiFromRange(range) : null;
  }

  markRect(highlightId: string): DOMRect | null {
    if (!this.container) return null;
    // marks-pane's `Highlight.bind()` copies every key of the `data` object
    // `attachOwnedMark` passes (`{highlightId}`) onto the mark's own group
    // element via `element.dataset[attr] = data[attr]` — so the group carries
    // `data-highlight-id` for free, no separate id-to-CFI lookup needed.
    const rect = this.container.querySelector(`.${HIGHLIGHT_MARK_CLASS}[data-highlight-id="${highlightId}"] rect`);
    return rect ? rect.getBoundingClientRect() : null;
  }

  // ── Theme ────────────────────────────────────────────────────────────

  applyTheme(vars: ReaderThemeVars): void {
    this.themeVars = vars;
    if (this.rendition) applyEpubTheme(this.rendition, vars, this.flow);
    this.retintAll();
  }

  setFocusMode(hidden: boolean): void {
    this.focusModeHidden = hidden;
    this.retintAll();
  }

  /** M43 §A corrective: reusing `retintAll`'s own re-paint rather than a
   * one-off DOM mutation (the M16 hover boost's approach) because this
   * state must survive a page turn/relocation — an open panel can outlive
   * one (M40 §C7 follows it while scrolling) — the same reason `kind` and
   * `focusModeHidden` are baked into the resting style instead of poked in
   * imperatively. */
  setActiveHighlight(id: string | null): void {
    if (this.activeHighlightId === id) return;
    this.activeHighlightId = id;
    this.retintAll();
  }

  /** The style for a real highlight's SVG mark. The open one lifts — except
   * where its colour is painted behind the glyphs instead (activeMarkBehind.ts),
   * in which case the SVG stays at its resting wash. Without the Custom
   * Highlight API the lift is capped, so an un-composited blend can't bury
   * the text. */
  private highlightMarkStyle(highlightId: string, kind: HighlightKind): Record<string, string> {
    const vars = this.themeVars!;
    const active = highlightId === this.activeHighlightId;
    if (!active || this.paintsActiveBehind) return markStyleForKind(kind, vars, this.focusModeHidden, false);
    const style = markStyleForKind(kind, vars, this.focusModeHidden, true);
    const lifted = Number(style["fill-opacity"]);
    if (lifted > ACTIVE_FALLBACK_OPACITY_CAP) style["fill-opacity"] = String(ACTIVE_FALLBACK_OPACITY_CAP);
    return style;
  }

  /** Re-paints the open highlight behind the glyphs, in whichever rendered
   * section holds it, and clears it everywhere else. Called after every
   * repaint and every section render, so it follows the same events the SVG
   * marks do. */
  private syncActiveBehind(): void {
    if (!this.paintsActiveBehind) return;
    const contentsList = this.renderedContents();
    // The device doesn't repaint the section on its own after the registry
    // changes (activeMarkBehind.ts `nudgeRepaint`): every document whose
    // paint changed here is nudged, whether it gained the mark or lost it.
    const touched = new Set<Document>();
    for (const c of contentsList) {
      if (clearActiveBehind(c.document)) touched.add(c.document);
    }
    try {
      this.paintActiveBehindNow(contentsList, touched);
    } finally {
      for (const doc of touched) nudgeRepaint(doc);
    }
  }

  private paintActiveBehindNow(contentsList: Contents[], touched: Set<Document>): void {
    const id = this.activeHighlightId;
    if (!id || this.focusModeHidden || !this.themeVars) return;
    const cfi = this.attachedCfi.get(id);
    const kind = this.markKind.get(id);
    if (!cfi || !kind) return;
    let spinePos: number;
    try {
      spinePos = new EpubCFI(cfi).spinePos;
    } catch {
      return;
    }
    const contents = contentsList.find((c) => c.sectionIndex === spinePos);
    if (!contents) return;
    let range: Range | null = null;
    try {
      range = contents.range(cfi) ?? null;
    } catch {
      range = null;
    }
    if (!range || range.collapsed) return;
    if (paintActiveBehind(range, this.themeVars.kindColors[kind], hoverFillOpacity(this.themeVars.colorScheme))) {
      touched.add(contents.document);
    }
  }

  private renderedContents(): Contents[] {
    const result = this.rendition?.getContents() as unknown;
    return Array.isArray(result) ? (result as Contents[]) : result ? [result as Contents] : [];
  }

  private retintAll(): void {
    if (!this.rendition || !this.themeVars) return;
    // Re-tint every already-attached mark: fill-opacity/blend-mode differ
    // between paper and ink, so a highlight created under one theme must
    // repaint when the reader toggles to the other — and reading focus mode
    // needs the same repaint to hide/reveal marks. `annotations.highlight()`
    // doesn't update an existing mark in place — it stacks a new one — so
    // each mark is removed and re-added. Only the mark's owner is touched.
    for (const [highlightId, cfi] of this.attachedCfi) {
      if (!this.isMarkOwner(highlightId, cfi)) continue;
      const kind = this.markKind.get(highlightId);
      if (!kind) continue;
      this.rendition.annotations.remove(cfi, "highlight");
      this.rendition.annotations.highlight(
        cfi,
        { highlightId },
        undefined,
        HIGHLIGHT_MARK_CLASS,
        this.highlightMarkStyle(highlightId, kind),
      );
    }
    if (this.tintCfi) {
      this.rendition.annotations.remove(this.tintCfi, "highlight");
      this.rendition.annotations.highlight(
        this.tintCfi,
        {},
        undefined,
        AUDIO_TINT_MARK_CLASS,
        audioTintStyle(this.themeVars, this.focusModeHidden),
      );
    }
    this.syncActiveBehind();
  }

  setFontScale(scale: number): void {
    this.fontScale = scale;
    if (!this.rendition) return;
    this.rendition.themes.fontSize(`${Math.round(scale * 100)}%`);
    this.applyGapForWidth(this.pinContainerSize().width);
  }

  /** M53.5: single ↔ spread, in the open book. epub.js's own
   * `rendition.spread()` updates its layout in place; the gap is ours, so it
   * is recomputed for the new mode in the same call, and `applyGapForWidth`'s
   * debounced re-display brings the reader back to the CFI they were on. The
   * pane's width may change in the same render (`useReaderPaneWidth`'s
   * default depends on the mode); measuring it here, rather than waiting for
   * the ResizeObserver, keeps the mode and the width from being applied a
   * frame apart. */
  setSpread(mode: RendererOptions["spread"]): void {
    if (mode === this.spreadMode) return;
    this.spreadMode = mode;
    const rendition = this.rendition;
    if (!rendition) return;
    rendition.spread(epubSpreadSetting(mode), SPREAD_MIN_WIDTH);
    const { width, height } = this.pinContainerSize();
    this.lastGapWidth = width;
    this.lastLayoutHeight = height;
    this.applyGapForWidth(width);
  }

  /** EPUB-only: re-measures every highlight overlay against the text it's
   * anchored to — `ReaderView`'s own font-scale/margin/pane-width/spread rAF
   * effect used to call the module-level `refreshHighlightOverlays` helper
   * directly; that helper is internal now. */
  refreshOverlays(): void {
    refreshHighlightOverlays(this.rendition);
  }

  setMargins(px: number): void {
    // M14: the margin's own pixel value is a CSS var ReaderView writes
    // directly onto the wrapper (`--reader-margin`) — it never touches
    // epub.js, and always been reached this way, not through a renderer
    // call. That write resizes the wrapper, which the ResizeObserver
    // installed in `mount()` already turns into a gap recompute + debounced
    // redisplay on its own (`handleContainerResize`) — nothing to do here
    // beyond bookkeeping the value for `applyGapForWidth`'s own formula.
    this.marginPx = px;
  }

  /** M41 §C1: zoom is native-PDF-only (`capabilities.zoom` is always false
   * here) — EPUB reflows instead, via `setFontScale`. */
  setZoomMode(_mode: "fit-page" | "fit-spread"): void {}
  zoomIn(): void {}
  zoomOut(): void {}
  /** M42 §D1's continuous counterpart — same no-op, same reason. */
  setZoomScale(_scale: number): void {}

  // ── Highlights / search marks (EPUB-only) ───────────────────────────

  setHighlights(highlights: HighlightWithThread[]): void {
    this.highlights = highlights;
  }

  getRenderedSectionText(sectionIndex: number): string | null {
    if (!this.currentContents || this.currentContents.sectionIndex !== sectionIndex) return null;
    return this.currentContents.document.body.textContent ?? "";
  }

  isLocatorVisible(loc: Locator): boolean {
    if (!this.currentContents || !this.container) return false;
    if (this.currentContents.sectionIndex !== loc.sectionIndex) return false;
    const range = rangeFromTextOffsets(this.currentContents.document.body, loc.offset, loc.offset + loc.length);
    if (!range) return false;
    const iframeEl = this.currentContents.document.defaultView?.frameElement as HTMLElement | null | undefined;
    if (!iframeEl) return false;
    const iframeRect = iframeEl.getBoundingClientRect();
    const containerRect = this.container.getBoundingClientRect();
    const rangeRect = range.getBoundingClientRect();
    const left = iframeRect.left + rangeRect.left - containerRect.left;
    const right = iframeRect.left + rangeRect.right - containerRect.left;
    const top = iframeRect.top + rangeRect.top - containerRect.top;
    const bottom = iframeRect.top + rangeRect.bottom - containerRect.top;
    return right > 0 && left < containerRect.width && bottom > 0 && top < containerRect.height;
  }

  getViewportRectForSelection(): DOMRect | null {
    return this.lastSelectionViewportRect;
  }

  /** M50.5 B3, EPUB-only: whether a turn in `direction` leaves the current
   * section. epub.js then replaces the section's iframe, and a touch that
   * began in it loses its event stream mid-gesture, so ReaderView turns
   * discretely there instead of tracking the finger. The same decision the
   * turn fix itself makes (`decideTurn`), so the two cannot disagree. */
  turnLeavesSection(direction: "prev" | "next"): boolean {
    if (this.flow === "scrolled") return false;
    const manager = managerOf(this.rendition);
    if (!manager?.container) return false;
    return decideTurn(direction, readTurnGeometry(manager)).kind === "section";
  }

  /** All currently rendered iframe documents (up to two, in spread mode) —
   * EPUB-only: the generic primitive `ReaderView`'s parent-document pointer
   * code (the ink/paper test, "is there a live native selection anywhere")
   * needs, since it has no `contents` of its own to ask. epub.js's own
   * `.d.ts` says `getContents()` returns one `Contents`; the implementation
   * returns an array (one per rendered view). */
  renderedFrames(): { document: Document; frameElement: HTMLElement | null }[] {
    return this.renderedContents().map((c) => ({
      document: c.document,
      frameElement: (c.document.defaultView?.frameElement as HTMLElement | null | undefined) ?? null,
    }));
  }

  clearSearchMarks(): void {
    for (const cfi of this.searchMarkCfis) {
      this.rendition?.annotations.remove(cfi, "highlight");
    }
    this.searchMarkCfis.clear();
  }

  /** `located` is `{index, start, end}` per hit, already resolved against
   * the current section's text (`getRenderedSectionText`) by the caller —
   * this only turns each into a CFI and paints it. */
  paintSearchMarks(located: { index: number; start: number; end: number }[], currentIndex: number): void {
    this.clearSearchMarks();
    if (!this.currentContents || !this.themeVars) return;
    const contents = this.currentContents;
    // ⚠️ Two different hits can resolve to the identical CFI (adjacent or
    // overlapping occurrences) — epub.js creates a second, unreachable
    // orphan mark if `.highlight()` is called twice for one CFI. At most one
    // mark per distinct CFI; the current hit wins the style if it collides
    // with a non-current one. A CFI a real highlight already owns is left
    // alone entirely — `attachOwnedMark` enforces the same rule in the
    // other direction.
    const currentByCfi = new Map<string, boolean>();
    for (const { index, start, end } of located) {
      const range = rangeFromTextOffsets(contents.document.body, start, end);
      if (!range) continue;
      const cfi = contents.cfiFromRange(range);
      if (this.cfiOwners.has(cfi)) continue;
      const isCurrent = index === currentIndex;
      currentByCfi.set(cfi, isCurrent || (currentByCfi.get(cfi) ?? false));
    }
    for (const [cfi, isCurrent] of currentByCfi) {
      this.searchMarkCfis.add(cfi);
      this.rendition?.annotations.highlight(
        cfi,
        {},
        undefined,
        SEARCH_MARK_CLASS,
        searchMarkStyle(this.themeVars, isCurrent, this.focusModeHidden),
      );
    }
  }

  // ── TOC / locations (EPUB-only) ─────────────────────────────────────

  getToc(): TocEntry[] {
    return this.book ? buildToc(this.book) : [];
  }

  /** Loads cached `book.locations` if this resource has ever generated them,
   * generating (and caching) fresh ones otherwise — resources are
   * immutable-on-import (settled decision 5), so a cached blob can never
   * rot. Resolves once `getToc()`/`currentLocation()`'s book-percent are
   * meaningful. */
  async ensureLocations(): Promise<void> {
    const book = this.book;
    const rendition = this.rendition;
    if (!book || !rendition) return;
    const cached = await fetchCachedLocations(this.resourceId);
    if (this.cancelled) return;
    if (cached) {
      book.locations.load(cached);
      rendition.reportLocation();
      return;
    }
    await book.locations.generate(LOCATIONS_CHAR_STEP);
    if (this.cancelled) return;
    rendition.reportLocation();
    saveCachedLocations(this.resourceId, book.locations.save());
  }

  /** EPUB-only: the progress dial commits a whole-book percent straight to a
   * CFI via `book.locations`, which has no format-neutral equivalent. */
  async goToPercent(percent: number): Promise<void> {
    const book = this.book;
    if (!book || !this.rendition) return;
    const cfi = book.locations.cfiFromPercentage(percent / 100);
    await this.rendition.display(cfi);
  }

  // ── Internals ────────────────────────────────────────────────────────

  /** M19.6 "the skipped last page of a chapter": the element epub.js
   * measures as `container` must be an *integer* pixel width — see
   * PAGE_CURL.md / the original comment history for the sub-pixel-rounding
   * root cause. Measured from `marginWrapper`, never from `container`'s own
   * box — once pinned, `container`'s box no longer reflects the *available*
   * space.
   *
   * M56: the **height** is pinned for the same reason, on the other axis.
   * epub.js sizes its column from `clientHeight`, which *rounds*: a 602.8px
   * box got a 603px column, so the foot of every page overhung the visible
   * box by a fraction of a pixel. Floored here, the column is exactly the box
   * that shows it. */
  private pinContainerSize(): { width: number; height: number } {
    const wrapper = this.marginWrapper;
    const container = this.container;
    if (!wrapper || !container) return { width: 0, height: 0 };
    const computed = getComputedStyle(wrapper);
    // The computed `width`/`height`, not `clientWidth`/`clientHeight`: those
    // round to the nearest pixel, and a box rounded *up* is the overhang this
    // pin exists to remove. Not `getBoundingClientRect` either, which counts
    // any transform the stage carries mid-animation. `.marginWrapper` is
    // `box-sizing: border-box`, so its padding and border come off here.
    const px = (value: string) => Number.parseFloat(value) || 0;
    const width = Math.max(
      0,
      Math.floor(
        px(computed.width) - px(computed.paddingLeft) - px(computed.paddingRight) -
          px(computed.borderLeftWidth) - px(computed.borderRightWidth),
      ),
    );
    const height = Math.max(
      0,
      Math.floor(
        px(computed.height) - px(computed.paddingTop) - px(computed.paddingBottom) -
          px(computed.borderTopWidth) - px(computed.borderBottomWidth),
      ),
    );
    container.style.width = `${width}px`;
    container.style.height = `${height}px`;
    return { width, height };
  }

  private applyGapForWidth(width: number): void {
    const rendition = this.rendition;
    if (!rendition) return;
    const manager = (
      rendition as unknown as { manager?: { settings: { gap?: number }; updateLayout?: () => void } }
    ).manager;
    if (!manager) return;
    // The position to come back to is read *before* the relayout and held
    // across the debounce (M53.5). `updateLayout` re-paginates under the old
    // scroll offset, and the `relocated` it fires overwrites `currentCfi`
    // with wherever that offset now lands. A single → spread toggle measured
    // seven lines lost at the top of the page that way. A burst of calls (a
    // drag on the pane's edge) keeps the first one's position.
    if (this.redisplayAnchorCfi === null) this.redisplayAnchorCfi = this.currentCfi;
    manager.settings.gap = computeReaderGap(width, this.spreadMode, this.fontScale);
    manager.updateLayout?.();

    window.clearTimeout(this.redisplayTimer);
    this.redisplayTimer = window.setTimeout(() => {
      const anchor = this.redisplayAnchorCfi ?? this.currentCfi;
      this.redisplayAnchorCfi = null;
      const settled = anchor ? rendition.display(anchor) : Promise.resolve();
      void settled.then(() => refreshHighlightOverlays(rendition));
    }, 120);
  }

  /**
   * M56 "narrow margins clip a half line at the foot of the page": this used
   * to return unless the **width** had changed, so a box that only changed
   * height — fullscreen, a strip that changes height, anything that resizes
   * the reader without resizing the window, where epub.js's own listener
   * lives — kept the column it was laid out for. Shorter, the column overhung
   * the box and the last line was cut in half on screen while still whole in
   * the DOM (and so whole in the turn's snapshot). Measured on the desktop: a
   * 15px height-only shrink left a 603px column in a 588px box; fullscreen
   * left a 120px dead band under a 602px column in a 722px box.
   *
   * A height change takes epub.js's own resize path (`resizeStage`), not
   * `applyGapForWidth`'s: `updateLayout()` re-flows the body at the new
   * height, but a view's iframe keeps the height it was *created* with
   * (`IframeView.lock`), so only rebuilding the views moves the iframe.
   */
  private handleContainerResize(): void {
    const { width, height } = this.pinContainerSize();
    const widthChanged = Math.abs(width - this.lastGapWidth) >= 1;
    const heightChanged = Math.abs(height - this.lastLayoutHeight) >= 1;
    if (!widthChanged && !heightChanged) return;
    this.lastGapWidth = width;
    this.lastLayoutHeight = height;
    if (heightChanged) this.resizeStage(width);
    else this.applyGapForWidth(width);
  }

  /** epub.js's own window-resize path (`DefaultViewManager.resize`), for a
   * stage whose height changed: it re-measures the stage, clears the views,
   * lays out again (with our gap, set first) and re-displays at the CFI it's
   * given — ours, read before anything moves, for the reason
   * `applyGapForWidth` holds one. It returns without doing anything if the
   * stage's size is the one it already laid out for. */
  private resizeStage(width: number): void {
    const rendition = this.rendition;
    const manager = managerOf(rendition) as
      | (PaginatedManager & {
          settings: { gap?: number };
          stage?: unknown;
          resize?: (w?: number, h?: number, cfi?: string) => void;
        })
      | undefined;
    // No stage yet: the observer's first delivery can land before epub.js has
    // rendered anything. `resize()` has no guard for that (it throws on
    // `this.stage.size`); `updateLayout()` does, and the first render measures
    // the stage itself, so the gap is all there is to set.
    if (!rendition || !manager?.resize || !manager.stage) {
      this.applyGapForWidth(width);
      return;
    }
    const anchor = this.redisplayAnchorCfi ?? this.currentCfi;
    window.clearTimeout(this.redisplayTimer);
    this.redisplayAnchorCfi = null;
    manager.settings.gap = computeReaderGap(width, this.spreadMode, this.fontScale);
    // The re-display happens inside epub.js (`Rendition.onResized`), so the
    // overlays are re-measured on the `relocated` it ends with, as
    // `applyGapForWidth` does on its own display's promise.
    (rendition as unknown as { once(event: string, fn: () => void): void }).once("relocated", () =>
      refreshHighlightOverlays(rendition),
    );
    manager.resize(undefined, undefined, anchor ?? undefined);
  }

  private attachOwnedMark(highlightId: string, cfi: string, kind: HighlightKind): void {
    this.attachedCfi.set(highlightId, cfi);
    const owners = this.cfiOwners.get(cfi) ?? [];
    const alreadyOwned = owners.length > 0;
    if (!owners.includes(highlightId)) owners.push(highlightId);
    this.cfiOwners.set(cfi, owners);
    if (alreadyOwned) return;
    // M24.1 C: epub.js's annotation store is keyed by `cfiRange + type`, and
    // a search mark is type "highlight" too — adding a real highlight on
    // top of a search mark at the identical CFI would evict it, stranding
    // its rect. Take the CFI back first; the search mark is repainted from
    // the result set whenever the bar next changes.
    if (this.searchMarkCfis.has(cfi)) {
      this.rendition?.annotations.remove(cfi, "highlight");
      this.searchMarkCfis.delete(cfi);
    }
    if (!this.themeVars) return;
    this.rendition?.annotations.highlight(
      cfi,
      { highlightId },
      undefined,
      HIGHLIGHT_MARK_CLASS,
      this.highlightMarkStyle(highlightId, kind),
    );
  }

  private isMarkOwner(highlightId: string, cfi: string): boolean {
    return this.cfiOwners.get(cfi)?.[0] === highlightId;
  }

  private detachOwnedMark(highlightId: string, cfi: string, remainingHighlights: HighlightWithThread[]): void {
    const owners = this.cfiOwners.get(cfi) ?? [];
    const wasOwner = owners[0] === highlightId;
    const nextOwners = owners.filter((id) => id !== highlightId);

    if (!wasOwner) {
      this.cfiOwners.set(cfi, nextOwners);
      return;
    }

    this.rendition?.annotations.remove(cfi, "highlight");

    if (nextOwners.length === 0) {
      this.cfiOwners.delete(cfi);
      return;
    }

    this.cfiOwners.set(cfi, nextOwners);
    const newOwner = remainingHighlights.find((h) => h.id === nextOwners[0]);
    if (!newOwner || !this.themeVars) return;
    this.rendition?.annotations.highlight(
      cfi,
      { highlightId: newOwner.id },
      undefined,
      HIGHLIGHT_MARK_CLASS,
      this.highlightMarkStyle(newOwner.id, newOwner.kind),
    );
  }

  private markUnanchored(highlightId: string): void {
    this.unanchoredListeners.forEach((cb) => cb(highlightId));
  }

  /** Resolves this section's highlights against its now-rendered document:
   * CFI first, then a prefix/exact/suffix text search, then the stored
   * offset/length, per the anchoring rule (M40 §B, PDF.md §7.3). Each
   * highlight is resolved once — epub.js's Annotations store re-attaches
   * marks to every future render of the same section on its own. */
  private resolveHighlightsForSection(contents: Contents): void {
    const sectionText = contents.document.body.textContent ?? "";
    const candidates = this.highlights.filter(
      (h) => h.spineIndex === contents.sectionIndex && !this.resolvedIds.has(h.id),
    );

    for (const highlight of candidates) {
      this.resolvedIds.add(highlight.id);
      this.markKind.set(highlight.id, highlight.kind);

      const result = resolveAnchor<RangeLike>({
        tryCfi: () => (highlight.cfi ? (contents.range(highlight.cfi) as unknown as RangeLike) : null),
        sectionText,
        anchor: highlight,
        offset: highlight.offset,
        length: highlight.length,
      });

      if (result.status === "cfi" && highlight.cfi) {
        this.attachOwnedMark(highlight.id, highlight.cfi, highlight.kind);
      } else if (result.status === "fallback" || result.status === "offset") {
        const start = result.status === "fallback" ? result.match.start : result.start;
        const end = result.status === "fallback" ? result.match.end : result.end;
        const range = rangeFromTextOffsets(contents.document.body, start, end);
        if (range) {
          this.attachOwnedMark(highlight.id, contents.cfiFromRange(range), highlight.kind);
        } else {
          this.markUnanchored(highlight.id);
        }
      } else {
        this.markUnanchored(highlight.id);
      }
    }
  }

  /** Idempotent: called on every relocate, and again whenever a section
   * re-paginates under us. The chapter page comes from the container's own
   * geometry (pageTurn.ts), not epub.js's `location.start.displayed`, which
   * loses to sub-pixel `getBoundingClientRect` rounding right at page
   * boundaries. */
  private computeChapterPage(): { page: number; total: number } | null {
    const manager = managerOf(this.rendition);
    if (!manager?.container) return null;
    // The paginated geometry is a column-width measure, meaningless once the
    // section scrolls vertically (PDF.md §7.4); there a page is a screenful.
    if (this.flow === "scrolled") return scrollPageFromGeometry(readScrollGeometry(manager));
    return chapterPageFromGeometry(readTurnGeometry(manager));
  }

  /** M40 §C5/§C8: scrolled-flow's own progress and "reached the end" signal
   * — measured directly off the manager's own scroll container, never
   * derived from epub.js's paginated `location.start.displayed` (PDF.md
   * §7.4's own warning: that pair means something different once the
   * section scrolls instead of paginates). */
  private computeScrollProgress(): { percent: number; atBottom: boolean } | null {
    if (this.flow !== "scrolled") return null;
    const manager = managerOf(this.rendition);
    if (!manager?.container) return null;
    return scrollProgressFromGeometry(readScrollGeometry(manager));
  }

  private handleSectionRepaginated(section: unknown): void {
    const manager = managerOf(this.rendition);
    const index = (section as { index?: number } | null | undefined)?.index;
    if (!manager || typeof index !== "number") return;
    if (index !== shownSectionIndex(manager)) return;
    requestAnimationFrame(() => {
      if (this.cancelled) return;
      const chapterPage = this.computeChapterPage();
      // A re-pagination re-breaks every line in the section, which is
      // exactly when the highlight overlays go stale — epub.js only
      // re-renders the marks pane when the view's *pixel size* changes,
      // which a re-pagination to the same expanded width does not do.
      refreshHighlightOverlays(this.rendition);
      if (chapterPage) {
        this.epubRelocatedListeners.forEach((cb) =>
          cb({
            kind: "repaginated",
            spineIndex: index,
            cfi: null,
            atStart: false,
            atEnd: false,
            percent: null,
            chapterPage,
            // A resize re-measures the scroller too; null here would blank
            // the scrolled flow's chapter % until the next scroll.
            scrollPercent: this.computeScrollProgress()?.percent ?? null,
            sectionEnd: false,
          }),
        );
      }
    });
  }

  private handleRelocated(location: Location): void {
    this.currentCfi = location.start.cfi;
    this.currentSpineIndex = location.start.index;
    const chapterPage = this.computeChapterPage();
    const scrollProgress = this.computeScrollProgress();
    const pct = location.start.percentage;

    // M40 §C8: an *arrival* at the bottom, not every scroll tick already
    // there — `handleRendered` resets this back to false for the next
    // section (a fresh scroll position of 0), and scrolling back up from
    // the bottom resets it here so scrolling back down re-fires once more.
    let justArrivedAtEnd = false;
    if (scrollProgress) {
      if (scrollProgress.atBottom && !this.scrollEndFired) {
        this.scrollEndFired = true;
        justArrivedAtEnd = true;
        this.emit("sectionEnd", undefined as never);
      } else if (!scrollProgress.atBottom) {
        this.scrollEndFired = false;
      }
    }

    this.epubRelocatedListeners.forEach((cb) =>
      cb({
        kind: "relocated",
        spineIndex: location.start.index,
        cfi: location.start.cfi,
        atStart: Boolean(location.atStart),
        atEnd: Boolean(location.atEnd),
        percent: typeof pct === "number" ? pct : null,
        chapterPage,
        scrollPercent: scrollProgress?.percent ?? null,
        sectionEnd: justArrivedAtEnd,
      }),
    );

    this.emit("relocated", {
      locator: { sectionIndex: location.start.index, offset: 0, length: 0, cfi: location.start.cfi },
      bookPercent: typeof pct === "number" ? Math.round(pct * 100) : null,
      sectionPercent: scrollProgress?.percent ?? (chapterPage ? chapterPage.page / chapterPage.total : 0),
    });
  }

  private handleRendered(_section: unknown, view: unknown): void {
    const contents = (view as ViewWithContents).contents;
    if (!contents) return;
    this.currentContents = contents;
    // A new section is a fresh iframe scrolled to its own top — whatever
    // "arrived at the bottom" this milestone last saw belonged to the
    // section that just left.
    this.scrollEndFired = false;
    this.resolveHighlightsForSection(contents);
    this.syncActiveBehind();
    this.sectionRenderedListeners.forEach((cb) => cb({ document: contents.document, sectionIndex: contents.sectionIndex }));

    // The section's fonts may still be loading; when they land, the text
    // re-breaks at the same expanded width and every overlay in it is
    // silently left behind.
    void contents.document.fonts?.ready.then(() => {
      refreshHighlightOverlays(this.rendition);
    });
  }

  private handleSelected(cfiRange: string, contents: Contents): void {
    const selection = contents.window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (range.collapsed) return;
    const exact = range.toString();
    if (!exact.trim()) return;

    const { prefix, suffix } = getSelectionContext(contents.document.body, range, SELECTION_CONTEXT_MAX_LEN);

    const iframeEl = contents.document.defaultView?.frameElement as HTMLElement | null | undefined;
    if (iframeEl) {
      const iframeRect = iframeEl.getBoundingClientRect();
      const rangeRect = range.getBoundingClientRect();
      this.lastSelectionViewportRect = new DOMRect(
        iframeRect.left + rangeRect.left,
        iframeRect.top + rangeRect.top,
        rangeRect.width,
        rangeRect.height,
      );
    } else {
      this.lastSelectionViewportRect = null;
    }

    this.emit("selected", {
      text: exact,
      prefix,
      suffix,
      locator: { sectionIndex: contents.sectionIndex, offset: 0, length: 0, cfi: cfiRange },
    });
  }
}

/**
 * M57 "no flash when a turn starts": the page is captured **ahead** of the
 * turn, while it sits idle, so a gesture's first frame has its bitmap already.
 *
 * Until M57 the snapshot was taken when the gesture began, and the turn had
 * nothing to show until it finished. That is 110–200 ms of serialization and
 * rasterization on the iPad, plus a decode. This module decides one thing:
 * **is a capture taken earlier still a true picture of the page now?** The
 * capture itself is not here. It goes through the same `capturePageSnapshot`
 * as every other turn (PAGE_CURL.md §5: four lines of that function exist
 * because a cheaper copy rendered a plausible but wrong bitmap).
 *
 * ## How a stale capture is caught
 *
 * Two independent checks, and a capture is used only when both pass:
 *
 * 1. **A key, read at use time** (`readCaptureKey`): where the reader is, the
 *    card's and the text column's sizes, the scroll offset epub.js paginates
 *    with, the screen density and the paper colour. A page turn inside a
 *    section moves only `scrollLeft`, which changes no DOM at all, so the
 *    scroll offset has to be in the key: no observer would see it.
 * 2. **A generation**, bumped by `watchPageChanges` on anything that changes
 *    what the page *draws* without changing its key. That is a highlight
 *    added or recoloured, a theme or font applied inside the section
 *    document, a late web font or image, or the section iframe replaced.
 *
 * The observers err towards invalidating. A spurious bump costs one more
 * capture while the page is idle. A missed one would show the wrong page at
 * the start of a turn, which is the failure this whole subsystem exists to
 * prevent. So anything that might change the pixels counts.
 */

export interface CaptureKey {
  location: string;
  cardWidth: number;
  cardHeight: number;
  contentWidth: number;
  contentHeight: number;
  scrollX: number;
  scrollY: number;
  dpr: number;
  paper: string | null;
}

export function sameCaptureKey(a: CaptureKey | null, b: CaptureKey | null): boolean {
  if (!a || !b) return false;
  return (
    a.location === b.location &&
    a.cardWidth === b.cardWidth &&
    a.cardHeight === b.cardHeight &&
    a.contentWidth === b.contentWidth &&
    a.contentHeight === b.contentHeight &&
    a.scrollX === b.scrollX &&
    a.scrollY === b.scrollY &&
    a.dpr === b.dpr &&
    a.paper === b.paper
  );
}

/** The scroll offset of whatever is scrolling the section: the first ancestor
 * of the iframe that overflows, the same walk `pageSnapshot.findScroller`
 * does. Zero for the native PDF pane, which has no iframe. */
function scrollOffset(container: HTMLElement): { x: number; y: number } {
  const frame = container.querySelector("iframe");
  if (!frame) return { x: container.scrollLeft, y: container.scrollTop };
  for (let el = frame.parentElement; el; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
      return { x: el.scrollLeft, y: el.scrollTop };
    }
    if (el === container) break;
  }
  return { x: container.scrollLeft, y: container.scrollTop };
}

export function readCaptureKey(
  location: string | null,
  card: HTMLElement,
  container: HTMLElement,
  paper: string | null,
): CaptureKey | null {
  if (location === null) return null;
  const cardRect = card.getBoundingClientRect();
  const contentRect = container.getBoundingClientRect();
  if (cardRect.width <= 0 || cardRect.height <= 0) return null;
  const scroll = scrollOffset(container);
  return {
    location,
    cardWidth: cardRect.width,
    cardHeight: cardRect.height,
    contentWidth: contentRect.width,
    contentHeight: contentRect.height,
    scrollX: scroll.x,
    scrollY: scroll.y,
    dpr: window.devicePixelRatio || 1,
    paper,
  };
}

/**
 * Calls `onChange` whenever something under `container` may have changed what
 * the page draws, including inside the same-origin section document. Returns
 * the teardown.
 *
 * epub.js replaces the section iframe (and a `srcdoc` load replaces its
 * document), so the document observer is re-attached on every `load` and on
 * every child-list change in the container.
 */
export function watchPageChanges(container: HTMLElement, onChange: () => void): () => void {
  const options: MutationObserverInit = {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  };
  let watchedDoc: Document | null = null;
  let fontSet: FontFaceSet | null = null;

  const docObserver = new MutationObserver(onChange);
  const attachToFrame = () => {
    const doc = container.querySelector("iframe")?.contentDocument ?? null;
    if (doc === watchedDoc) return;
    docObserver.disconnect();
    fontSet?.removeEventListener("loadingdone", onChange);
    watchedDoc?.removeEventListener("load", onChange, true);
    watchedDoc = doc;
    fontSet = null;
    if (doc?.documentElement) {
      docObserver.observe(doc.documentElement, options);
      fontSet = doc.fonts ?? null;
      fontSet?.addEventListener("loadingdone", onChange);
      // An image inside the section finishing late changes the page too.
      // `load` does not bubble, so this listens in the capture phase.
      doc.addEventListener("load", onChange, true);
    }
  };

  const containerObserver = new MutationObserver(() => {
    attachToFrame();
    onChange();
  });
  containerObserver.observe(container, options);

  const onLoad = () => {
    attachToFrame();
    onChange();
  };
  container.addEventListener("load", onLoad, true);
  attachToFrame();

  return () => {
    containerObserver.disconnect();
    docObserver.disconnect();
    fontSet?.removeEventListener("loadingdone", onChange);
    watchedDoc?.removeEventListener("load", onChange, true);
    container.removeEventListener("load", onLoad, true);
  };
}

/**
 * M50.5 B1: how a book's section iframe stays script-free while the reader's
 * own listeners inside it still run, in WebKit as well as Chromium.
 *
 * epub.js renders each section as a `srcdoc` iframe with
 * `sandbox="allow-same-origin"` and adds `allow-scripts` only under
 * `allowScriptedContent`. Without `allow-scripts`, **WebKit refuses to invoke
 * any event listener whose target is in that document, even one that belongs
 * to the parent's realm** ("Blocked script execution in 'about:srcdoc'…").
 * Chromium invokes it, which is why the Mac never showed this. In iPad Safari
 * and `WKWebView` it killed every listener the reader attaches inside the page:
 * epub.js's `selectionchange` → `selected` (so the pill never appeared), taps
 * (`handleContentClick`), link clicks, and the in-page touch state machine
 * (NOTES.md "M50.5 §A", A2).
 *
 * So the sandbox now grants `allow-scripts` (`allowScriptedContent: true` at
 * `renderTo`), and the job of keeping the book's own scripts dead moves from
 * the sandbox flag to the document itself:
 * 1. A `Content-Security-Policy` `<meta>` is the **first child of `<head>`**,
 *    before the HTML parser reaches anything that could run. `script-src
 *    'none'` blocks `<script>`, inline `on*` attributes and `javascript:` URLs.
 *    `object-src`/`frame-src 'none'` close the two ways around it: a plugin,
 *    and a nested frame with an origin of its own (a `data:` or remote iframe
 *    does not inherit this policy, but it would inherit `allow-scripts`).
 *    CSP governs scripts the *document* runs. It does not gate listeners the
 *    parent attaches, which are the parent's code, not the book's.
 * 2. Every `<script>` element is removed outright, so a script the HTML
 *    parser would hoist ahead of the `<meta>` (one placed before `<head>`)
 *    has nothing to run.
 * 3. `<meta http-equiv="refresh">` is removed: a self-navigation would carry
 *    the sandbox's `allow-scripts` to a page this policy no longer covers.
 *
 * `allow-same-origin` stays, as before (the reader reads and writes the
 * section's DOM). `allow-top-navigation`, `allow-popups` and `allow-forms`
 * stay off. The security reasoning is in decisions.md 2026-12-09 (M50.5 B1).
 *
 * Registered on `book.spine.hooks.content`, which runs on each section's
 * parsed XHTML document *before* epub.js serializes it into `srcdoc`, the same
 * hook epub.js uses to insert its own `<base>`. ⚠️ It must be registered before
 * the first section loads: a `Section` caches its parsed document, and the
 * hook never runs on a cached one.
 */

export const SECTION_CSP = "script-src 'none'; object-src 'none'; frame-src 'none'";

const XHTML_NS = "http://www.w3.org/1999/xhtml";

export function hardenSectionDocument(doc: Document | null | undefined): void {
  if (!doc?.documentElement) return;

  // Any namespace: an SVG <script> runs as well as an XHTML one.
  for (const script of Array.from(doc.getElementsByTagNameNS("*", "script"))) {
    script.remove();
  }
  for (const meta of Array.from(doc.getElementsByTagNameNS("*", "meta"))) {
    if (meta.getAttribute("http-equiv")?.trim().toLowerCase() === "refresh") meta.remove();
  }

  let head = doc.getElementsByTagNameNS("*", "head")[0] ?? null;
  if (!head) {
    head = doc.createElementNS(XHTML_NS, "head");
    doc.documentElement.insertBefore(head, doc.documentElement.firstChild);
  }
  const meta = doc.createElementNS(XHTML_NS, "meta");
  meta.setAttribute("http-equiv", "Content-Security-Policy");
  meta.setAttribute("content", SECTION_CSP);
  head.insertBefore(meta, head.firstChild);
}

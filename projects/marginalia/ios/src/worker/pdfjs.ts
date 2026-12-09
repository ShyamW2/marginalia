/**
 * pdf.js inside this Worker (untried before M53; NOTES.md "M51"). With no DOM
 * and no `workerSrc`, pdf.js would try to start a worker of its own; a nested
 * module worker is the least certain thing WebKit offers here, so pdf.js runs
 * its "fake worker" in this same thread instead: it looks for
 * `globalThis.pdfjsWorker` before reaching for `workerSrc`.
 *
 * Loaded in the background at boot, and awaited by nothing: a PDF import that
 * starts before it lands just waits inside pdf.js's own import.
 */
export function installPdfjsFakeWorker(): void {
  void import("pdfjs-dist/legacy/build/pdf.worker.mjs").then(
    (module) => {
      (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = module;
    },
    (err: unknown) => console.error("pdf.js worker did not load", err),
  );
}

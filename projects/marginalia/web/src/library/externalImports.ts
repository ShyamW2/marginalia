/**
 * Books handed to the app from outside the page — on the iPad, "Open in
 * Marginalia" from the Files app or another app's share sheet (ios/src/main/
 * openedFiles.ts). The host offers the files here; the library imports them
 * through the same path as the import button and drag-and-drop, so progress,
 * errors and the PDF job all look the same. Host-agnostic: nothing here knows
 * which host offered them (IPAD.md §3.4).
 *
 * Files offered while no library is mounted (the reader is open) wait here
 * until one is.
 */
type Importer = (files: File[]) => void;

let importer: Importer | null = null;
const waiting: File[] = [];

export function offerFiles(files: File[]): void {
  if (files.length === 0) return;
  if (importer) importer(files);
  else waiting.push(...files);
}

/** Becomes the importer until the returned function is called. */
export function receiveExternalImports(next: Importer): () => void {
  importer = next;
  if (waiting.length > 0) next(waiting.splice(0));
  return () => {
    if (importer === next) importer = null;
  };
}

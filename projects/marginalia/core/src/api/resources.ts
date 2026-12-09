import { createRouter, json, empty, readJson, fileResponse, queryParam } from "./http.js";
import {
  UpdateReadingPositionBodySchema,
  UpdateResourceKindBodySchema,
  UpdateResourceLocationsBodySchema,
  UpdateShelfStateBodySchema,
} from "@marginalia/shared";
import { importEpub } from "../library/importResource.js";
import {
  ensureReflowEpubPath,
  hashPdfFile,
  importPdf,
  PdfInvalidError,
  PdfPasswordError,
  reflowEpubPath,
} from "../library/importPdf.js";
import { extractCoverImage, guessImageMimeType } from "../library/epub.js";
import {
  deleteResource,
  getPdfPageSections,
  getReadingPosition,
  getResourceById,
  getResourceFilePath,
  getResourceLocations,
  getResourceTextSections,
  listResourceSummaries,
  setReadingPosition,
  setResourceKind,
  setResourceLocations,
  setShelfState,
} from "../library/store.js";
import { listHighlightsWithThreadsForResource } from "../annotations/highlights.js";
import { isReaderOrigin } from "../annotations/highlightOrigin.js";
import { buildScanData } from "../annotations/scan.js";
import { searchResource } from "../annotations/search.js";
import { getHost } from "../platform/host.js";
import { digestMarkdownPath } from "../digest/markdown.js";
import { getShowThematicQuotes } from "../digest/thematicQuoteVisibility.js";
import { startJob } from "../jobs/registry.js";

export const resourcesRouter = createRouter("/api/resources");

// M39 §C6 (PDF.md §2.1): designed failure states, each with its own Desk
// message — surfaced through the pdf-import job's `error` field (the tasks
// tray already renders "Failed — <error>"), not an HTTP error code, since
// the import itself runs as a job (§C5).
function pdfImportErrorMessage(err: unknown): string {
  if (err instanceof PdfPasswordError) return "This PDF is password-protected. Marginalia can't open it.";
  if (err instanceof PdfInvalidError) return "This file isn't a readable PDF.";
  return err instanceof Error ? err.message : "PDF import failed";
}

// M46 (DESKTOP.md §4.3): the upload arrives already staged on disk (the host's
// job — `upload` below), so a 200MB import is never one in-memory buffer until
// it is actually being imported. Removed whether that succeeds or fails.
resourcesRouter.post(
  "/",
  async (_request, { db, upload }) => {
    if (!upload) return json({ error: "missing_file" }, 400);
    const { files } = getHost();
    const name = upload.filename.toLowerCase();
    const uploadPath = upload.location;
    const cleanupUpload = () => files.remove(uploadPath).catch(() => {});

    if (name.endsWith(".epub")) {
      try {
        const resource = await importEpub(db, await files.read(uploadPath));
        return json(resource, 200);
      } catch (err) {
        return json({
          error: err instanceof Error ? err.message : "import_failed",
        }, 422);
      } finally {
        await cleanupUpload();
      }
    }

    if (name.endsWith(".pdf")) {
      // M39 §C5/PDF.md §2.1: PDF extraction walks every page, detects columns
      // and rasterizes regions — expensive enough that a 400-page PDF would
      // block the single-process server (and therefore reading) for the
      // length of the import, so it runs as a job. M46 (DESKTOP.md §4.3): the
      // resourceId hash streams off disk rather than forcing an early full
      // buffer read, and the buffer extraction actually needs is read once,
      // inside the job, right when it's used — not held in memory for the
      // request's whole life.
      const originalname = upload.filename;
      const resourceId = await hashPdfFile(uploadPath);
      const job = startJob("pdf-import", resourceId, originalname, async (signal, reportProgress) => {
        try {
          const buffer = await files.read(uploadPath);
          await importPdf(db, buffer, originalname, {
            signal,
            onPage: (current, total) => reportProgress({ current, total, message: `Extracting page ${current} of ${total}` }),
          });
        } catch (err) {
          throw new Error(pdfImportErrorMessage(err));
        } finally {
          await cleanupUpload();
        }
      });
      return json({ jobId: job.id }, 202);
    }

    await cleanupUpload();
    return json({ error: "unsupported_format" }, 400);
  },
  { upload: "file" },
);

resourcesRouter.get("/", (_request, { db }) => {
  return json(listResourceSummaries(db));
});

resourcesRouter.get("/:id", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }
  return json(resource);
});

// Removes the resource and every DB row that references it
// (`deleteResource`, store.ts), then its on-disk files — library bytes
// (source + generated reflow EPUB), the audio render cache, and the digest
// markdown projection. Deliberately leaves the Obsidian vault untouched
// (store.ts's own doc comment explains why). Irreversible — the client is
// expected to confirm before calling this.
resourcesRouter.delete("/:id", async (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }

  const filePath = getResourceFilePath(db, resource.id);
  deleteResource(db, resource.id);

  const { files, forgetResource } = getHost();
  if (filePath) await files.remove(filePath);
  if (resource.format === "pdf") await files.remove(reflowEpubPath(resource.id));
  await files.remove(digestMarkdownPath(resource.id));
  await forgetResource?.(resource.id);

  return empty(204);
});

resourcesRouter.get("/:id/file", async (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }

  // M39 §C3: a PDF with no text layer (§6, a scan) serves its own raw bytes
  // for the native pane's preview mode; every other PDF serves the
  // generated reflow EPUB — the same reading pane every EPUB already opens
  // in (PDF.md §1) — regenerating it first if it's missing (§2's "on-disk
  // layout": the derived artifact, never failed on, only regenerated).
  if (resource.format === "pdf" && !resource.textLayer) {
    const filePath = getResourceFilePath(db, resource.id);
    if (!filePath || !(await getHost().files.exists(filePath))) {
      return json({ error: "not_found" }, 404);
    }
    return fileResponse(filePath, "application/pdf");
  }

  if (resource.format === "pdf") {
    const reflowPath = await ensureReflowEpubPath(db, resource.id);
    if (!reflowPath) {
      return json({ error: "not_found" }, 404);
    }
    return fileResponse(reflowPath, "application/epub+zip");
  }

  const filePath = getResourceFilePath(db, resource.id);
  if (!filePath || !(await getHost().files.exists(filePath))) {
    return json({ error: "not_found" }, 404);
  }
  return fileResponse(filePath, "application/epub+zip");
});

// M41 §A1 (PDF.md §7.5): the native pane always needs the *raw* PDF bytes,
// scan or not — unlike `/file` above, which serves the generated reflow
// EPUB for every non-scan PDF (the reflow pane's own need). Two routes, not
// a query param on one, because they serve genuinely different content
// types to genuinely different consumers.
resourcesRouter.get("/:id/pdf-source", async (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource || resource.format !== "pdf") {
    return json({ error: "not_found" }, 404);
  }
  const filePath = getResourceFilePath(db, resource.id);
  if (!filePath || !(await getHost().files.exists(filePath))) {
    return json({ error: "not_found" }, 404);
  }
  return fileResponse(filePath, "application/pdf");
});

// M41 §A2 (PDF.md §4/§7.5): the native pane's page->section table, built
// once at import (`importPdf.ts`) — empty for a scan, an EPUB, or a PDF
// imported before migration 44.
resourcesRouter.get("/:id/pdf-sections", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource || resource.format !== "pdf") {
    return json({ error: "not_found" }, 404);
  }
  return json(getPdfPageSections(db, params.id));
});

// M41 §A2: the native pane's own copy of `resource_text` — reconstructing a
// highlight's quote from a stored `(sectionIndex, offset, length)` Locator,
// and locating the right page for a cross-mode jump, both need the same
// canonical section text the reflow pane's `resource_text` rows already are
// (PdfRenderer.ts's own comments explain why offsets are resolved against
// this rather than pdf.js's raw per-page text). Reuses the exact rows
// `search.ts`/`digest` already serve server-side; nothing new is computed.
resourcesRouter.get("/:id/text-sections", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }
  return json(getResourceTextSections(db, params.id));
});

resourcesRouter.get("/:id/cover", async (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  const filePath = getResourceFilePath(db, params.id);
  const coverHref = resource?.metadata.coverHref;
  if (!resource || !coverHref || !filePath || !(await getHost().files.exists(filePath))) {
    return json({ error: "no_cover" }, 404);
  }

  const data = extractCoverImage(await getHost().files.read(filePath), coverHref);
  if (!data) {
    return json({ error: "no_cover" }, 404);
  }

  // Resources are content-addressed and immutable-on-import — this id's
  // cover bytes never change, so caching aggressively is safe.
  return new Response(data as Uint8Array<ArrayBuffer>, {
    headers: {
      "content-type": guessImageMimeType(coverHref),
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
});

resourcesRouter.get("/:id/position", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }
  const position = getReadingPosition(db, params.id);
  return json(position ?? null);
});

resourcesRouter.put("/:id/position", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }
  const parsed = UpdateReadingPositionBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  const position = setReadingPosition(
    db,
    params.id,
    parsed.data.location,
    parsed.data.spineIndex ?? null,
    parsed.data.percent ?? null,
    parsed.data.flow,
    parsed.data.renderMode,
  );
  return json(position);
});

// M39 §D4 (PDF.md §5, settled decision 18): `kind` is reader-settable in
// both directions — a PDF of a novel and an EPUB of a textbook both exist.
// Never touches a stored digest (§D5): the renderer keys off the digest's
// own fields, not today's `kind`.
resourcesRouter.put("/:id/kind", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }
  const parsed = UpdateResourceKindBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setResourceKind(db, params.id, parsed.data.kind);
  return json({ kind: parsed.data.kind });
});

// M19.6 "page numbers, book-wide and stable": epub.js generates and
// serialises the `locations` blob in the browser (the server has no EPUB
// renderer, per SPEC) and caches it here so it's never regenerated for the
// same resource — resources are immutable-on-import (settled decision 5),
// so the blob can never rot. The server treats it as opaque.
resourcesRouter.get("/:id/locations", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }
  return json({ locations: getResourceLocations(db, params.id) });
});

resourcesRouter.put("/:id/locations", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }
  const parsed = UpdateResourceLocationsBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setResourceLocations(db, params.id, parsed.data.locations);
  return json({ locations: parsed.data.locations });
});

resourcesRouter.put("/:id/shelf", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }
  const parsed = UpdateShelfStateBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setShelfState(db, params.id, parsed.data);
  return json(parsed.data);
});

resourcesRouter.get("/:id/highlights", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "not_found" }, 404);
  }
  const all = listHighlightsWithThreadsForResource(db, params.id);
  // M35 §C7: off by default — a thematic-origin highlight (§C5) never
  // reaches the client (so it never paints inline, never appears in the
  // margin rail) until the reader opts in. §C6's own unconditional
  // exclusion from the count/Annotations list/vault is separate and applies
  // even when this toggle is on; the client re-filters for that itself.
  const highlights = getShowThematicQuotes(db, params.id) ? all : all.filter(isReaderOrigin);
  return json(highlights);
});

resourcesRouter.get("/:id/scan", (_request, { db, params }) => {
  const data = buildScanData(db, params.id);
  if (!data) {
    return json({ error: "not_found" }, 404);
  }
  return json(data);
});

resourcesRouter.get("/:id/search", (request, { db, params }) => {
  const query = queryParam(request, "q") ?? "";
  // M24.1 C: whole-word unless the caller explicitly asks for substring —
  // an unparseable value is the default, not an error, since the rule only
  // changes which hits come back.
  const mode = queryParam(request, "mode") === "substring" ? "substring" : "word";
  const hits = searchResource(db, params.id, query, mode);
  if (!hits) {
    return json({ error: "not_found" }, 404);
  }
  return json(hits);
});

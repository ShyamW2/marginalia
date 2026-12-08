import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hashPdfBuffer } from "@marginalia/core/library/importPdf.js";
import { hashPdfFile } from "./hashPdfFile.js";

// M46 (DESKTOP.md §4.3): the upload route hashes off disk, not off an
// already-in-memory buffer — this is the one place that formula has to stay
// provably identical between the two paths.
describe("hashPdfFile", () => {
  it("matches hashPdfBuffer for the same bytes, read from disk instead of memory", async () => {
    const buffer = Buffer.from("streamed from disk, not buffered in RAM");
    const filePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "hash-pdf-file-")), "upload.pdf");
    fs.writeFileSync(filePath, buffer);

    await expect(hashPdfFile(filePath)).resolves.toBe(hashPdfBuffer(buffer));
  });
});

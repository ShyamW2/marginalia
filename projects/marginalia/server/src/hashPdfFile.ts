import crypto from "node:crypto";
import fs from "node:fs";
import { EXTRACTOR_VERSION } from "@marginalia/core/library/pdf/version.js";

/** Same digest as `hashPdfBuffer`, computed over a file already on disk
 * without ever holding it whole in memory (M46, DESKTOP.md §4.3) — the
 * upload route's own resourceId lookup runs before it's ready to read the
 * file back for extraction, so it shouldn't be the thing that forces an
 * early full buffer read. */
export function hashPdfFile(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    fs.createReadStream(filePath)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", () => resolve(hash.update(`:${EXTRACTOR_VERSION}`).digest("hex")));
  });
}

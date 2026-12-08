import type { Db } from "../platform/db.js";
import type { Resource } from "@marginalia/shared";
import { extractEpub } from "./epub.js";
import { getResourceById } from "./store.js";
import { getHost } from "../platform/host.js";
import { sha256Hex } from "../platform/hash.js";

export function hashBuffer(buffer: Uint8Array): string {
  return sha256Hex(buffer);
}

/**
 * Imports an EPUB's raw bytes into the library: hashes the content, and if
 * a resource with that hash doesn't already exist, stores the file,
 * extracts its text, and inserts DB rows. Re-importing identical bytes is a
 * no-op that returns the existing resource — the library is content-
 * addressed and immutable-on-import (see CLAUDE.md settled decisions).
 */
export async function importEpub(db: Db, buffer: Uint8Array): Promise<Resource> {
  const id = hashBuffer(buffer);

  const existing = getResourceById(db, id);
  if (existing) return existing;

  const extracted = extractEpub(buffer);
  const { files } = getHost();
  const filePath = files.locate("library", `${id}.epub`);
  const importedAt = new Date().toISOString();

  const resource: Resource = {
    id,
    title: extracted.title,
    author: extracted.author,
    format: "epub",
    kind: "prose",
    textLayer: true,
    metadata: extracted.metadata,
    importedAt,
  };

  const insertResource = db.prepare(
    `INSERT INTO resources (id, title, author, format, file_path, metadata, imported_at)
     VALUES (@id, @title, @author, @format, @filePath, @metadata, @importedAt)`,
  );
  const insertText = db.prepare(
    `INSERT INTO resource_text (resource_id, spine_index, href, text)
     VALUES (@resourceId, @spineIndex, @href, @text)`,
  );

  const runImport = db.transaction(() => {
    insertResource.run({
      id: resource.id,
      title: resource.title,
      author: resource.author,
      format: resource.format,
      filePath,
      metadata: JSON.stringify(resource.metadata),
      importedAt,
    });
    for (const item of extracted.spine) {
      insertText.run({
        resourceId: id,
        spineIndex: item.spineIndex,
        href: item.href,
        text: item.text,
      });
    }
  });

  // Write the file before committing the transaction's DB rows so a crash
  // between the two can't leave a resource row with no backing file.
  await files.write(filePath, buffer);
  try {
    runImport();
  } catch (err) {
    await files.remove(filePath);
    throw err;
  }

  return resource;
}

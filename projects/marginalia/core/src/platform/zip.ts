/**
 * The `Zip` seam is a library, not an interface: fflate runs on both hosts
 * (IPAD.md §3.2). This is the little of it that EPUBs need.
 */
import { strToU8, unzipSync, zipSync, type Zippable } from "fflate";

export interface ZipReader {
  /** The entry's bytes, or undefined if the archive has no such entry. */
  read(name: string): Uint8Array | undefined;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** fflate reads a name stored without the UTF-8 flag as latin1. Plenty of
 * EPUBs hold UTF-8 names without setting it, so undo that when it decodes. */
function decodedName(name: string): string {
  if (!/[\x80-\xff]/.test(name) || /[^\x00-\xff]/.test(name)) return name;
  try {
    return utf8.decode(Uint8Array.from(name, (c) => c.charCodeAt(0)));
  } catch {
    return name;
  }
}

function unzipMatching(bytes: Uint8Array, wanted: (name: string) => boolean): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes, { filter: (file) => wanted(decodedName(file.name)) });
  } catch {
    throw new Error("Invalid or unsupported zip format");
  }
}

/** Entries are inflated one at a time, on demand: a book's images stay compressed. */
export function openZip(bytes: Uint8Array): ZipReader {
  unzipMatching(bytes, () => false); // reject a non-zip now, not at first read
  return {
    read: (name) => Object.values(unzipMatching(bytes, (n) => n === name))[0],
  };
}

/** `mimetype` is stored, as EPUB requires; `mtime` pins every entry's
 * timestamp so the same input makes the same bytes. */
export function writeZip(entries: { name: string; data: Uint8Array | string }[], mtime: Date): Uint8Array {
  const files: Zippable = {};
  for (const { name, data } of entries) {
    const bytes = typeof data === "string" ? strToU8(data) : data;
    files[name] = [bytes, { mtime, level: name === "mimetype" ? 0 : 6 }];
  }
  return zipSync(files);
}

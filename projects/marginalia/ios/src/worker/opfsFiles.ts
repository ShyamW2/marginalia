/**
 * core's `Files` seam on iOS (IPAD.md §3.2). A location is a string with a
 * scheme, so `resources.file_path` stays opaque to core and says which store
 * holds the bytes:
 *
 *   opfs:/library/<id>.epub     the origin-private file system (read/write)
 *   asset:/dictionary/data.noun files bundled into the app (read-only)
 *   vault:/Books/Title.md       the folder the reader picked (VaultPlugin.swift),
 *                               reached through the page (pageCalls.ts)
 *
 * `vault:/` is what Settings stores as the vault path on this host.
 *
 * ⚠️ Unlike the desktop's `nodeFiles`, these methods really do yield, so two
 * requests can interleave between a read and the write after it (NOTES.md
 * "M51", "For M53"). Writes go through a per-location queue so that two writes
 * to one file at least land whole and in order.
 */
import type { FileReader, FileRoot, Files } from "@marginalia/core/platform/host.js";
import * as posix from "@marginalia/core/platform/posixPath.js";
import { callPage } from "./pageCalls.js";

export const VAULT_ROOT = "vault:/";

const ROOTS: Record<FileRoot, string> = {
  library: "opfs:/library",
  digests: "opfs:/digests",
  models: "opfs:/models",
  dictionary: "asset:/dictionary",
};

/** The scratch root where an upload is staged before its handler runs. */
export const UPLOADS = "opfs:/uploads";

interface Parsed {
  scheme: "opfs" | "asset" | "vault";
  /** Path segments under the scheme's root, already normalized. */
  segments: string[];
}

function parse(location: string): Parsed {
  const match = /^(opfs|asset|vault):(\/.*)$/.exec(location);
  if (!match) throw new Error(`not a location on this host: ${location}`);
  const path = posix.normalize(match[2]);
  if (!path.startsWith("/")) throw new Error(`not an absolute location: ${location}`);
  return { scheme: match[1] as Parsed["scheme"], segments: path.split("/").filter(Boolean) };
}

function format(scheme: string, path: string): string {
  return `${scheme}:${posix.normalize(`/${path}`)}`;
}

function notFound(location: string): Error {
  return Object.assign(new Error(`ENOENT: no such file, '${location}'`), { code: "ENOENT" });
}

async function directory(segments: string[], create: boolean): Promise<FileSystemDirectoryHandle> {
  let dir = await navigator.storage.getDirectory();
  // Kept apart from the SAH pool's own directory, which the pool owns outright.
  dir = await dir.getDirectoryHandle("files", { create: true });
  for (const name of segments) dir = await dir.getDirectoryHandle(name, { create });
  return dir;
}

async function fileHandle(location: string, create = false): Promise<FileSystemFileHandle> {
  const { segments } = parse(location);
  const name = segments.pop();
  if (!name) throw new Error(`not a file: ${location}`);
  try {
    const dir = await directory(segments, create);
    return await dir.getFileHandle(name, { create });
  } catch (err) {
    if ((err as DOMException)?.name === "NotFoundError" || (err as DOMException)?.name === "TypeMismatchError") {
      throw notFound(location);
    }
    throw err;
  }
}

async function assetResponse(location: string, init?: RequestInit): Promise<Response> {
  const { segments } = parse(location);
  const response = await fetch(`/${segments.map(encodeURIComponent).join("/")}`, init);
  if (response.status === 404) throw notFound(location);
  if (!response.ok) throw new Error(`asset ${location}: HTTP ${response.status}`);
  return response;
}

/** The path under the picked folder, as VaultPlugin takes it. */
function vaultPath(location: string): string | null {
  const { scheme, segments } = parse(location);
  return scheme === "vault" ? segments.join("/") : null;
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function unbase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

const writeQueues = new Map<string, Promise<void>>();

function readOnly(location: string): never {
  throw new Error(`read-only location: ${location}`);
}

export const opfsFiles: Files = {
  locate: (root, ...segments) => opfsFiles.join(ROOTS[root], ...segments),
  join(base, ...segments) {
    const { scheme, segments: baseSegments } = parse(base);
    return format(scheme, posix.join(baseSegments.join("/"), ...segments));
  },
  resolveWithin(base, relPath) {
    const { scheme, segments } = parse(base);
    // An escape is refused, as node's path.relative check refuses it on the
    // desktop — not clamped at "/", which a root location would otherwise do.
    if (relPath.startsWith("/") || posix.normalize(relPath).split("/")[0] === "..") return null;
    const root = `/${segments.join("/")}`;
    const target = posix.normalize(posix.join(root, relPath));
    if (target !== root && !target.startsWith(root === "/" ? "/" : `${root}/`)) return null;
    return format(scheme, target);
  },

  async read(location) {
    const inVault = vaultPath(location);
    if (inVault !== null) return unbase64(await callPage<string>({ op: "vault.read", path: inVault }));
    if (parse(location).scheme === "asset") return new Uint8Array(await (await assetResponse(location)).arrayBuffer());
    const file = await (await fileHandle(location)).getFile();
    return new Uint8Array(await file.arrayBuffer());
  },

  write(location, data) {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const inVault = vaultPath(location);
    if (inVault !== null) return callPage<void>({ op: "vault.write", path: inVault, data: base64(bytes) });
    if (parse(location).scheme !== "opfs") readOnly(location);
    const previous = writeQueues.get(location) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      const handle = await fileHandle(location, true);
      // A sync access handle, not createWritable(): it exists in every WebKit
      // that has OPFS, and this code only ever runs in a Worker.
      const access = await handle.createSyncAccessHandle();
      try {
        access.truncate(0);
        let offset = 0;
        while (offset < bytes.byteLength) offset += access.write(bytes.subarray(offset), { at: offset });
        access.flush();
      } finally {
        access.close();
      }
    });
    writeQueues.set(location, next);
    return next.finally(() => {
      if (writeQueues.get(location) === next) writeQueues.delete(location);
    });
  },

  async exists(location) {
    const inVault = vaultPath(location);
    if (inVault !== null) return callPage<boolean>({ op: "vault.exists", path: inVault });
    const { scheme, segments } = parse(location);
    if (scheme === "asset") {
      try {
        await assetResponse(location, { method: "HEAD" });
        return true;
      } catch {
        return false;
      }
    }
    const name = segments.pop();
    try {
      const dir = await directory(segments, false);
      if (!name) return true;
      try {
        await dir.getFileHandle(name);
        return true;
      } catch {
        await dir.getDirectoryHandle(name);
        return true;
      }
    } catch {
      return false;
    }
  },

  async list(location) {
    const inVault = vaultPath(location);
    if (inVault !== null) return callPage<string[]>({ op: "vault.list", path: inVault });
    const { scheme, segments } = parse(location);
    if (scheme === "asset") throw new Error(`cannot list bundled assets: ${location}`);
    let dir: FileSystemDirectoryHandle;
    try {
      dir = await directory(segments, false);
    } catch {
      throw notFound(location);
    }
    const names: string[] = [];
    for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name);
    return names;
  },

  async remove(location) {
    const inVault = vaultPath(location);
    if (inVault !== null) return callPage<void>({ op: "vault.remove", path: inVault });
    const { scheme, segments } = parse(location);
    if (scheme !== "opfs") readOnly(location);
    const name = segments.pop();
    if (!name) return;
    try {
      const dir = await directory(segments, false);
      await dir.removeEntry(name);
    } catch {
      // not there: not an error (host.ts)
    }
  },

  async openReader(location): Promise<FileReader> {
    if (parse(location).scheme === "asset") return assetReader(location);
    if (vaultPath(location) !== null) {
      const whole = await opfsFiles.read(location);
      return {
        size: whole.byteLength,
        async read(target, position) {
          target.set(whole.subarray(position, position + target.length));
        },
        close: async () => {},
      };
    }
    const file = await (await fileHandle(location)).getFile();
    return {
      size: file.size,
      async read(target, position) {
        const chunk = new Uint8Array(await file.slice(position, position + target.length).arrayBuffer());
        target.set(chunk);
      },
      close: async () => {},
    };
  },
};

/**
 * A bundled file read by ranges, which Capacitor's asset handler serves
 * (WebViewAssetHandler answers `Range` with 206). WordNet's data files are
 * tens of megabytes, and Define reads a few hundred bytes of one by binary
 * search, so the whole file is fetched only if ranges turn out to be refused.
 */
async function assetReader(location: string): Promise<FileReader> {
  const head = await assetResponse(location, { headers: { range: "bytes=0-0" } });
  const total = /\/(\d+)$/.exec(head.headers.get("content-range") ?? "")?.[1];
  if (head.status !== 206 || total === undefined) {
    const whole = new Uint8Array(await head.arrayBuffer());
    return {
      size: whole.byteLength,
      async read(target, position) {
        target.set(whole.subarray(position, position + target.length));
      },
      close: async () => {},
    };
  }
  await head.arrayBuffer();
  return {
    size: Number(total),
    async read(target, position) {
      if (target.length === 0) return;
      const end = position + target.length - 1;
      const part = await assetResponse(location, { headers: { range: `bytes=${position}-${end}` } });
      target.set(new Uint8Array(await part.arrayBuffer()).subarray(0, target.length));
    },
    close: async () => {},
  };
}

/**
 * Copies an uploaded `File` into OPFS a chunk at a time, so an import is never
 * held whole in memory on its way to disk (M46's rule, kept on this host).
 */
export async function stageBlob(blob: Blob, location: string): Promise<void> {
  const handle = await fileHandle(location, true);
  const access = await handle.createSyncAccessHandle();
  try {
    access.truncate(0);
    const reader = blob.stream().getReader();
    let offset = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let written = 0;
      while (written < value.byteLength) written += access.write(value.subarray(written), { at: offset + written });
      offset += value.byteLength;
    }
    access.flush();
  } finally {
    access.close();
  }
}

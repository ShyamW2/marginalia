import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import type { FileRoot, Files } from "@marginalia/core/platform/host.js";
import { DIGEST_DIR, LIBRARY_DIR, MODELS_DIR, resolveUnpackedPath } from "../paths.js";

const require = createRequire(import.meta.url);

function rootDir(root: FileRoot): string {
  switch (root) {
    case "library":
      return LIBRARY_DIR;
    case "digests":
      return DIGEST_DIR;
    case "models":
      return MODELS_DIR;
    case "dictionary":
      // Throws if wordnet-db is missing, which Define treats as "no dictionary".
      // M44 (DESKTOP.md §3.3): its own path is a virtual one inside
      // `app.asar` once packaged — resolveUnpackedPath rewrites that.
      return resolveUnpackedPath(require("wordnet-db").path as string);
  }
}

/**
 * ⚠️ The bodies are deliberately synchronous inside `async`. The interface is
 * asynchronous for the iOS host; here, completing within the same macrotask
 * means no other request can land between a read and the write that follows
 * it, exactly as when core called `fs` directly.
 */
export const nodeFiles: Files = {
  locate: (root, ...segments) => path.join(rootDir(root), ...segments),
  join: (base, ...segments) => path.join(path.resolve(base), ...segments),
  resolveWithin(base, relPath) {
    const root = path.resolve(base);
    const target = path.resolve(root, relPath);
    const fromRoot = path.relative(root, target);
    return fromRoot.startsWith("..") || path.isAbsolute(fromRoot) ? null : target;
  },
  async read(location) {
    return fs.readFileSync(location);
  },
  async write(location, data) {
    fs.mkdirSync(path.dirname(location), { recursive: true });
    fs.writeFileSync(location, data);
  },
  async exists(location) {
    return fs.existsSync(location);
  },
  async list(location) {
    return fs.readdirSync(location);
  },
  async remove(location) {
    fs.rmSync(location, { force: true });
  },
  // Real asynchronous reads: the dictionary's binary search always was.
  async openReader(location) {
    const handle = await fs.promises.open(location, "r");
    const { size } = await handle.stat();
    return {
      size,
      async read(target, position) {
        await handle.read(target, 0, target.length, position);
      },
      close: () => handle.close(),
    };
  },
};

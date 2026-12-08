import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig({
  // One copy of core under test: server/'s host (testing/setup.ts) imports
  // `@marginalia/core/…`, and must reach these sources rather than a stale dist/.
  resolve: { alias: [{ find: /^@marginalia\/core\/(.*)\.js$/, replacement: `${src}/$1.ts` }] },
  // IPAD.md §7: this suite runs against a host. Today that is the Node one;
  // M53 adds a second run of the same tests against WASM SQLite.
  test: { include: ["src/**/*.test.ts"], setupFiles: ["./testing/setup.ts"] },
});

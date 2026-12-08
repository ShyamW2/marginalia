import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const core = fileURLToPath(new URL("../core/src", import.meta.url));

export default defineConfig({
  // Test core's sources, not whatever its dist/ was last built from.
  resolve: { alias: [{ find: /^@marginalia\/core\/(.*)\.js$/, replacement: `${core}/$1.ts` }] },
  test: { include: ["src/**/*.test.ts"], setupFiles: ["./src/host/install.ts"] },
});

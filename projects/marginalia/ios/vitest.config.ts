import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const coreSrc = fileURLToPath(new URL("../core/src", import.meta.url));

export default defineConfig({
  // core's sources, as core's own suite resolves them (core/vitest.config.ts).
  resolve: { alias: [{ find: /^@marginalia\/core\/(.*)\.js$/, replacement: `${coreSrc}/$1.ts` }] },
  test: { include: ["src/**/*.test.ts"] },
});

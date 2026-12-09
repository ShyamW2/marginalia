import { defineConfig } from "vite";
import path from "node:path";

// The real snapshot code is imported from web/ (probe 3), so Vite must be allowed to read it.
const projectRoot = path.resolve(import.meta.dirname, "../..");

export default defineConfig({
  root: "src",
  publicDir: path.resolve(import.meta.dirname, "public"),
  base: "./",
  build: { outDir: path.resolve(import.meta.dirname, "dist"), emptyOutDir: true, target: "safari16" },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
  server: { fs: { allow: [projectRoot] } },
});

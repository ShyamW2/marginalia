/**
 * Builds the iPad app's page: web/ unchanged, entered through src/main/boot.ts,
 * which installs the /api transport first. The output is Capacitor's webDir.
 */
import { defaultClientConditions, defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../server/package.json"));

/**
 * The bundled read-only files `opfsFiles` serves as `asset:/…`: WordNet's data
 * for Define (IPAD.md §2, "wordnet-db's data is bundled"), and web/public.
 * Copied into ios/public (gitignored) so the dev server serves them too.
 */
function bundledAssets(): Plugin {
  const copy = () => {
    const pub = path.join(here, "public");
    mkdirSync(pub, { recursive: true });
    cpSync(path.join(here, "../web/public"), pub, { recursive: true });
    const dict = require("wordnet-db").path as string;
    const target = path.join(pub, "dictionary");
    if (!existsSync(target) || readdirSync(target).length === 0) cpSync(dict, target, { recursive: true });
  };
  return { name: "marginalia-ios-assets", buildStart: copy, configureServer: copy };
}

export default defineConfig({
  root: here,
  plugins: [react(), bundledAssets()],
  resolve: { conditions: ["marginalia-source", ...defaultClientConditions] },
  worker: { format: "es" },
  build: { outDir: "dist", emptyOutDir: true, target: "safari16" },
  server: {
    port: 5174,
    strictPort: true,
    host: true,
    // The installed app loads this over the LAN or Tailscale (README dev loop).
    allowedHosts: [".ts.net", ".local"],
    fs: { allow: [path.join(here, "..")] },
  },
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
});

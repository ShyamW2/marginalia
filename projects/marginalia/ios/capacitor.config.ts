import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The iPad app (IPAD.md §1). `native/` is the Xcode project.
 *
 * Development loop (TASKS.md M53): run `pnpm dev` in ios/ on the Mac, then
 *   MARGINALIA_DEV_URL=http://<mac>.<tailnet>.ts.net:5174 pnpm exec cap sync ios
 * and press Run in Xcode. The installed app then loads the page from Vite, with
 * hot reload, while the server still runs on the iPad in the Worker — so the
 * Mac serves code only, never the library. A plain `pnpm sync` (no variable)
 * puts the bundled page back.
 */
const devUrl = process.env.MARGINALIA_DEV_URL;

const config: CapacitorConfig = {
  appId: "com.marginalia.reader.dev",
  appName: "Marginalia",
  webDir: "dist",
  ios: {
    path: "native",
    contentInset: "never",
    webContentsDebuggingEnabled: true,
  },
  ...(devUrl ? { server: { url: devUrl, cleartext: true } } : {}),
};

export default config;

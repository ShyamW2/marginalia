/**
 * The page's entry on the iPad. In order, before any of the app's own code:
 *  1. start the Worker that runs core (the server, IPAD.md §1);
 *  2. route `/api/` through it, for `fetch` and `XMLHttpRequest` alike (§3.3);
 *  3. hand it the Keychain's keys (§3.2's `Secrets`);
 *  4. load web/src/main.tsx, unchanged;
 *  5. take books opened into the app from Files or a share sheet.
 * The app renders at once; its requests wait in the Worker until the library
 * is open, and bootScreen.ts covers the wait only if it runs long.
 */
import type { FromWorker, ToWorker } from "../shared/protocol.js";
import { createTransport, installFetchInterceptor, installXhrShim } from "./transport.js";
import { showBootState } from "./bootScreen.js";
import { keychain } from "./keychain.js";
import { watchOpenedFiles } from "./openedFiles.js";

const worker = new Worker(new URL("../worker/worker.ts", import.meta.url), { type: "module", name: "marginalia-core" });

const transport = createTransport(worker, (message: FromWorker) => {
  if (message.type === "state") showBootState(message.state);
  else if (message.type === "secret") {
    keychain.write(message.key, message.value).catch((err: unknown) => console.error("Keychain write failed", err));
  }
});
installFetchInterceptor(transport);
installXhrShim(transport);

const secrets = await keychain.getAll().catch((err: unknown) => {
  console.error("Keychain read failed", err);
  return {};
});
worker.postMessage({ type: "boot", secrets, vault: false } satisfies ToWorker);

await import("../../../web/src/main.tsx");
watchOpenedFiles();

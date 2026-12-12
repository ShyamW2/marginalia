/**
 * The page's entry on the iPad. In order, before any of the app's own code:
 *  1. start the Worker that runs core (the server, IPAD.md §1);
 *  2. route `/api/` through it, for `fetch` and `XMLHttpRequest` alike (§3.3);
 *  3. hand it the Keychain's keys (§3.2's `Secrets`) and what native plugins exist;
 *  4. load web/src/main.tsx, unchanged;
 *  5. take books opened into the app from Files or a share sheet;
 *  6. tell native code when an editable field has focus (editMenu.ts, M54);
 *  7. leave the snapshot probe on `globalThis` for Web Inspector (snapshotProbe.ts, M54).
 * The app renders at once; its requests wait in the Worker until the library
 * is open, and bootScreen.ts covers the wait only if it runs long.
 */
import type { FromWorker, ToWorker } from "../shared/protocol.js";
import { createTransport, installFetchInterceptor, installXhrShim } from "./transport.js";
import { showBootState } from "./bootScreen.js";
import { keychain } from "./keychain.js";
import { watchOpenedFiles } from "./openedFiles.js";
import { answerVaultCall, hasVaultPlugin } from "./vault.js";
import { answerChatGPTCall, cancelUpstream, hasChatGPTPlugin, startUpstream } from "./chatgpt.js";
import { watchEditableFocus } from "./editMenu.js";
import { installSnapshotProbe } from "./snapshotProbe.js";

const worker = new Worker(new URL("../worker/worker.ts", import.meta.url), { type: "module", name: "marginalia-core" });

const transport = createTransport(worker, (message: FromWorker) => {
  if (message.type === "state") showBootState(message.state);
  else if (message.type === "call") {
    const { id, call } = message;
    const answer = call.op.startsWith("chatgpt.")
      ? answerChatGPTCall(call as Parameters<typeof answerChatGPTCall>[0])
      : answerVaultCall(call);
    answer.then(
      (result) => worker.postMessage({ type: "reply", id, ok: true, result } satisfies ToWorker),
      (err: unknown) => {
        const error = err instanceof Error ? err.message : String(err);
        // Capacitor carries the plugin's reject code: ENOENT is what core's callers
        // expect, and "signed_out"/"cancelled" are what the ChatGPT routes read.
        const code = (err as { code?: string })?.code;
        worker.postMessage({ type: "reply", id, ok: false, error, code } satisfies ToWorker);
      },
    );
  }
  else if (message.type === "upstream") {
    startUpstream(message.id, message.request, (reply) => worker.postMessage(reply satisfies ToWorker));
  }
  else if (message.type === "upstreamCancel") cancelUpstream(message.id);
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
worker.postMessage({ type: "boot", secrets, vault: hasVaultPlugin(), chatgpt: hasChatGPTPlugin() } satisfies ToWorker);

await import("../../../web/src/main.tsx");
watchOpenedFiles();
watchEditableFocus();
installSnapshotProbe();

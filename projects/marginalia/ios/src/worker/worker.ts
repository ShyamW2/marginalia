/**
 * The iPad's server (IPAD.md §1, §3): core/ running in a Web Worker, over WASM
 * SQLite persisted to OPFS. The page posts every `/api/` request here
 * (main/transport.ts) and gets back a `Response`, streamed.
 */
import sqlite3InitModule, { type Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { setHost } from "@marginalia/core/platform/host.js";
import { runMigrations } from "@marginalia/core/migrate.js";
import { apiRoutes } from "@marginalia/core/api/routes.js";
import type { Db } from "@marginalia/core/platform/db.js";
import type { BootState, FromWorker, ToWorker, UploadPart } from "../shared/protocol.js";
import { configure, wrapDatabase } from "./wasmDb.js";
import { opfsFiles, stageBlob, UPLOADS } from "./opfsFiles.js";
import { createJsHash } from "./jsHash.js";
import { offscreenCanvas } from "./offscreenCanvas.js";
import { createKeychainSecrets } from "./keychainSecrets.js";
import { createMatcher, dispatch, errorJson } from "./dispatch.js";
import { openPool, POOL_DB } from "./pool.js";
import { iosProviders } from "./providers.js";
import { capabilitiesResponse, healthResponse } from "./local.js";
import { installPdfjsFakeWorker } from "./pdfjs.js";
import { callPage, connectPageCalls, settlePageCall } from "./pageCalls.js";
import { createChatGPTHost, type ChatGPTHost } from "./chatgpt.js";
import { vaultFolderResponse } from "./vaultRoute.js";
import { createUpstreamFetch } from "./upstream.js";

const post = (message: FromWorker, transfer: Transferable[] = []) => self.postMessage(message, { transfer });
connectPageCalls((message) => post(message));
const upstream = createUpstreamFetch((message) => post(message));
const setState = (state: BootState) => post({ type: "state", state });

let db: Db | undefined;
let vault = false;
let chatgpt: ChatGPTHost | null = null;
let resolveReady!: () => void;
const ready = new Promise<void>((resolve) => (resolveReady = resolve));
/** Set when the library cannot be opened: requests get a 503, not an empty answer. */
let bootError: string | undefined;
function fail(error: string): void {
  bootError = error;
  setState({ phase: "failed", error });
  resolveReady();
}

async function boot(secrets: Record<string, string>): Promise<void> {
  setState({ phase: "opening" });
  setHost({
    files: opfsFiles,
    canvas: offscreenCanvas,
    hash: createJsHash(() => opfsFiles),
    secrets: createKeychainSecrets(secrets, (key, value) => post({ type: "secret", key, value })),
    platform: { capabilities: () => ({ audio: false, cliProviders: false, vault, vaultPicker: vault, editMenu: false, fullscreen: false }) },
    providers: iosProviders(chatgpt, upstream.fetch),
  });
  installPdfjsFakeWorker();

  let sqlite3: Sqlite3Static;
  try {
    sqlite3 = await sqlite3InitModule();
  } catch (err) {
    fail(`SQLite did not load: ${String(err)}`);
    return;
  }
  const pool = await openPool(sqlite3, (attempt, error) => setState({ phase: "busy", attempt, error }));
  if ("error" in pool) {
    fail(pool.error);
    return;
  }
  try {
    db = configure(wrapDatabase(sqlite3, new pool.value.OpfsSAHPoolDb(POOL_DB)));
    runMigrations(db);
  } catch (err) {
    fail(`The library could not be opened: ${String(err)}`);
    return;
  }
  setState({ phase: "ready" });
  resolveReady();
}

const match = createMatcher(apiRoutes);
const live = new Map<number, ReadableStreamDefaultReader<Uint8Array>>();
const cancelled = new Set<number>();

async function handle(id: number, request: Request, upload: UploadPart | undefined): Promise<void> {
  // Answered before the library opens, so the page's health check does not
  // report a dead server while the "busy" state is showing.
  let early = healthResponse(request) ?? capabilitiesResponse(request);
  let response: Response;
  if (early) response = early;
  else if ((await ready, bootError)) response = errorJson(503, "library_unavailable");
  else if (vault && (early = await vaultFolderResponse(request, db!))) response = early;
  else if (chatgpt && (early = await chatgpt.response(request))) response = early;
  else {
    response = await dispatch(request, upload, {
      match,
      db: () => db!,
      files: opfsFiles,
      uploads: UPLOADS,
      stage: (part, location) => stageBlob(part.file, location),
    }).catch((err: unknown) => errorJson(500, err instanceof Error ? err.message : "internal_error"));
  }

  const headers: [string, string][] = [];
  response.headers.forEach((value, name) => headers.push([name, value]));
  post({ type: "head", id, status: response.status, headers });
  if (!response.body) {
    cancelled.delete(id);
    post({ type: "end", id });
    return;
  }
  const reader = response.body.getReader();
  live.set(id, reader);
  try {
    if (cancelled.has(id)) await reader.cancel();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      // Copied when it is a view of something larger, so the transfer cannot
      // detach a buffer the handler still holds.
      const bytes = value.byteOffset === 0 && value.byteLength === value.buffer.byteLength ? value : value.slice();
      post({ type: "chunk", id, bytes }, [bytes.buffer]);
    }
    post({ type: "end", id });
  } catch (err) {
    if (!cancelled.has(id)) post({ type: "fail", id, message: err instanceof Error ? err.message : String(err) });
  } finally {
    live.delete(id);
    cancelled.delete(id);
  }
}

self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  switch (data.type) {
    case "boot":
      vault = data.vault;
      chatgpt = data.chatgpt ? createChatGPTHost(callPage, upstream.fetch) : null;
      void boot(data.secrets);
      return;
    case "request": {
      const { id, method, url, headers, body, upload } = data;
      const request = new Request(url, { method, headers, body: method === "GET" || method === "HEAD" ? undefined : body });
      void handle(id, request, upload);
      return;
    }
    case "reply":
      settlePageCall(data);
      return;
    case "upstreamHead":
    case "upstreamChunk":
    case "upstreamEnd":
      upstream.settle(data);
      return;
    case "cancel": {
      cancelled.add(data.id);
      // The only way a handler learns its reader has gone (NOTES.md "M52").
      void live.get(data.id)?.cancel();
      return;
    }
  }
};


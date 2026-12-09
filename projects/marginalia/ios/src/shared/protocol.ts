/**
 * The messages between the page and the Worker that runs core (IPAD.md §3.3).
 * The page turns each `/api/` request (from `fetch` or `XMLHttpRequest`) into a
 * `request`; the Worker answers with `head`, then `chunk`s, then `end` — so a
 * streamed thread arrives word by word, exactly as it does over HTTP.
 */

/** The file part of a multipart body. A `File` is structured-cloned without
 * copying its bytes, so a 200MB import is never read into the page's memory. */
export interface UploadPart {
  field: string;
  file: Blob;
  filename: string;
}

export interface WireRequest {
  type: "request";
  id: number;
  method: string;
  /** Absolute, so `new URL(request.url)` works in handlers. */
  url: string;
  headers: [string, string][];
  body?: ArrayBuffer;
  upload?: UploadPart;
}

/** The page has stopped reading (abort, or the stream was cancelled). */
export interface WireCancel {
  type: "cancel";
  id: number;
}

export interface WireSecretsChanged {
  type: "secret";
  key: string;
  /** null: forget it. */
  value: string | null;
}

/**
 * What the Worker asks the page to do, because only the page can reach a
 * Capacitor plugin: the vault folder lives behind VaultPlugin.swift, and the
 * ChatGPT sign-in behind ChatGPTPlugin.swift.
 */
export type PageCall =
  | { op: "vault.pick" }
  | { op: "vault.current" }
  | { op: "vault.read"; path: string }
  | { op: "vault.write"; path: string; data: string }
  | { op: "vault.exists"; path: string }
  | { op: "vault.list"; path: string }
  | { op: "vault.remove"; path: string }
  | { op: "chatgpt.status" }
  | { op: "chatgpt.signIn" }
  | { op: "chatgpt.signOut" }
  /** A current access token. `refresh`: the last one was refused. */
  | { op: "chatgpt.token"; refresh: boolean };

/** What the ChatGPT plugin reports about the sign-in. Never a token. */
export interface ChatGPTStatus {
  signedIn: boolean;
  email: string | null;
}

/** `chatgpt.token`'s answer. The refresh token never leaves native code. */
export interface ChatGPTAccessToken {
  accessToken: string;
  /** Milliseconds since the epoch. */
  expiresAt: number;
}

export interface WireReply {
  type: "reply";
  id: number;
  ok: boolean;
  /** base64 for `vault.read`; a folder name or null for pick/current; etc. */
  result?: unknown;
  error?: string;
  /** "ENOENT" when the vault path does not exist; "signed_out" when a
   * ChatGPT token is asked for and nobody is signed in. */
  code?: string;
}

/**
 * A request the Worker cannot make itself, so native code makes it
 * (ChatGPTPlugin.swift `fetch`). OpenAI's successful `/v1/responses` answer
 * carries no `Access-Control-Allow-Origin`, and WebKit drops it as "Load
 * failed" (NOTES.md "M53 Verify"). The plugin allows only the URLs in
 * worker/upstream.ts's `UPSTREAM_URLS`; the body is a string because both are
 * JSON.
 */
export interface UpstreamRequest {
  url: string;
  method: string;
  headers: [string, string][];
  body?: string;
}

/** The native answer to an `upstream`, relayed by the page. Like `head`/`chunk`/
 * `end` in the other direction. `text` is whole lines: the plugin flushes at
 * newlines, so a chunk never splits a UTF-8 sequence. */
export type UpstreamEvent =
  | { type: "upstreamHead"; id: number; status: number; headers: [string, string][] }
  | { type: "upstreamChunk"; id: number; text: string }
  /** `error`: the request failed (before or after the head). */
  | { type: "upstreamEnd"; id: number; error?: string };

export type ToWorker = WireRequest | WireCancel | WireBoot | WireReply | UpstreamEvent;

export interface WireBoot {
  type: "boot";
  secrets: Record<string, string>;
  /** Native capabilities the page learned from Capacitor (the vault plugin). */
  vault: boolean;
  /** The ChatGPT sign-in plugin is present, so `chatgpt-signin` can be offered. */
  chatgpt: boolean;
}

export type FromWorker =
  | { type: "head"; id: number; status: number; headers: [string, string][] }
  | { type: "chunk"; id: number; bytes: Uint8Array }
  | { type: "end"; id: number }
  | { type: "fail"; id: number; message: string }
  | { type: "state"; state: BootState }
  | { type: "call"; id: number; call: PageCall }
  | { type: "upstream"; id: number; request: UpstreamRequest }
  /** The Worker stopped reading an `upstream` (abort, or the stream was cancelled). */
  | { type: "upstreamCancel"; id: number }
  | WireSecretsChanged;

/**
 * Where the Worker is in opening the library. `busy` is the designed state the
 * page shows while the SAH pool is still locked by a page that is going away
 * (decisions.md 2026-12-08 latest): never an empty library.
 */
export type BootState =
  | { phase: "opening" }
  | { phase: "busy"; attempt: number; error: string }
  | { phase: "ready" }
  | { phase: "failed"; error: string };

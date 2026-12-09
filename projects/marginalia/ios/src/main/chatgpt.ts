/**
 * The page's side of the ChatGPT sign-in (native/App/App/ChatGPTPlugin.swift):
 * answers the Worker's `chatgpt.*` calls (shared/protocol.ts, PageCall).
 * The plugin keeps the refresh token in the Keychain and hands out only the
 * current access token; nothing here stores either.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import type {
  ChatGPTAccessToken,
  ChatGPTStatus,
  PageCall,
  ToWorker,
  UpstreamEvent,
  UpstreamRequest,
} from "../shared/protocol.js";

/** What the plugin's `fetch` callback receives, once per event. */
type NativeFetchEvent =
  | { kind: "head"; status: number; headers: Record<string, string> }
  | { kind: "chunk"; text: string }
  | { kind: "end" };

interface ChatGPTPlugin {
  status(): Promise<ChatGPTStatus>;
  signIn(): Promise<ChatGPTStatus>;
  signOut(): Promise<ChatGPTStatus>;
  accessToken(options: { refresh: boolean }): Promise<ChatGPTAccessToken>;
  /** A callback method: called with each event, or with an error once. */
  fetch(
    options: { id: number; url: string; method: string; headers: Record<string, string>; body?: string },
    callback: (event: NativeFetchEvent | null, err?: { message?: string }) => void,
  ): Promise<string>;
  cancelFetch(options: { id: number }): Promise<void>;
}

const plugin = registerPlugin<ChatGPTPlugin>("MarginaliaChatGPT");

/** Whether this host can run the sign-in at all. */
export function hasChatGPTPlugin(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("MarginaliaChatGPT");
}

export async function answerChatGPTCall(call: Extract<PageCall, { op: `chatgpt.${string}` }>): Promise<unknown> {
  switch (call.op) {
    case "chatgpt.status":
      return plugin.status();
    case "chatgpt.signIn":
      return plugin.signIn();
    case "chatgpt.signOut":
      return plugin.signOut();
    case "chatgpt.token":
      return plugin.accessToken({ refresh: call.refresh });
  }
}

/**
 * Makes one of the Worker's `upstream` requests in native code and relays the
 * response back as `UpstreamEvent`s (worker/upstream.ts says why). The ids are
 * the Worker's; there is one Worker, so they cannot collide.
 */
export function startUpstream(id: number, request: UpstreamRequest, send: (message: ToWorker) => void): void {
  let ended = false;
  const relay = (event: UpstreamEvent) => {
    if (ended) return;
    if (event.type === "upstreamEnd") ended = true;
    send(event);
  };
  plugin
    .fetch(
      { id, url: request.url, method: request.method, headers: Object.fromEntries(request.headers), body: request.body },
      (event, err) => {
        if (err || !event) relay({ type: "upstreamEnd", id, error: err?.message ?? "Load failed" });
        else if (event.kind === "head") relay({ type: "upstreamHead", id, status: event.status, headers: Object.entries(event.headers) });
        else if (event.kind === "chunk") relay({ type: "upstreamChunk", id, text: event.text });
        else relay({ type: "upstreamEnd", id });
      },
    )
    .catch((err: unknown) => relay({ type: "upstreamEnd", id, error: err instanceof Error ? err.message : String(err) }));
}

export function cancelUpstream(id: number): void {
  plugin.cancelFetch({ id }).catch(() => {});
}

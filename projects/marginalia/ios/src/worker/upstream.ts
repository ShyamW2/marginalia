/**
 * A `fetch` for the few requests the Worker cannot make itself: they go to
 * the page, which hands them to native code (ChatGPTPlugin.swift `fetch`), and
 * the response streams back as `upstreamHead`, `upstreamChunk`s, `upstreamEnd`
 * (shared/protocol.ts).
 *
 * Why: OpenAI's successful `200` from `/v1/responses` carries no
 * `Access-Control-Allow-Origin` (its error responses do, which is why a probe
 * with a bad token looked fine), so WebKit drops it and `fetch` throws "Load
 * failed" (NOTES.md "M53 Verify"). Native requests aren't subject to CORS.
 *
 * It behaves like `fetch` where the callers look: it rejects with a
 * `TypeError` when no response arrives, honours `signal`, and returns a
 * `Response` whose body streams. Only these URLs are accepted, here and again
 * in native code, which is the boundary that counts.
 */
import type { FromWorker, UpstreamEvent } from "../shared/protocol.js";

export const UPSTREAM_URLS: readonly string[] = [
  "https://api.openai.com/v1/responses",
  "https://api.openai.com/v1/models",
];

interface Pending {
  resolve(response: Response): void;
  reject(err: unknown): void;
  controller?: ReadableStreamDefaultController<Uint8Array>;
  done(): void;
}

export interface UpstreamFetch {
  fetch: typeof fetch;
  settle(event: UpstreamEvent): void;
}

export function createUpstreamFetch(post: (message: FromWorker) => void): UpstreamFetch {
  let nextId = 1;
  const pending = new Map<number, Pending>();
  const encoder = new TextEncoder();

  function upstreamFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const url = input instanceof Request ? input.url : String(input);
    if (!UPSTREAM_URLS.includes(url)) return Promise.reject(new TypeError(`Not an upstream URL: ${url}`));
    const body = init.body ?? undefined;
    if (body !== undefined && typeof body !== "string") {
      return Promise.reject(new TypeError("Upstream request bodies must be strings."));
    }
    const signal = init.signal ?? undefined;
    if (signal?.aborted) return Promise.reject(signal.reason);

    const headers: [string, string][] = [];
    new Headers(init.headers).forEach((value, name) => headers.push([name, value]));
    const id = nextId++;

    return new Promise<Response>((resolve, reject) => {
      const onAbort = () => {
        const entry = pending.get(id);
        if (!entry) return;
        pending.delete(id);
        post({ type: "upstreamCancel", id });
        entry.controller?.error(signal!.reason);
        entry.reject(signal!.reason);
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      pending.set(id, {
        resolve,
        reject,
        done: () => signal?.removeEventListener("abort", onAbort),
      });
      post({
        type: "upstream",
        id,
        request: { url, method: init.method ?? "GET", headers, body },
      });
    });
  }

  function settle(event: UpstreamEvent): void {
    const entry = pending.get(event.id);
    if (!entry) return;
    switch (event.type) {
      case "upstreamHead": {
        const body = new ReadableStream<Uint8Array>({
          start: (controller) => {
            entry.controller = controller;
          },
          cancel: () => {
            if (!pending.delete(event.id)) return;
            entry.done();
            post({ type: "upstreamCancel", id: event.id });
          },
        });
        let response: Response;
        try {
          response = new Response(body, { status: event.status, headers: event.headers });
        } catch (err) {
          // A status `Response` refuses with a body (204, or out of range).
          pending.delete(event.id);
          entry.done();
          post({ type: "upstreamCancel", id: event.id });
          entry.reject(new TypeError(`Unusable upstream response: ${String(err)}`));
          return;
        }
        entry.resolve(response);
        return;
      }
      case "upstreamChunk":
        entry.controller?.enqueue(encoder.encode(event.text));
        return;
      case "upstreamEnd": {
        pending.delete(event.id);
        entry.done();
        if (!entry.controller) {
          // No head: the request never got a response, as `fetch` reports it.
          entry.reject(new TypeError(event.error ?? "Load failed"));
        } else if (event.error) {
          entry.controller.error(new TypeError(event.error));
        } else {
          entry.controller.close();
        }
        return;
      }
    }
  }

  return { fetch: upstreamFetch as typeof fetch, settle };
}

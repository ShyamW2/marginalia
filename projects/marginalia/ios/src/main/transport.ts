/**
 * The iOS transport (IPAD.md §3.3): every request whose path starts with
 * `/api/` goes to the Worker running core, whether it was made with `fetch` or
 * with `XMLHttpRequest`. Everything else goes to the real one.
 *
 * ⚠️ Both are required. epub.js loads books with XHR (epubjs/src/utils/request.js),
 * and M50 measured a fetch-only interceptor at 0 hits with a book that never
 * opened. The library's upload is XHR too, for its progress events. Nothing in
 * web/ changes to suit this host (decisions.md 2026-12-08 latest).
 */
import type { FromWorker, ToWorker, UploadPart } from "../shared/protocol.js";

interface Pending {
  onHead(status: number, headers: Headers): void;
  onChunk(bytes: Uint8Array): void;
  onEnd(): void;
  onFail(message: string): void;
}

export interface Transport {
  /** Sends one request; returns a function that cancels it. */
  send(request: Omit<Extract<ToWorker, { type: "request" }>, "type" | "id">, pending: Pending): () => void;
}

export function isApiUrl(url: string | URL): boolean {
  const parsed = new URL(url, location.href);
  return parsed.origin === location.origin && parsed.pathname.startsWith("/api/");
}

export function createTransport(worker: Worker, onOther: (message: FromWorker) => void): Transport {
  let nextId = 1;
  const pending = new Map<number, Pending>();

  worker.addEventListener("message", ({ data }: MessageEvent<FromWorker>) => {
    if (data.type !== "head" && data.type !== "chunk" && data.type !== "end" && data.type !== "fail") {
      onOther(data);
      return;
    }
    const entry = pending.get(data.id);
    if (!entry) return;
    switch (data.type) {
      case "head":
        entry.onHead(data.status, new Headers(data.headers));
        return;
      case "chunk":
        entry.onChunk(data.bytes);
        return;
      case "end":
        pending.delete(data.id);
        entry.onEnd();
        return;
      case "fail":
        pending.delete(data.id);
        entry.onFail(data.message);
        return;
    }
  });

  return {
    send(request, entry) {
      const id = nextId++;
      pending.set(id, entry);
      const message: ToWorker = { type: "request", id, ...request };
      worker.postMessage(message, request.body ? [request.body] : []);
      return () => {
        if (!pending.delete(id)) return;
        worker.postMessage({ type: "cancel", id } satisfies ToWorker);
      };
    },
  };
}

/** A multipart body, reduced to its one file part. Every upload route in core
 * takes a single file field (core/api/http.ts, `Route.upload`). */
function uploadPart(body: FormData): UploadPart | undefined {
  for (const [field, value] of body.entries()) {
    if (typeof value !== "string") return { field, file: value, filename: value.name };
  }
  return undefined;
}

async function encodeBody(
  body: BodyInit | Document | null | undefined,
  headers: Headers,
): Promise<{ body?: ArrayBuffer; upload?: UploadPart }> {
  if (body == null) return {};
  if (body instanceof FormData) return { upload: uploadPart(body) };
  if (typeof body === "string") {
    if (!headers.has("content-type")) headers.set("content-type", "text/plain;charset=UTF-8");
    return { body: new TextEncoder().encode(body).buffer as ArrayBuffer };
  }
  if (body instanceof URLSearchParams) {
    if (!headers.has("content-type")) headers.set("content-type", "application/x-www-form-urlencoded;charset=UTF-8");
    return { body: new TextEncoder().encode(body.toString()).buffer as ArrayBuffer };
  }
  if (body instanceof Blob) {
    if (!headers.has("content-type") && body.type) headers.set("content-type", body.type);
    return { body: await body.arrayBuffer() };
  }
  if (body instanceof ArrayBuffer) return { body: body.slice(0) };
  if (ArrayBuffer.isView(body)) return { body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer };
  if (body instanceof ReadableStream) return { body: await new Response(body).arrayBuffer() };
  return { body: new TextEncoder().encode(String(body)).buffer as ArrayBuffer };
}

const abortError = () => new DOMException("The operation was aborted.", "AbortError");

export function installFetchInterceptor(transport: Transport): void {
  const realFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    if (!isApiUrl(url)) return realFetch(input, init);

    const source = input instanceof Request ? input : undefined;
    const method = (init?.method ?? source?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers ?? source?.headers);
    const signal = init?.signal ?? source?.signal ?? undefined;
    if (signal?.aborted) throw abortError();
    const rawBody = init?.body !== undefined ? init.body : source && method !== "GET" && method !== "HEAD" ? await source.arrayBuffer() : undefined;
    const { body, upload } = await encodeBody(rawBody, headers);
    const headerList: [string, string][] = [];
    headers.forEach((value, name) => headerList.push([name, value]));

    return new Promise<Response>((resolve, reject) => {
      let controller!: ReadableStreamDefaultController<Uint8Array>;
      let settled = false;
      let done = false;
      const stream = new ReadableStream<Uint8Array>({
        start: (c) => void (controller = c),
        cancel: () => {
          done = true;
          cancel();
        },
      });
      const cancel = transport.send(
        { method, url: new URL(url, location.href).href, headers: headerList, body, upload },
        {
          onHead(status, responseHeaders) {
            settled = true;
            const nullBody = status === 204 || status === 205 || status === 304 || method === "HEAD";
            resolve(new Response(nullBody ? null : stream, { status, headers: responseHeaders }));
          },
          onChunk: (bytes) => !done && controller.enqueue(bytes),
          onEnd() {
            if (done) return;
            done = true;
            controller.close();
          },
          onFail(message) {
            if (!settled) reject(new TypeError(`Load failed: ${message}`));
            else if (!done) controller.error(new TypeError(message));
            done = true;
          },
        },
      );
      signal?.addEventListener(
        "abort",
        () => {
          if (done) return;
          done = true;
          cancel();
          if (!settled) reject(abortError());
          else controller.error(abortError());
        },
        { once: true },
      );
    });
  };
}

/**
 * `XMLHttpRequest` for `/api/` URLs. The real object is kept (so `instanceof`,
 * `upload`, `addEventListener` and the handler properties are genuine) and its
 * state is answered from the Worker instead of the network. Only what the
 * callers in this app read is implemented: epub.js reads `readyState`,
 * `status`, `response`, `responseType`, `responseXML`; the library's upload
 * reads `status`, `responseText` and `upload.onprogress`.
 */
export function installXhrShim(transport: Transport): void {
  const proto = XMLHttpRequest.prototype;
  const real = {
    open: proto.open,
    send: proto.send,
    setRequestHeader: proto.setRequestHeader,
    abort: proto.abort,
    getResponseHeader: proto.getResponseHeader,
    getAllResponseHeaders: proto.getAllResponseHeaders,
  };

  interface Shim {
    method: string;
    url: string;
    headers: Headers;
    cancel?: () => void;
    responseHeaders?: Headers;
    done: boolean;
  }
  const shims = new WeakMap<XMLHttpRequest, Shim>();

  const define = (xhr: XMLHttpRequest, values: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(values)) {
      Object.defineProperty(xhr, key, { configurable: true, get: () => value });
    }
  };
  const fire = (target: EventTarget, type: string, loaded = 0, total = 0) =>
    target.dispatchEvent(new ProgressEvent(type, { lengthComputable: total > 0, loaded, total }));

  proto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    if (!isApiUrl(url)) {
      shims.delete(this);
      return (real.open as (...args: unknown[]) => void).call(this, method, url, ...rest);
    }
    shims.set(this, { method: method.toUpperCase(), url: new URL(url, location.href).href, headers: new Headers(), done: false });
    define(this, { readyState: XMLHttpRequest.OPENED, status: 0, statusText: "", response: null, responseText: "", responseXML: null, responseURL: "" });
    this.dispatchEvent(new Event("readystatechange"));
  } as typeof proto.open;

  proto.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
    const shim = shims.get(this);
    if (!shim) return real.setRequestHeader.call(this, name, value);
    shim.headers.append(name, value);
  };

  proto.getResponseHeader = function (this: XMLHttpRequest, name: string) {
    const shim = shims.get(this);
    if (!shim) return real.getResponseHeader.call(this, name);
    return shim.responseHeaders?.get(name) ?? null;
  };

  proto.getAllResponseHeaders = function (this: XMLHttpRequest) {
    const shim = shims.get(this);
    if (!shim) return real.getAllResponseHeaders.call(this);
    let all = "";
    shim.responseHeaders?.forEach((value, name) => (all += `${name}: ${value}\r\n`));
    return all;
  };

  proto.abort = function (this: XMLHttpRequest) {
    const shim = shims.get(this);
    if (!shim) return real.abort.call(this);
    if (shim.done) return;
    shim.done = true;
    shim.cancel?.();
    define(this, { readyState: XMLHttpRequest.DONE, status: 0 });
    this.dispatchEvent(new Event("readystatechange"));
    fire(this, "abort");
    fire(this, "loadend");
  };

  proto.send = function (this: XMLHttpRequest, rawBody?: Document | XMLHttpRequestBodyInit | null) {
    const shim = shims.get(this);
    if (!shim) return real.send.call(this, rawBody);
    const xhr = this;
    const chunks: Uint8Array[] = [];
    let status = 0;

    void encodeBody(rawBody as BodyInit | null | undefined, shim.headers).then(({ body, upload }) => {
      if (shim.done) return;
      const total = upload?.file.size ?? body?.byteLength ?? 0;
      fire(xhr, "loadstart");
      if (total > 0) {
        // The page's bytes are handed over in one structured clone, so the
        // upload is "sent" at once; the app's progress bar only needs the ends.
        fire(xhr.upload, "loadstart", 0, total);
        fire(xhr.upload, "progress", total, total);
        fire(xhr.upload, "load", total, total);
        fire(xhr.upload, "loadend", total, total);
      }
      const headerList: [string, string][] = [];
      shim.headers.forEach((value, name) => headerList.push([name, value]));
      shim.cancel = transport.send(
        { method: shim.method, url: shim.url, headers: headerList, body, upload },
        {
          onHead(code, headers) {
            status = code;
            shim.responseHeaders = headers;
            define(xhr, { readyState: XMLHttpRequest.HEADERS_RECEIVED, status: code, statusText: "", responseURL: shim.url });
            xhr.dispatchEvent(new Event("readystatechange"));
          },
          onChunk: (bytes) => chunks.push(bytes),
          onEnd() {
            if (shim.done) return;
            shim.done = true;
            const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
            let offset = 0;
            for (const chunk of chunks) {
              bytes.set(chunk, offset);
              offset += chunk.byteLength;
            }
            const type = xhr.responseType;
            const text = type === "" || type === "text" || type === "json" ? new TextDecoder().decode(bytes) : "";
            let response: unknown;
            if (type === "arraybuffer") response = bytes.buffer;
            else if (type === "blob") response = new Blob([bytes], { type: shim.responseHeaders?.get("content-type") ?? "" });
            else if (type === "json") {
              try {
                response = JSON.parse(text);
              } catch {
                response = null;
              }
            } else response = text;
            define(xhr, {
              readyState: XMLHttpRequest.DONE,
              status,
              response,
              ...(type === "" || type === "text" ? { responseText: text } : {}),
            });
            xhr.dispatchEvent(new Event("readystatechange"));
            fire(xhr, "load", bytes.byteLength, bytes.byteLength);
            fire(xhr, "loadend", bytes.byteLength, bytes.byteLength);
          },
          onFail() {
            if (shim.done) return;
            shim.done = true;
            define(xhr, { readyState: XMLHttpRequest.DONE, status: 0 });
            xhr.dispatchEvent(new Event("readystatechange"));
            fire(xhr, "error");
            fire(xhr, "loadend");
          },
        },
      );
    });
  };
}

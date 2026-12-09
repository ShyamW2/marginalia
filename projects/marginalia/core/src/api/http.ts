/**
 * What an `/api` route is (IPAD.md §3.3): a `Request` in, a `Response` out,
 * and nothing of any server framework. The desktop mounts these on Express
 * (server/src/http/expressAdapter.ts); iOS calls them from its Worker (M53).
 *
 * A host owes a handler three things. It matches `method` and `path` and passes
 * the decoded `:params`. It stages a multipart upload to a file first, when the
 * route names an `upload` field. And it turns a thrown error into a 500
 * `{ error: message }`.
 */
import type { Db } from "../platform/db.js";
import { getHost } from "../platform/host.js";
import type { LLMErrorCode } from "../llm/provider.js";

export interface StagedUpload {
  /** The name the file had where it came from. */
  filename: string;
  /** Where the host put it, readable through `Files`. The handler removes it. */
  location: string;
}

export interface RouteContext {
  db: Db;
  params: Record<string, string>;
  upload?: StagedUpload;
}

export type Handler = (request: Request, context: RouteContext) => Response | Promise<Response>;

export interface Route {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** The whole path, `/api/…`, with `:name` parameters. */
  path: string;
  /** The multipart field holding a file to stage. */
  upload?: string;
  handler: Handler;
}

/** Collects routes under a common prefix. It registers nothing anywhere:
 * `routes` is plain data for the host to mount. */
export function createRouter(prefix: string) {
  const routes: Route[] = [];
  const add = (method: Route["method"]) => (path: string, handler: Handler, options?: Pick<Route, "upload">) => {
    routes.push({ method, path: path === "/" ? prefix : `${prefix}${path}`, handler, ...options });
  };
  return { routes, get: add("GET"), post: add("POST"), put: add("PUT"), delete: add("DELETE") };
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/** A status with no body. */
export function empty(status: number): Response {
  return new Response(null, { status });
}

/** The parsed body of a JSON request; undefined if it is not one. Schemas
 * reject undefined, which is how a missing body becomes `invalid_body`. */
export async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return undefined;
  const text = await request.text();
  return text ? JSON.parse(text) : undefined;
}

/** A query parameter given exactly once. */
export function queryParam(request: Request, name: string): string | undefined {
  const values = new URL(request.url).searchParams.getAll(name);
  return values.length === 1 ? values[0] : undefined;
}

const fileLocations = new WeakMap<Response, string>();

/**
 * A stored file as a response. The body is read through `Files` only if
 * somebody reads it: a host that can serve the location itself (Express, with
 * ranges and conditional requests) asks `fileLocationOf` and does that instead.
 * The caller has already checked the file exists.
 */
export function fileResponse(location: string, contentType: string, headers: Record<string, string> = {}): Response {
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        controller.enqueue(await getHost().files.read(location));
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  const response = new Response(body, { headers: { "content-type": contentType, ...headers } });
  fileLocations.set(response, location);
  return response;
}

export function fileLocationOf(response: Response): string | undefined {
  return fileLocations.get(response);
}

export interface EventSink {
  /** Aborted when the reader hangs up, not when the stream is closed here. */
  readonly signal: AbortSignal;
  write(frame: string): void;
  close(): void;
  /** Runs once, after `close()` or a hang-up; at once if that already happened. */
  onEnd(cleanup: () => void): void;
}

/** A server-sent event stream. Writing after the end does nothing. */
export function eventStream(run: (sink: EventSink) => void | Promise<void>): Response {
  const hangUp = new AbortController();
  const encoder = new TextEncoder();
  const cleanups: (() => void)[] = [];
  let ended = false;

  function end(): void {
    if (ended) return;
    ended = true;
    for (const cleanup of cleanups) cleanup();
  }

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const sink: EventSink = {
        signal: hangUp.signal,
        write(frame) {
          if (!ended) controller.enqueue(encoder.encode(frame));
        },
        close() {
          if (ended) return;
          end();
          controller.close();
        },
        onEnd(cleanup) {
          if (ended) cleanup();
          else cleanups.push(cleanup);
        },
      };
      // Not returned: a pending `start` would hold the stream back.
      void Promise.resolve(run(sink)).catch((err: unknown) => {
        if (ended) return;
        end();
        controller.error(err);
      });
    },
    cancel() {
      hangUp.abort();
      end();
    },
  });

  return new Response(body, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" },
  });
}

export const LLM_ERROR_STATUS: Record<LLMErrorCode, number> = {
  auth: 401,
  rate_limit: 429,
  context_too_large: 413,
  extract_parse_failed: 502,
  network: 502,
  refused: 502,
  unknown: 502,
};

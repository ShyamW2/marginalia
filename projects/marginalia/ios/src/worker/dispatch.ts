/**
 * What the iOS host owes each handler (core/api/http.ts's header; NOTES.md
 * "M52", "For M53"): match `method` + `path` in table order and pass decoded
 * params; stage an `upload` route's file where `Files` can read it; turn a
 * thrown error into 500 `{ error }` and an unmatched `/api` path into 404
 * `{ error: "not_found" }`; and cancel the body when the page stops reading.
 *
 * Pure of Worker globals apart from `Files`, so it is tested in Node.
 */
import type { Route, RouteContext } from "@marginalia/core/api/http.js";
import type { Db } from "@marginalia/core/platform/db.js";
import type { Files } from "@marginalia/core/platform/host.js";
import type { UploadPart } from "../shared/protocol.js";

interface Compiled {
  route: Route;
  pattern: RegExp;
  names: string[];
}

function compile(route: Route): Compiled {
  const names: string[] = [];
  const source = route.path
    .split("/")
    .map((segment) => {
      if (!segment.startsWith(":")) return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      names.push(segment.slice(1));
      return "([^/]+)";
    })
    .join("/");
  // Express's defaults: case-insensitive, and a trailing slash is optional.
  return { route, pattern: new RegExp(`^${source}/?$`, "i"), names };
}

export interface Match {
  route: Route;
  params: Record<string, string>;
}

export function createMatcher(routes: Route[]): (method: string, pathname: string) => Match | null {
  const compiled = routes.map(compile);
  return (method, pathname) => {
    for (const { route, pattern, names } of compiled) {
      if (route.method !== method.toUpperCase()) continue;
      const found = pattern.exec(pathname);
      if (!found) continue;
      const params: Record<string, string> = {};
      names.forEach((name, i) => {
        params[name] = decodeURIComponent(found[i + 1]);
      });
      return { route, params };
    }
    return null;
  };
}

export function errorJson(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export interface DispatchOptions {
  match: ReturnType<typeof createMatcher>;
  db: () => Db;
  files: Files;
  /** Where to stage an upload (`opfs:/uploads`). */
  uploads: string;
  /** Copies an uploaded part into `location`. */
  stage: (part: UploadPart, location: string) => Promise<void>;
  /** Routes the host answers itself before the table (`/api/health`). */
  local?: (request: Request) => Response | null;
}

/** 200MB, multer's limit on the desktop (expressAdapter.ts). */
const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

export async function dispatch(request: Request, upload: UploadPart | undefined, options: DispatchOptions): Promise<Response> {
  const url = new URL(request.url);
  try {
    const local = options.local?.(request);
    if (local) return local;
    const found = options.match(request.method, url.pathname);
    if (!found) return errorJson(404, "not_found");

    const context: RouteContext = { db: options.db(), params: found.params };
    if (found.route.upload && upload && upload.field === found.route.upload) {
      if (upload.file.size > MAX_UPLOAD_BYTES) return errorJson(413, "file_too_large");
      const location = options.files.join(options.uploads, crypto.randomUUID());
      await options.stage(upload, location);
      context.upload = { filename: upload.filename, location };
    }
    return await found.route.handler(request, context);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(err);
    return errorJson(500, err instanceof Error ? err.message : "internal_error");
  }
}

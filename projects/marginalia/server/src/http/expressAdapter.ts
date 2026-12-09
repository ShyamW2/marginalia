/**
 * Mounts the framework-free `/api` handlers (core/api/http.ts) on Express.
 * Express still does the matching, JSON limits and file serving it always did,
 * so the HTTP API is unchanged; this file only translates at the edges.
 */
import express, {
  type Express,
  type Request as ExpressRequest,
  type Response as ExpressResponse,
  type RequestHandler,
} from "express";
import multer from "multer";
import { fileLocationOf, type Route } from "@marginalia/core/api/http.js";
import type { Db } from "@marginalia/core/platform/db.js";

export interface AdapterOptions {
  db: () => Db;
  /** Where a multipart upload is staged. */
  uploadDir: string;
}

export function mountRoutes(app: Express, routes: Route[], { db, uploadDir }: AdapterOptions): void {
  // M46 (DESKTOP.md §4.3): `diskStorage` streams an upload straight to disk,
  // so a 200MB import never lands as one in-memory `Buffer` inside the same
  // process that holds the ONNX model. The handler removes the file.
  const upload = multer({
    storage: multer.diskStorage({ destination: uploadDir }),
    limits: { fileSize: 200 * 1024 * 1024 },
  });

  // A router of their own, not the app: it is what answers OPTIONS before the
  // app's own /api 404 gets the chance.
  const router = express.Router();
  for (const route of routes) {
    const handle: RequestHandler = async (req, res) => {
      const response = await route.handler(toRequest(req), {
        db: db(),
        params: req.params as Record<string, string>,
        upload: req.file && { filename: req.file.originalname, location: req.file.path },
      });
      await send(res, response);
    };
    const method = route.method.toLowerCase() as "get" | "post" | "put" | "delete";
    if (route.upload) router[method](route.path, upload.single(route.upload), handle);
    else router[method](route.path, handle);
  }
  app.use(router);
}

/** The web request a handler sees. The body is `express.json()`'s result put
 * back into JSON: its limits and parse errors have already applied, and it is
 * the only kind of body any route reads (uploads arrive staged). */
function toRequest(req: ExpressRequest): Request {
  const headers = new Headers();
  for (let i = 0; i < req.rawHeaders.length; i += 2) headers.append(req.rawHeaders[i], req.rawHeaders[i + 1]);
  const bodyless = req.method === "GET" || req.method === "HEAD" || req.body === undefined;
  return new Request(`http://localhost${req.originalUrl}`, {
    method: req.method,
    headers,
    body: bodyless ? undefined : JSON.stringify(req.body),
  });
}

async function send(res: ExpressResponse, response: Response): Promise<void> {
  res.status(response.status);
  if (response.headers.get("content-type") === "text/event-stream") return sendEvents(res, response);

  response.headers.forEach((value, name) => res.set(name, value));
  const location = fileLocationOf(response);
  // `send` underneath: Range/206, ETag, Last-Modified and conditional requests.
  if (location) res.sendFile(location);
  else if (response.body === null) res.end();
  else res.send(Buffer.from(await response.arrayBuffer()));
}

async function sendEvents(res: ExpressResponse, response: Response): Promise<void> {
  // setHeader, not res.set: Express would append a charset.
  response.headers.forEach((value, name) => res.setHeader(name, value));
  res.flushHeaders();
  res.on("error", () => {
    // client-side socket errors after disconnect are expected — nothing to do
  });

  const reader = response.body!.getReader();
  // The response's "close", not the request's (NOTES.md M5): the request's
  // fires as soon as its body has been read. Cancelling the reader is how a
  // handler learns its client has gone.
  let hungUp = false;
  const hangUp = () => {
    if (res.writableEnded) return;
    hungUp = true;
    void reader.cancel();
  };
  if (res.destroyed) hangUp();
  else res.on("close", hangUp);

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
    if (!hungUp) res.end();
  } catch (err) {
    // The status has gone out, so there is no error response left to send.
    console.error(err);
    res.destroy();
  }
}

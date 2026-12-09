import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createRouter, eventStream, fileResponse, json, readJson } from "@marginalia/core/api/http.js";
import { apiRoutes } from "@marginalia/core/api/routes.js";
import { createDb } from "../db.js";
import { mountRoutes } from "./expressAdapter.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "express-adapter-"));
const stored = path.join(dir, "stored.txt");
fs.writeFileSync(stored, "0123456789");

const hungUp: string[] = [];
const test = createRouter("/api/test");
test.post("/echo/:name", async (request, { params }) => json({ name: params.name, body: await readJson(request) }, 201));
test.post("/upload", async (_request, { upload }) =>
  json(upload && { filename: upload.filename, content: fs.readFileSync(upload.location, "utf8") }), { upload: "file" });
test.get("/file", () => fileResponse(stored, "text/plain"));
test.get("/boom", () => {
  throw new Error("boom");
});
test.get("/events", () =>
  eventStream((sink) => {
    sink.write("data: one\n\n");
    sink.write("data: two\n\n");
    sink.close();
    sink.write("data: late\n\n");
  }),
);
test.get("/forever", () =>
  eventStream((sink) => {
    sink.signal.addEventListener("abort", () => hungUp.push("aborted"));
    sink.onEnd(() => hungUp.push("ended"));
    sink.write("data: one\n\n");
  }),
);

let server: Server;
let base: string;

beforeAll(async () => {
  const db = createDb(":memory:");
  const app = express();
  app.use(express.json());
  mountRoutes(app, [...test.routes, ...apiRoutes], { db: () => db, uploadDir: dir });
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: err.message });
  });
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

describe("mountRoutes", () => {
  it("passes params and a JSON body through, and the status back", async () => {
    const res = await fetch(`${base}/api/test/echo/a%20b`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ n: 1 }),
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ name: "a b", body: { n: 1 } });
  });

  it("serves the portable routes against the database it is given", async () => {
    const res = await fetch(`${base}/api/resources`);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(await res.json()).toEqual([]);
  });

  it("stages a multipart upload before calling the handler", async () => {
    const form = new FormData();
    form.append("file", new Blob(["hello"]), "a.txt");
    const res = await fetch(`${base}/api/test/upload`, { method: "POST", body: form });
    expect(await res.json()).toEqual({ filename: "a.txt", content: "hello" });
  });

  it("serves a file response with ranges", async () => {
    const res = await fetch(`${base}/api/test/file`, { headers: { range: "bytes=2-4" } });
    expect(res.status).toBe(206);
    expect(await res.text()).toBe("234");
  });

  it("hands a thrown error to Express", async () => {
    const res = await fetch(`${base}/api/test/boom`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "boom" });
  });

  it("streams events and stops at close", async () => {
    const res = await fetch(`${base}/api/test/events`);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(await res.text()).toBe("data: one\n\ndata: two\n\n");
  });

  it("tells the handler when its client hangs up", async () => {
    const abort = new AbortController();
    const res = await fetch(`${base}/api/test/forever`, { signal: abort.signal });
    const { value } = await res.body!.getReader().read();
    expect(new TextDecoder().decode(value)).toBe("data: one\n\n");
    expect(hungUp).toEqual([]);

    abort.abort();
    await expect.poll(() => hungUp).toEqual(["aborted", "ended"]);
  });
});

describe("a handler without Express", () => {
  // The point of the seam (IPAD.md §3.3): the iOS host calls these directly.
  it("answers a plain Request, and a file response reads through Files", async () => {
    const response = fileResponse(stored, "text/plain");
    expect(await response.text()).toBe("0123456789");

    const settings = apiRoutes.find((r) => r.method === "GET" && r.path === "/api/settings")!;
    const answered = await settings.handler(new Request("http://x/api/settings"), { db: createDb(":memory:"), params: {} });
    expect(answered.status).toBe(200);
  });
});

import { describe, expect, it, vi } from "vitest";
import { createRouter, json } from "@marginalia/core/api/http.js";
import type { Files } from "@marginalia/core/platform/host.js";
import { createMatcher, dispatch } from "./dispatch.js";

const router = createRouter("/api/things");
router.get("/events", () => json({ which: "events" }));
router.get("/:id", (_req, { params }) => json({ which: "one", id: params.id }));
router.post("/", (_req, { upload }) => json({ upload }), { upload: "file" });
router.get("/:id/boom", () => {
  throw new Error("kaboom");
});

const files = { join: (base: string, ...s: string[]) => [base, ...s].join("/") } as unknown as Files;
const options = (stage = vi.fn(async () => {})) => ({
  match: createMatcher(router.routes),
  db: () => ({}) as never,
  files,
  uploads: "opfs:/uploads",
  stage,
});
const body = async (r: Response) => ({ status: r.status, json: await r.json() });

describe("the iOS host's dispatch (core/api/http.ts's contract)", () => {
  it("matches in table order, so a literal segment declared first wins over :id", async () => {
    expect(await body(await dispatch(new Request("http://x/api/things/events"), undefined, options()))).toEqual({
      status: 200,
      json: { which: "events" },
    });
  });

  it("passes decoded params, and tolerates a trailing slash", async () => {
    const r = await dispatch(new Request("http://x/api/things/a%20b/"), undefined, options());
    expect(await body(r)).toEqual({ status: 200, json: { which: "one", id: "a b" } });
  });

  it("answers an unmatched /api path with 404 not_found, and a wrong method too", async () => {
    expect(await body(await dispatch(new Request("http://x/api/nope"), undefined, options()))).toEqual({
      status: 404,
      json: { error: "not_found" },
    });
    expect((await dispatch(new Request("http://x/api/things/1", { method: "DELETE" }), undefined, options())).status).toBe(404);
  });

  it("turns a thrown error into 500 { error: message }", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await body(await dispatch(new Request("http://x/api/things/1/boom"), undefined, options()))).toEqual({
      status: 500,
      json: { error: "kaboom" },
    });
  });

  it("stages an upload route's file before the handler runs, under the uploads root", async () => {
    const stage = vi.fn(async () => {});
    const file = new Blob(["epub bytes"]);
    const r = await dispatch(
      new Request("http://x/api/things", { method: "POST" }),
      { field: "file", file, filename: "Book.epub" },
      options(stage),
    );
    const { json: out } = await body(r);
    expect(out.upload.filename).toBe("Book.epub");
    expect(out.upload.location).toMatch(/^opfs:\/uploads\/[0-9a-f-]{36}$/);
    expect(stage).toHaveBeenCalledWith(expect.objectContaining({ file }), out.upload.location);
  });

  it("refuses an upload over 200MB with 413, as multer does on the desktop", async () => {
    const big = { size: 200 * 1024 * 1024 + 1 } as Blob;
    const r = await dispatch(new Request("http://x/api/things", { method: "POST" }), { field: "file", file: big, filename: "x" }, options());
    expect(await body(r)).toEqual({ status: 413, json: { error: "file_too_large" } });
  });
});

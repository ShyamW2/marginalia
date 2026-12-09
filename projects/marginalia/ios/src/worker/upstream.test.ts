import { describe, expect, it } from "vitest";
import type { FromWorker } from "../shared/protocol.js";
import { createUpstreamFetch } from "./upstream.js";

const RESPONSES = "https://api.openai.com/v1/responses";

function setup() {
  const sent: FromWorker[] = [];
  const upstream = createUpstreamFetch((message) => sent.push(message));
  return { sent, upstream };
}

describe("createUpstreamFetch", () => {
  it("posts the request and streams the relayed response back", async () => {
    const { sent, upstream } = setup();
    const pending = upstream.fetch(RESPONSES, {
      method: "POST",
      headers: { Authorization: "Bearer t" },
      body: '{"a":1}',
    });
    expect(sent).toEqual([
      {
        type: "upstream",
        id: 1,
        request: { url: RESPONSES, method: "POST", headers: [["authorization", "Bearer t"]], body: '{"a":1}' },
      },
    ]);
    upstream.settle({ type: "upstreamHead", id: 1, status: 200, headers: [["content-type", "text/event-stream"]] });
    upstream.settle({ type: "upstreamChunk", id: 1, text: "data: é\n" });
    upstream.settle({ type: "upstreamChunk", id: 1, text: "\n" });
    upstream.settle({ type: "upstreamEnd", id: 1 });
    const response = await pending;
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(await response.text()).toBe("data: é\n\n");
  });

  it("rejects like fetch when no response arrived", async () => {
    const { upstream } = setup();
    const pending = upstream.fetch(RESPONSES, { method: "POST", body: "{}" });
    upstream.settle({ type: "upstreamEnd", id: 1, error: "The Internet connection appears to be offline." });
    await expect(pending).rejects.toThrow(TypeError);
  });

  it("errors the body when the stream fails after the head", async () => {
    const { upstream } = setup();
    const pending = upstream.fetch(RESPONSES, { method: "POST", body: "{}" });
    upstream.settle({ type: "upstreamHead", id: 1, status: 200, headers: [] });
    upstream.settle({ type: "upstreamChunk", id: 1, text: "data: x\n" });
    upstream.settle({ type: "upstreamEnd", id: 1, error: "reset" });
    const response = await pending;
    await expect(response.text()).rejects.toThrow("reset");
  });

  it("refuses URLs outside the list without posting", async () => {
    const { sent, upstream } = setup();
    await expect(upstream.fetch("https://example.com/")).rejects.toThrow(TypeError);
    expect(sent).toEqual([]);
  });

  it("cancels natively on abort, and on cancelling the body", async () => {
    const { sent, upstream } = setup();
    const controller = new AbortController();
    const aborted = upstream.fetch(RESPONSES, { method: "POST", body: "{}", signal: controller.signal });
    controller.abort();
    await expect(aborted).rejects.toThrow();
    expect(sent.at(-1)).toEqual({ type: "upstreamCancel", id: 1 });

    const pending = upstream.fetch(RESPONSES, { method: "POST", body: "{}" });
    upstream.settle({ type: "upstreamHead", id: 2, status: 200, headers: [] });
    await (await pending).body!.cancel();
    expect(sent.at(-1)).toEqual({ type: "upstreamCancel", id: 2 });
    // Late events for a cancelled id are ignored.
    upstream.settle({ type: "upstreamChunk", id: 2, text: "late\n" });
  });
});

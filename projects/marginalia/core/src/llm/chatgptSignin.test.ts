import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import {
  ChatGPTSigninProvider,
  mapChatGPTError,
  parseJsonReply,
  parseResponsesSSE,
  type ParsedResponsesStream,
} from "./chatgptSignin.js";
import { LLMError } from "./provider.js";

async function* chunks(...parts: string[]): AsyncGenerator<string> {
  for (const part of parts) yield part;
}

function sse(...events: object[]): string {
  return events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
}

async function collect(gen: AsyncIterable<{ text: string }>): Promise<string> {
  let text = "";
  for await (const chunk of gen) text += chunk.text;
  return text;
}

describe("parseResponsesSSE", () => {
  it("yields deltas and records usage and the served model on completion", async () => {
    const body = sse(
      { type: "response.created", response: {} },
      { type: "response.output_text.delta", delta: "Hel" },
      { type: "response.output_text.delta", delta: "lo" },
      {
        type: "response.completed",
        response: { model: "gpt-6.1-sol", usage: { input_tokens: 100, output_tokens: 5, input_tokens_details: { cached_tokens: 40 } } },
      },
    );
    const sink: ParsedResponsesStream = { usage: null, model: null };
    // Split mid-line, as a network delivers it.
    const text = await collect(parseResponsesSSE(chunks(body.slice(0, 50), body.slice(50)), sink));
    expect(text).toBe("Hello");
    expect(sink.model).toBe("gpt-6.1-sol");
    expect(sink.usage?.input_tokens).toBe(100);
  });

  it("maps response.failed to the app's error kinds", async () => {
    const body = sse({
      type: "response.failed",
      response: { error: { code: "subscription_sharing_usage_limit_exceeded", message: "limit" } },
    });
    const run = collect(parseResponsesSSE(chunks(body), { usage: null, model: null }));
    await expect(run).rejects.toMatchObject({ code: "rate_limit" });
  });

  it("treats a stream that ends without response.completed as a failure", async () => {
    const body = sse({ type: "response.output_text.delta", delta: "partial" });
    const run = collect(parseResponsesSSE(chunks(body), { usage: null, model: null }));
    await expect(run).rejects.toMatchObject({ code: "network" });
  });
});

describe("mapChatGPTError", () => {
  it("asks for a fresh sign-in on an invalid user", () => {
    const err = mapChatGPTError(401, { code: "subscription_sharing_invalid_user" }, "x");
    expect(err).toBeInstanceOf(LLMError);
    expect(err.code).toBe("auth");
    expect(err.message).toMatch(/Sign in with ChatGPT/);
  });

  it("does not loop a reader through sign-in when the plan is ineligible", () => {
    expect(mapChatGPTError(403, { code: "subscription_sharing_user_not_eligible" }, "x").code).toBe("refused");
  });
});

describe("parseJsonReply", () => {
  it("finds the object inside a code fence", () => {
    expect(parseJsonReply('Here:\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });
});

describe("ChatGPTSigninProvider", () => {
  afterEach(() => vi.unstubAllGlobals());

  function okStream(text: string): Response {
    return new Response(
      sse(
        { type: "response.output_text.delta", delta: text },
        { type: "response.completed", response: { usage: { input_tokens: 10, output_tokens: 2 } } },
      ),
      { status: 200, headers: { "Content-Type": "text/event-stream" } },
    );
  }

  it("makes its requests through the host's fetch when given one, never the global", async () => {
    const globalFetch = vi.fn(async () => okStream("wrong"));
    vi.stubGlobal("fetch", globalFetch);
    const hostFetch = vi.fn(async () => okStream("native"));
    const provider = new ChatGPTSigninProvider({
      model: "m",
      getAccessToken: async () => "tok",
      fetch: hostFetch as unknown as typeof fetch,
    });
    const text = await collect(provider.stream({ instructions: "x", bookContext: [], messages: [{ role: "user", content: "q" }] }));
    expect(text).toBe("native");
    expect(hostFetch).toHaveBeenCalledTimes(1);
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it("sends the flow's required fields and none it rejects", async () => {
    const fetchMock = vi.fn(async () => okStream("hi"));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new ChatGPTSigninProvider({ model: "m", getAccessToken: async () => "tok" });
    const text = await collect(
      provider.stream({
        instructions: "be brief",
        bookContext: [{ text: "BOOK", cache: true }],
        messages: [{ role: "user", content: "q" }],
      }),
    );
    expect(text).toBe("hi");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model: "m", store: false, stream: true, instructions: "be brief\n\nBOOK" });
    expect(body.input).toEqual([{ role: "user", content: "q" }]);
    expect(body).not.toHaveProperty("max_output_tokens");
    expect(body.input.some((i: { role: string }) => i.role === "system")).toBe(false);
    expect(provider.reportedUsage()).toEqual({ inputTokens: 10, outputTokens: 2 });
  });

  it("refreshes the token once when the first is refused", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 401 }))
      .mockResolvedValueOnce(okStream("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const getAccessToken = vi.fn(async ({ refresh }: { refresh: boolean }) => (refresh ? "new" : "old"));
    const provider = new ChatGPTSigninProvider({ model: "m", getAccessToken });
    await collect(provider.stream({ instructions: "", bookContext: [], messages: [{ role: "user", content: "q" }] }));
    expect(getAccessToken.mock.calls.map((c) => c[0].refresh)).toEqual([false, true]);
    const second = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect((second[1].headers as Record<string, string>).Authorization).toBe("Bearer new");
  });

  it("extracts schema-checked JSON from a streamed reply", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => okStream('```json\n{"name":"Joad"}\n```')));
    const provider = new ChatGPTSigninProvider({ model: "m", getAccessToken: async () => "tok" });
    const result = await provider.extract({ instructions: "x", input: "y", schema: z.object({ name: z.string() }) });
    expect(result).toEqual({ name: "Joad" });
  });

  it("maps an admission error body before the stream opens", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "region" }), { status: 403 })));
    const provider = new ChatGPTSigninProvider({ model: "m", getAccessToken: async () => "tok" });
    const run = collect(provider.stream({ instructions: "", bookContext: [], messages: [{ role: "user", content: "q" }] }));
    await expect(run).rejects.toMatchObject({ code: "refused", message: "region" });
  });
});

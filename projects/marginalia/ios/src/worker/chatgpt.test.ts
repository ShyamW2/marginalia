import { describe, expect, it, vi } from "vitest";
import { createChatGPTHost, parseModels } from "./chatgpt.js";
import type { PageCall } from "../shared/protocol.js";

function host(answer: (call: PageCall) => Promise<unknown>, now = () => 1_000_000) {
  const callPage = vi.fn(answer) as unknown as Parameters<typeof createChatGPTHost>[0] & ReturnType<typeof vi.fn>;
  return { chatgpt: createChatGPTHost(callPage, undefined, now), callPage };
}

describe("createChatGPTHost", () => {
  it("serves a cached token until it nears expiry, and shares one refresh", async () => {
    let clock = 1_000_000;
    let n = 0;
    const { chatgpt, callPage } = host(async () => ({ accessToken: `t${++n}`, expiresAt: clock + 60 * 60 * 1000 }), () => clock);
    const [a, b] = await Promise.all([
      chatgpt.getAccessToken({ refresh: false }),
      chatgpt.getAccessToken({ refresh: false }),
    ]);
    expect([a, b]).toEqual(["t1", "t1"]);
    expect(callPage).toHaveBeenCalledTimes(1);

    expect(await chatgpt.getAccessToken({ refresh: false })).toBe("t1");
    clock += 59 * 60 * 1000; // inside the two-minute margin
    expect(await chatgpt.getAccessToken({ refresh: false })).toBe("t2");
    expect(await chatgpt.getAccessToken({ refresh: true })).toBe("t3");
  });

  it("turns a signed-out answer into an auth error that says what to do", async () => {
    const { chatgpt } = host(async () => {
      throw Object.assign(new Error("Not signed in"), { code: "signed_out" });
    });
    await expect(chatgpt.getAccessToken({ refresh: false })).rejects.toMatchObject({
      code: "auth",
      message: expect.stringMatching(/Sign in with ChatGPT/),
    });
  });

  it("reports a cancelled sign-in as no error", async () => {
    const { chatgpt } = host(async () => {
      throw Object.assign(new Error("Sign-in cancelled."), { code: "cancelled" });
    });
    const res = await chatgpt.response(new Request("capacitor://localhost/api/chatgpt/session", { method: "POST" }));
    expect(await res!.json()).toEqual({ signedIn: false, email: null, error: null });
  });

  it("answers only its own routes", async () => {
    const { chatgpt } = host(async () => ({ signedIn: true, email: "a@b" }));
    expect(await chatgpt.response(new Request("capacitor://localhost/api/books"))).toBeNull();
    const res = await chatgpt.response(new Request("capacitor://localhost/api/chatgpt/session"));
    expect(await res!.json()).toEqual({ signedIn: true, email: "a@b", error: null });
  });
});

describe("parseModels", () => {
  it("offers only listed models from the flow's shape", () => {
    expect(
      parseModels({
        models: [
          { slug: "gpt-6.1-sol", display_name: "GPT-6.1 Sol", visibility: "list" },
          { slug: "hidden", visibility: "hide" },
        ],
      }),
    ).toEqual([{ slug: "gpt-6.1-sol", displayName: "GPT-6.1 Sol" }]);
  });

  it("falls back to the public API's shape", () => {
    expect(parseModels({ data: [{ id: "m" }] })).toEqual([{ slug: "m", displayName: "m" }]);
  });
});

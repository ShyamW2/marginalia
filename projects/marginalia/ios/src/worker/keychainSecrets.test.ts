import { describe, expect, it } from "vitest";
import { createKeychainSecrets } from "./keychainSecrets.js";

const db = {} as never;

describe("Keychain-backed Secrets: loaded at boot, written through", () => {
  it("reads synchronously from what the page loaded, and writes through on set and forget", () => {
    const writes: [string, string | null][] = [];
    const secrets = createKeychainSecrets({ "p1:openaiApiKey": "sk-1" }, (k, v) => writes.push([k, v]));
    expect(secrets.get(db, "p1", "openaiApiKey")).toBe("sk-1");
    expect(secrets.get(db, "p1", "anthropicApiKey")).toBe("");
    secrets.set(db, "p2", "openaiApiKey", "sk-2");
    expect(secrets.get(db, "p2", "openaiApiKey")).toBe("sk-2");
    secrets.set(db, "p2", "openaiApiKey", "");
    expect(secrets.get(db, "p2", "openaiApiKey")).toBe("");
    secrets.forget(db, "p1");
    expect(secrets.get(db, "p1", "openaiApiKey")).toBe("");
    expect(writes).toEqual([
      ["p2:openaiApiKey", "sk-2"],
      ["p2:openaiApiKey", null],
      ["p1:openaiApiKey", null],
    ]);
  });
});

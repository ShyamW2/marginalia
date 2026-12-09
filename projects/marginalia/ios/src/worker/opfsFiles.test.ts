import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: unknown[] = [];
vi.mock("./pageCalls.js", () => ({
  callPage: vi.fn(async (call: { op: string }) => {
    calls.push(call);
    if (call.op === "vault.read") return btoa("# Note\n");
    if (call.op === "vault.exists") return true;
    if (call.op === "vault.list") return ["Concepts"];
    return undefined;
  }),
}));

const { opfsFiles, VAULT_ROOT } = await import("./opfsFiles.js");

beforeEach(() => void (calls.length = 0));

describe("opfsFiles locations", () => {
  it("names the app's roots under opfs: and the dictionary under asset:", () => {
    expect(opfsFiles.locate("library", "abc.epub")).toBe("opfs:/library/abc.epub");
    expect(opfsFiles.locate("dictionary")).toBe("asset:/dictionary");
    expect(opfsFiles.join("opfs:/library", "a", "..", "b.pdf")).toBe("opfs:/library/b.pdf");
  });

  it("keeps resolveWithin inside its base, for vault paths too", () => {
    expect(opfsFiles.resolveWithin(VAULT_ROOT, "Books/A.md")).toBe("vault:/Books/A.md");
    expect(opfsFiles.resolveWithin(VAULT_ROOT, "../escape.md")).toBeNull();
    expect(opfsFiles.resolveWithin(VAULT_ROOT, "a/../../escape.md")).toBeNull();
    expect(opfsFiles.resolveWithin(VAULT_ROOT, "a/../b.md")).toBe("vault:/b.md");
    expect(opfsFiles.resolveWithin("opfs:/library", "../digests/x")).toBeNull();
  });
});

describe("the vault, through the page (VaultPlugin)", () => {
  it("writes text as base64 to the path relative to the picked folder", async () => {
    await opfsFiles.write(opfsFiles.join(VAULT_ROOT, "Books", "Alice.md"), "héllo");
    expect(calls).toEqual([{ op: "vault.write", path: "Books/Alice.md", data: btoa(String.fromCharCode(...new TextEncoder().encode("héllo"))) }]);
  });

  it("reads, checks, lists and removes by relative path", async () => {
    expect(new TextDecoder().decode(await opfsFiles.read("vault:/Concepts/Time.md"))).toBe("# Note\n");
    expect(await opfsFiles.exists(VAULT_ROOT)).toBe(true);
    expect(await opfsFiles.list("vault:/")).toEqual(["Concepts"]);
    await opfsFiles.remove("vault:/Concepts/Time.md");
    expect(calls).toEqual([
      { op: "vault.read", path: "Concepts/Time.md" },
      { op: "vault.exists", path: "" },
      { op: "vault.list", path: "" },
      { op: "vault.remove", path: "Concepts/Time.md" },
    ]);
  });
});

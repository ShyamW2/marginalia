import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Files } from "@marginalia/core/platform/host.js";
import { createJsHash } from "./jsHash.js";

// Resource ids are these digests: the iPad must name a book exactly as the Mac does.
const node = (...parts: (string | Uint8Array)[]) => {
  const h = createHash("sha256");
  for (const p of parts) h.update(p);
  return h.digest("hex");
};

describe("the iOS Hash seam agrees with node:crypto byte for byte", () => {
  const bytes = Uint8Array.from({ length: 9_000_001 }, (_, i) => (i * 31 + 7) & 0xff);
  const files = {
    async openReader() {
      return {
        size: bytes.length,
        async read(target: Uint8Array, position: number) {
          target.set(bytes.subarray(position, position + target.length));
        },
        async close() {},
      };
    },
  } as unknown as Files;
  const hash = createJsHash(() => files);

  it("over strings (UTF-8) and bytes, in parts", () => {
    expect(hash.sha256Hex("pdf:", bytes.subarray(0, 1000), "é∂")).toBe(node("pdf:", bytes.subarray(0, 1000), "é∂"));
    expect(hash.sha256Hex()).toBe(node());
  });

  it("over a stored file read in chunks, with a suffix", async () => {
    expect(await hash.sha256FileHex("opfs:/x", "|extractor-v3")).toBe(node(bytes, "|extractor-v3"));
  });
});

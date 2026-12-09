/**
 * core's `Hash` seam on iOS: SHA-256 in JavaScript, because the seam is
 * synchronous and WebCrypto is not (decisions.md 2026-12-08, M51). Resource ids
 * are these digests, so they must equal `node:crypto`'s byte for byte; the
 * test holds them against it.
 */
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import type { Files, Hash } from "@marginalia/core/platform/host.js";

const CHUNK = 4 * 1024 * 1024;

export function createJsHash(files: () => Files): Hash {
  return {
    sha256Hex(...parts) {
      const hash = sha256.create();
      for (const part of parts) hash.update(part);
      return bytesToHex(hash.digest());
    },
    async sha256FileHex(location, suffix) {
      const hash = sha256.create();
      const reader = await files().openReader(location);
      try {
        for (let position = 0; position < reader.size; position += CHUNK) {
          const chunk = new Uint8Array(Math.min(CHUNK, reader.size - position));
          await reader.read(chunk, position);
          hash.update(chunk);
        }
      } finally {
        await reader.close();
      }
      hash.update(suffix);
      return bytesToHex(hash.digest());
    },
  };
}

import crypto from "node:crypto";
import type { Hash } from "@marginalia/core/platform/host.js";

export const nodeHash: Hash = {
  sha256Hex(...parts) {
    const hash = crypto.createHash("sha256");
    for (const part of parts) hash.update(part);
    return hash.digest("hex");
  },
};

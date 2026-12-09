import crypto from "node:crypto";
import fs from "node:fs";
import type { Hash } from "@marginalia/core/platform/host.js";

export const nodeHash: Hash = {
  sha256Hex(...parts) {
    const hash = crypto.createHash("sha256");
    for (const part of parts) hash.update(part);
    return hash.digest("hex");
  },
  sha256FileHex(location, suffix) {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash("sha256");
      fs.createReadStream(location)
        .on("data", (chunk) => hash.update(chunk))
        .on("error", reject)
        .on("end", () => resolve(hash.update(suffix).digest("hex")));
    });
  },
};

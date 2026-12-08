import { getHost } from "./host.js";

/** SHA-256 of the parts in order, as hex, through the host (platform/host.ts). */
export function sha256Hex(...parts: (string | Uint8Array)[]): string {
  return getHost().hash.sha256Hex(...parts);
}

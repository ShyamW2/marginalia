/**
 * core's `Secrets` seam on iOS (IPAD.md §3.2): the Keychain. The Keychain is
 * reached through a Capacitor plugin, which only the page can call, and the
 * seam's reads are synchronous. So the page reads every key at boot and hands
 * them over, reads come from that copy, and writes go to the copy at once and
 * to the Keychain through the page ("loaded at boot and written through").
 *
 * Keys never touch SQLite on this host, so a synced or copied database never
 * carries one.
 */
import type { SecretField, Secrets } from "@marginalia/core/platform/host.js";

export function secretKey(profileId: string, field: SecretField): string {
  return `${profileId}:${field}`;
}

export function createKeychainSecrets(
  initial: Record<string, string>,
  writeThrough: (key: string, value: string | null) => void,
): Secrets {
  const values = new Map(Object.entries(initial));
  return {
    get(_db, profileId, field) {
      return values.get(secretKey(profileId, field)) ?? "";
    },
    set(_db, profileId, field, value) {
      const key = secretKey(profileId, field);
      if (value) values.set(key, value);
      else values.delete(key);
      writeThrough(key, value || null);
    },
    forget(_db, profileId) {
      for (const key of [...values.keys()]) {
        if (!key.startsWith(`${profileId}:`)) continue;
        values.delete(key);
        writeThrough(key, null);
      }
    },
  };
}

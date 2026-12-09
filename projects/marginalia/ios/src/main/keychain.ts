/**
 * The page's side of the Keychain plugin (native/App/App/KeychainPlugin.swift).
 * Outside the app (a desktop browser driving this build for tests) there is no
 * Keychain, and keys live in this tab's memory only: nothing is persisted in
 * the clear.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

interface KeychainPlugin {
  getAll(): Promise<{ values: Record<string, string> }>;
  set(options: { key: string; value: string }): Promise<void>;
  remove(options: { key: string }): Promise<void>;
}

const native = registerPlugin<KeychainPlugin>("MarginaliaKeychain");
const memory = new Map<string, string>();

export const keychain = {
  async getAll(): Promise<Record<string, string>> {
    if (!Capacitor.isNativePlatform()) return Object.fromEntries(memory);
    return (await native.getAll()).values;
  },
  async write(key: string, value: string | null): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      if (value === null) memory.delete(key);
      else memory.set(key, value);
      return;
    }
    if (value === null) await native.remove({ key });
    else await native.set({ key, value });
  },
};

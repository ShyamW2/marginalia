/**
 * The page's side of the vault (native/App/App/VaultPlugin.swift): answers the
 * Worker's `vault.*` calls (shared/protocol.ts, PageCall). Paths are relative to
 * the folder the reader picked; the plugin refuses any that escape it.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { PageCall } from "../shared/protocol.js";

interface VaultPlugin {
  pick(): Promise<{ name: string | null }>;
  current(): Promise<{ name: string | null }>;
  read(o: { path: string }): Promise<{ data: string }>;
  write(o: { path: string; data: string }): Promise<void>;
  exists(o: { path: string }): Promise<{ exists: boolean }>;
  list(o: { path: string }): Promise<{ names: string[] }>;
  remove(o: { path: string }): Promise<void>;
}

const plugin = registerPlugin<VaultPlugin>("MarginaliaVault");

/** Whether this host can publish to a picked folder at all. */
export function hasVaultPlugin(): boolean {
  return Capacitor.isNativePlatform();
}

export async function answerVaultCall(call: PageCall): Promise<unknown> {
  switch (call.op) {
    case "vault.pick":
      return (await plugin.pick()).name;
    case "vault.current":
      return (await plugin.current()).name;
    case "vault.read":
      return (await plugin.read({ path: call.path })).data;
    case "vault.write":
      await plugin.write({ path: call.path, data: call.data });
      return undefined;
    case "vault.exists":
      return (await plugin.exists({ path: call.path })).exists;
    case "vault.list":
      return (await plugin.list({ path: call.path })).names;
    case "vault.remove":
      await plugin.remove({ path: call.path });
      return undefined;
  }
}

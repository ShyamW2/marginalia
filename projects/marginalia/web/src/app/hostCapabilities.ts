/**
 * What the host running the app can do (`GET /api/capabilities`, core's
 * api/capabilities.ts). IPAD.md §3.4: **the UI asks capabilities, never the
 * platform** — a feature a host lacks is hidden, never shown and then failed.
 * On the desktop everything is on; on the iPad there is no audio, no CLI
 * provider, no Claude, and no vault until its folder picker lands.
 *
 * Fetched once per page. Until it answers, `useHostCapabilities()` returns
 * null and gated features stay hidden: both hosts answer in milliseconds, and a
 * control appearing late is better than one appearing and then vanishing.
 */
import { useSyncExternalStore } from "react";
import type { LLMProviderId } from "@marginalia/shared";

export interface HostCapabilities {
  audio: boolean;
  cliProviders: boolean;
  vault: boolean;
  /** Choose the vault folder with the host's picker instead of typing a path. */
  vaultPicker: boolean;
  providers: LLMProviderId[];
}

/** What an older server that predates the route is assumed to be: the desktop. */
export const DESKTOP_CAPABILITIES: HostCapabilities = {
  audio: true,
  cliProviders: true,
  vault: true,
  vaultPicker: false,
  providers: ["anthropic", "openai-compatible", "claude-agent", "codex-cli"],
};

let current: HostCapabilities | null = null;
let inFlight: Promise<HostCapabilities> | null = null;
const listeners = new Set<() => void>();

export function fetchHostCapabilities(): Promise<HostCapabilities> {
  if (!inFlight) {
    inFlight = fetch("/api/capabilities")
      .then((res) => (res.ok ? (res.json() as Promise<HostCapabilities>) : DESKTOP_CAPABILITIES))
      .catch(() => DESKTOP_CAPABILITIES)
      .then((caps) => {
        current = caps;
        for (const listener of listeners) listener();
        return caps;
      });
  }
  return inFlight;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void fetchHostCapabilities();
  return () => listeners.delete(listener);
}

export function useHostCapabilities(): HostCapabilities | null {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

/** Testing seam, same convention as `resetSoftwareRenderingCache`. */
export function setHostCapabilitiesForTest(caps: HostCapabilities | null): void {
  current = caps;
  inFlight = caps ? Promise.resolve(caps) : null;
  for (const listener of listeners) listener();
}

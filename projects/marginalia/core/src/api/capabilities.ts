/**
 * What this host can do, for the UI to hide what it cannot (IPAD.md §3.4):
 * "the UI asks capabilities, never isIOS". `providers` lists the LLM providers
 * this host registers, so the settings never offer one that cannot run here
 * (no Claude on iOS, §4).
 */
import type { LLMProviderId } from "@marginalia/shared";
import { createRouter, json } from "./http.js";
import { getHost } from "../platform/host.js";

export interface HostCapabilities {
  audio: boolean;
  cliProviders: boolean;
  vault: boolean;
  vaultPicker: boolean;
  editMenu: boolean;
  fullscreen: boolean;
  providers: LLMProviderId[];
}

export function hostCapabilities(): HostCapabilities {
  const host = getHost();
  const registered = Object.keys(host.providers) as LLMProviderId[];
  return { ...host.platform.capabilities(), providers: ["openai-compatible", ...registered] };
}

export const capabilitiesRouter = createRouter("/api/capabilities");

capabilitiesRouter.get("/", () => json(hostCapabilities()));

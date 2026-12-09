/**
 * The two routes the iOS host answers itself, before the library is open.
 * `/api/health` lives in server/index.ts on the desktop (it reports Electron's
 * GPU fallback); `/api/capabilities` is core's route, answered early here so the
 * UI can hide what this host lacks before the database is ready.
 */
import type { PlatformCapabilities } from "@marginalia/core/platform/host.js";
import { json } from "@marginalia/core/api/http.js";

function is(request: Request, path: string): boolean {
  return request.method === "GET" && new URL(request.url).pathname === path;
}

export function healthResponse(request: Request): Response | null {
  return is(request, "/api/health") ? json({ ok: true, softwareRendering: false }) : null;
}

export function capabilitiesResponse(request: Request, capabilities: () => PlatformCapabilities): Response | null {
  return is(request, "/api/capabilities") ? json(capabilities()) : null;
}

/**
 * M31 §0h: the iPad-only page-snapshot bug (curl/slide/opening rendering at
 * ~2x, cropped, with black bands — TASKS.md M31 §0f–0h) is a geometry
 * mismatch somewhere between `pageSnapshot.rasterize` and
 * `cardSnapshot.composeCardSnapshot`, confirmed absent on the Mac. Rather
 * than guess which stage diverges, both stages log their numbers here (DEV
 * only) and stash their intermediate PNG so a Mac console and an iPad
 * console (reached from the Mac via Safari's Develop menu, over the same
 * Tailscale tunnel the app itself uses) can be compared side by side.
 *
 * `window.__marginaliaSnapshotDebug.rasterizeDataUrl` /
 * `.composedDataUrl` — paste either into a new tab's address bar to view the
 * intermediate bitmap; a black or oversized result on one device and not the
 * other is the "which stage" answer the task is after.
 *
 * **Opt-in since M57.** That bug was fixed in M50.5 B5b, and the composed
 * record costs a full PNG encode per capture in every dev build, which is
 * what the iPad runs: it showed up in M57's Timelines inside the turn's own
 * grab. To record again, arm it from the console first:
 * `window.__marginaliaSnapshotDebug = {}`.
 */
export interface SnapshotDebugDump {
  rasterizeDataUrl?: string;
  composedDataUrl?: string;
}

declare global {
  interface Window {
    __marginaliaSnapshotDebug?: SnapshotDebugDump;
  }
}

/** True once someone has armed the dump from the console. */
export function snapshotDebugArmed(): boolean {
  return window.__marginaliaSnapshotDebug !== undefined;
}

export function recordSnapshotDebug(patch: SnapshotDebugDump): void {
  if (!snapshotDebugArmed()) return;
  window.__marginaliaSnapshotDebug = { ...window.__marginaliaSnapshotDebug, ...patch };
}

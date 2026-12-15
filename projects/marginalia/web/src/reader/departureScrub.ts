/**
 * M59 "swiping down scrubs the close": the arithmetic of the scrubbed
 * departure, kept pure so it can be tested without a finger.
 *
 * Before M59 the downward swipe was a discrete trigger (`isDepartureSwipe`
 * fired once a third of the page had been travelled) that then played a fixed
 * animation. Now the close is **one timeline**. While the finger is down it is
 * driven by the finger: the reading pane follows it down and shrinks
 * (`departurePose`). After release it is driven by the clock: either the
 * put-down carries on from the pane's current rect (`BookClosing.tsx` starts
 * its landing at whatever rect it is handed), or the pane springs back and the
 * book is open again. Moving the finger back up before release takes the pane
 * back up with it.
 *
 * ⚠️ **The release rule is M57's** (`decideTurnRelease` in `readerGeometry.ts`
 * on the `m57-page-turn` branch): commit past a position, **or** on a flick at
 * `FLICK_VELOCITY_PX_PER_MS` or faster with at least `FLICK_MIN_PROGRESS` done,
 * and a finger held still before lifting is not a flick. M57 was still being
 * tuned on the device when M59 was built, on a branch of its own, so the rule
 * is restated here on the vertical axis with M57's tuned numbers (2026-12-14).
 * When M57 merges, `decideDepartureRelease` should become a call to
 * `decideTurnRelease` and the sample helpers below should go (NOTES "M59").
 */

/** How far the finger travels, as a fraction of the page's height, to take the
 * pane from open (0) to fully zoomed out (1). Two thirds, so that the commit
 * position below sits where the old discrete trigger did: a third of the page. */
export const DEPARTURE_TRAVEL_FRACTION = 2 / 3;
/** Released past this progress, the close commits whatever the speed. */
export const DEPARTURE_COMMIT_AT = 0.5;
/** A downward drag is declared a departure after this much travel, steep
 * enough (below). Larger than a turn's declare (10px), so a turn that wanders
 * downward first is not taken for one. */
export const DEPARTURE_DECLARE_PX = 24;
/** Steepness to declare: within this many degrees of straight down. Looser
 * than the old trigger's 20°, because 24px is too short to measure an angle
 * finely. A drag declared a departure stays one until release. */
export const DEPARTURE_DECLARE_MAX_ANGLE_DEG = 30;
/** At full progress the pane is this fraction of its size. */
export const DEPARTURE_MIN_SCALE = 0.55;
/** At full progress the pane's centre has moved down by this fraction of the
 * finger's travel, so the pane trails the finger rather than sliding off. */
export const DEPARTURE_FOLLOW = 0.55;
/** The spring back to open, at normal speed. A flick upward shortens it. */
export const DEPARTURE_REOPEN_MS = 280;

// M57's release numbers, on the vertical axis (see the module comment).
export const DEPARTURE_VELOCITY_WINDOW_MS = 80;
export const DEPARTURE_FLICK_PX_PER_MS = 0.65;
export const DEPARTURE_FLICK_MIN_PROGRESS = 0.044;
export const DEPARTURE_HOLD_MS = 45;
export const DEPARTURE_HOLD_SLOP_PX = 3;
export const DEPARTURE_MIN_SETTLE_SCALE = 0.4;

/** Is this undeclared drag a departure? Down, far enough, steep enough. */
export function declaredDeparture(dx: number, dy: number): boolean {
  if (dy < DEPARTURE_DECLARE_PX) return false;
  const angleFromVerticalDeg = (Math.atan2(Math.abs(dx), dy) * 180) / Math.PI;
  return angleFromVerticalDeg <= DEPARTURE_DECLARE_MAX_ANGLE_DEG;
}

/** The timeline's position under the finger: 0 open, 1 fully zoomed out. A
 * finger back above where it started is open. */
export function departureProgress(dy: number, pageHeight: number): number {
  const travel = pageHeight * DEPARTURE_TRAVEL_FRACTION;
  if (!(travel > 0)) return 0;
  return Math.min(1, Math.max(0, dy / travel));
}

export interface DeparturePose {
  /** Uniform scale about the pane's centre. */
  scale: number;
  /** px, downward. */
  translateY: number;
  /** How far the reader's chrome has faded, 0 → 1. */
  chromeFade: number;
}

/** Where the pane sits at `progress`. Eased so the first part of the drag
 * reads as lifting the page off the desk, not shrinking it. */
export function departurePose(progress: number, pageHeight: number): DeparturePose {
  const p = Math.min(1, Math.max(0, progress));
  const eased = 1 - (1 - p) * (1 - p);
  return {
    scale: 1 - (1 - DEPARTURE_MIN_SCALE) * eased,
    translateY: p * pageHeight * DEPARTURE_TRAVEL_FRACTION * DEPARTURE_FOLLOW,
    chromeFade: Math.min(1, p * 2),
  };
}

export interface VerticalSample {
  y: number;
  /** ms, any monotonic clock. */
  t: number;
}

/** Keeps the samples inside the velocity window, plus one before it. Mutates
 * and returns `samples`. */
export function pushVerticalSample(samples: VerticalSample[], sample: VerticalSample): VerticalSample[] {
  samples.push(sample);
  const cutoff = sample.t - DEPARTURE_VELOCITY_WINDOW_MS;
  let firstInside = samples.findIndex((s) => s.t >= cutoff);
  if (firstInside === -1) firstInside = samples.length - 1;
  const keepFrom = Math.max(0, firstInside - 1);
  if (keepFrom > 0) samples.splice(0, keepFrom);
  return samples;
}

/** Downward velocity at release, px/ms; positive is down. Zero for a finger
 * held still before it lifted, and for one whose last move is older than the
 * window. Same two-point slope, to the release time, as M57's. */
export function releaseVelocityY(samples: readonly VerticalSample[], releaseT: number): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1]!;
  // Held: at rest within the slop for long enough before lifting.
  let restFrom = samples[0]!.t;
  for (let i = samples.length - 1; i >= 0; i--) {
    if (Math.abs(samples[i]!.y - last.y) > DEPARTURE_HOLD_SLOP_PX) {
      restFrom = samples[i + 1]!.t;
      break;
    }
  }
  if (releaseT - restFrom >= DEPARTURE_HOLD_MS) return 0;
  const cutoff = releaseT - DEPARTURE_VELOCITY_WINDOW_MS;
  if (last.t < cutoff) return 0;
  let start = samples.findIndex((s) => s.t >= cutoff);
  if (start === -1 || start === samples.length - 1) start = Math.max(0, samples.length - 2);
  const first = samples[start]!;
  const dt = Math.max(releaseT, last.t) - first.t;
  return dt > 0 ? (last.y - first.y) / dt : 0;
}

export interface DepartureRelease {
  /** Close (true) or reopen (false). */
  commit: boolean;
  /** Multiplies the reopen's duration: a fast flick back up lands quickly. 1
   * for a commit, whose remaining time is the put-down's own. */
  settleScale: number;
}

/** M57's rule on the vertical axis: past `DEPARTURE_COMMIT_AT`, or a downward
 * flick with a little progress made. Like M57's, a flick against the direction
 * does not overrule the position. It only makes a reopen land faster. */
export function decideDepartureRelease({
  progress,
  velocityY,
}: {
  progress: number;
  velocityY: number;
}): DepartureRelease {
  const flickedDown = velocityY >= DEPARTURE_FLICK_PX_PER_MS && progress >= DEPARTURE_FLICK_MIN_PROGRESS;
  const flickedUp = -velocityY >= DEPARTURE_FLICK_PX_PER_MS;
  const commit = progress > DEPARTURE_COMMIT_AT || flickedDown;
  if (commit) return { commit, settleScale: 1 };
  const settleScale = flickedUp
    ? Math.max(DEPARTURE_MIN_SETTLE_SCALE, Math.min(1, DEPARTURE_FLICK_PX_PER_MS / -velocityY))
    : 1;
  return { commit, settleScale };
}

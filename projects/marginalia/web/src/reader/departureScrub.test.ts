import { describe, expect, it } from "vitest";
import {
  DEPARTURE_COMMIT_AT,
  DEPARTURE_FLICK_PX_PER_MS,
  DEPARTURE_MIN_SCALE,
  DEPARTURE_TRAVEL_FRACTION,
  decideDepartureRelease,
  declaredDeparture,
  departurePose,
  departureProgress,
  pushVerticalSample,
  releaseVelocityY,
  type VerticalSample,
} from "./departureScrub.js";
import { DEPARTURE_FRACTION_OF_PAGE } from "./readerGeometry.js";

const PAGE = 900;

describe("declaredDeparture", () => {
  it("needs downward travel past the declare distance", () => {
    expect(declaredDeparture(0, 23)).toBe(false);
    expect(declaredDeparture(0, 24)).toBe(true);
    expect(declaredDeparture(0, -60)).toBe(false);
  });

  it("needs to be steep: a diagonal stays a candidate for something else", () => {
    expect(declaredDeparture(10, 40)).toBe(true);
    expect(declaredDeparture(40, 40)).toBe(false);
  });
});

describe("departureProgress", () => {
  it("is 0 at rest and above the start, and 1 at the full travel", () => {
    expect(departureProgress(0, PAGE)).toBe(0);
    expect(departureProgress(-50, PAGE)).toBe(0);
    expect(departureProgress(PAGE * DEPARTURE_TRAVEL_FRACTION, PAGE)).toBe(1);
    expect(departureProgress(PAGE * 2, PAGE)).toBe(1);
  });

  it("puts the commit position where the old discrete trigger fired", () => {
    expect(departureProgress(PAGE * DEPARTURE_FRACTION_OF_PAGE, PAGE)).toBeCloseTo(DEPARTURE_COMMIT_AT);
  });

  it("is zero for a page with no height", () => {
    expect(departureProgress(100, 0)).toBe(0);
  });
});

describe("departurePose", () => {
  it("is the open pane at 0 and the zoomed-out pane at 1", () => {
    expect(departurePose(0, PAGE)).toEqual({ scale: 1, translateY: 0, chromeFade: 0 });
    const end = departurePose(1, PAGE);
    expect(end.scale).toBeCloseTo(DEPARTURE_MIN_SCALE);
    expect(end.chromeFade).toBe(1);
  });

  it("is monotonic, so moving the finger back up retraces the same path", () => {
    let prev = departurePose(0, PAGE);
    for (let p = 0.05; p <= 1; p += 0.05) {
      const next = departurePose(p, PAGE);
      expect(next.scale).toBeLessThanOrEqual(prev.scale);
      expect(next.translateY).toBeGreaterThanOrEqual(prev.translateY);
      prev = next;
    }
  });
});

function samples(...pts: [number, number][]): VerticalSample[] {
  const out: VerticalSample[] = [];
  for (const [y, t] of pts) pushVerticalSample(out, { y, t });
  return out;
}

describe("releaseVelocityY", () => {
  it("measures a downward throw", () => {
    const s = samples([0, 0], [16, 16], [32, 32], [48, 48], [64, 64]);
    expect(releaseVelocityY(s, 64)).toBeCloseTo(1);
  });

  it("reads a finger held still before lifting as zero", () => {
    const s = samples([0, 0], [40, 16], [80, 32], [81, 48]);
    expect(releaseVelocityY(s, 100)).toBe(0);
  });

  it("reads a last move older than the window as zero", () => {
    const s = samples([0, 0], [80, 20]);
    expect(releaseVelocityY(s, 200)).toBe(0);
  });

  it("keeps only the window, plus one sample before it", () => {
    const s = samples([0, 0], [10, 10], [20, 100], [30, 110], [40, 120]);
    expect(s[0]!.t).toBe(10);
  });
});

describe("decideDepartureRelease (M57's rule, vertical)", () => {
  it("commits past the position threshold, slow or not", () => {
    expect(decideDepartureRelease({ progress: DEPARTURE_COMMIT_AT + 0.01, velocityY: 0 }).commit).toBe(true);
    expect(decideDepartureRelease({ progress: DEPARTURE_COMMIT_AT - 0.01, velocityY: 0 }).commit).toBe(false);
  });

  it("commits a downward flick with a little progress", () => {
    expect(decideDepartureRelease({ progress: 0.1, velocityY: DEPARTURE_FLICK_PX_PER_MS }).commit).toBe(true);
    expect(decideDepartureRelease({ progress: 0.01, velocityY: 2 }).commit).toBe(false);
  });

  it("reopens on an upward flick, faster than a slow reopen", () => {
    const flick = decideDepartureRelease({ progress: 0.3, velocityY: -2 * DEPARTURE_FLICK_PX_PER_MS });
    expect(flick.commit).toBe(false);
    expect(flick.settleScale).toBeCloseTo(0.5);
    expect(decideDepartureRelease({ progress: 0.3, velocityY: 0 }).settleScale).toBe(1);
  });

  it("like M57, does not let a backward flick overrule the position", () => {
    expect(decideDepartureRelease({ progress: 0.8, velocityY: -3 }).commit).toBe(true);
  });
});

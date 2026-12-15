import { describe, expect, it } from "vitest";
import {
  decideTurnRelease,
  FLICK_MIN_PROGRESS,
  FLICK_MIN_SETTLE_SCALE,
  FLICK_VELOCITY_PX_PER_MS,
  pushPointerSample,
  releaseHeld,
  releaseVelocityX,
  RELEASE_HOLD_MS,
  RELEASE_HOLD_SLOP_PX,
  RELEASE_VELOCITY_WINDOW_MS,
  type PointerSample,
} from "./readerGeometry.js";

/** A drag sampled at 60 Hz from `fromX` to `toX` over `ms`, starting at t = 0. */
function drag(fromX: number, toX: number, ms: number): PointerSample[] {
  const samples: PointerSample[] = [];
  const steps = Math.max(1, Math.round(ms / 16));
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    pushPointerSample(samples, { x: fromX + (toX - fromX) * f, y: 0, t: f * ms });
  }
  return samples;
}

describe("pushPointerSample", () => {
  it("keeps only the window, plus the one sample before it", () => {
    const samples = drag(0, 500, 1000);
    const last = samples[samples.length - 1]!;
    expect(samples[0]!.t).toBeLessThan(last.t - RELEASE_VELOCITY_WINDOW_MS);
    expect(samples[1]!.t).toBeGreaterThanOrEqual(last.t - RELEASE_VELOCITY_WINDOW_MS);
  });
});

describe("releaseVelocityX", () => {
  it("reads a steady drag's speed, signed", () => {
    expect(releaseVelocityX(drag(400, 100, 300), 300)).toBeCloseTo(-1, 1);
    expect(releaseVelocityX(drag(100, 400, 300), 300)).toBeCloseTo(1, 1);
  });

  it("is zero for a pointer that stopped before it lifted", () => {
    const samples = drag(400, 100, 300);
    expect(releaseVelocityX(samples, 300 + RELEASE_VELOCITY_WINDOW_MS + 1)).toBe(0);
  });

  it("counts a short pause before the release as slowing down", () => {
    const samples = drag(400, 100, 300);
    expect(Math.abs(releaseVelocityX(samples, 340))).toBeLessThan(
      Math.abs(releaseVelocityX(samples, 300)),
    );
  });

  it("is zero with fewer than two samples", () => {
    expect(releaseVelocityX([], 0)).toBe(0);
    expect(releaseVelocityX([{ x: 1, y: 0, t: 0 }], 0)).toBe(0);
  });
});

describe("releaseHeld", () => {
  // Operator, 2026-12-14: a flick that stops and holds before lifting keeps the
  // page where it is, as a slow drag's release would.
  it("is a hold when the finger rested at the end of a flick before lifting", () => {
    const samples = drag(400, 300, 80);
    expect(releaseHeld(samples, 80 + RELEASE_HOLD_MS)).toBe(true);
    expect(releaseVelocityX(samples, 80 + RELEASE_HOLD_MS)).toBe(0);
  });

  it("counts a resting finger's jitter as rest", () => {
    const samples = drag(400, 300, 80);
    pushPointerSample(samples, { x: 300 + RELEASE_HOLD_SLOP_PX - 1, y: 1, t: 100 });
    pushPointerSample(samples, { x: 300, y: 0, t: 120 });
    expect(releaseHeld(samples, 80 + RELEASE_HOLD_MS)).toBe(true);
  });

  it("is not a hold when the finger lifts while still moving, or after a brief pause", () => {
    const samples = drag(400, 300, 80);
    expect(releaseHeld(samples, 80)).toBe(false);
    expect(releaseHeld(samples, 80 + RELEASE_HOLD_MS / 2)).toBe(false);
    expect(Math.abs(releaseVelocityX(samples, 80))).toBeGreaterThan(FLICK_VELOCITY_PX_PER_MS);
  });
});

describe("decideTurnRelease", () => {
  // TASKS.md M57's acceptance: a 2 cm flick turns the page, a slow 2 cm drag
  // does not. 2 cm is ~76 CSS px on an iPad; the drag range is ~0.9 of a leaf.
  const twoCm = 76;
  const dragRange = 450;

  it("turns the page on a fast 2 cm flick, in either direction", () => {
    for (const direction of ["next", "prev"] as const) {
      const sign = direction === "next" ? -1 : 1;
      const samples = drag(400, 400 + sign * twoCm, 80);
      const decision = decideTurnRelease({
        direction,
        progress: twoCm / dragRange,
        commitAt: 0.35,
        velocityX: releaseVelocityX(samples, 80),
      });
      expect(decision.commit).toBe(true);
    }
  });

  it("does not turn the page on a slow 2 cm drag", () => {
    const samples = drag(400, 400 - twoCm, 600);
    const decision = decideTurnRelease({
      direction: "next",
      progress: twoCm / dragRange,
      commitAt: 0.35,
      velocityX: releaseVelocityX(samples, 600),
    });
    expect(decision).toEqual({ commit: false, settleScale: 1 });
  });

  it("still commits on position alone, at the normal settle", () => {
    expect(decideTurnRelease({ direction: "next", progress: 0.5, commitAt: 0.35, velocityX: 0 })).toEqual({
      commit: true,
      settleScale: 1,
    });
  });

  it("ignores a fast release in the wrong direction", () => {
    const decision = decideTurnRelease({
      direction: "next",
      progress: 0.2,
      commitAt: 0.35,
      velocityX: 2 * FLICK_VELOCITY_PX_PER_MS,
    });
    expect(decision.commit).toBe(false);
  });

  it("needs a little progress before a flick counts", () => {
    const fast = -3 * FLICK_VELOCITY_PX_PER_MS;
    expect(
      decideTurnRelease({ direction: "next", progress: FLICK_MIN_PROGRESS / 2, commitAt: 0.35, velocityX: fast })
        .commit,
    ).toBe(false);
    expect(
      decideTurnRelease({ direction: "next", progress: FLICK_MIN_PROGRESS, commitAt: 0.35, velocityX: fast }).commit,
    ).toBe(true);
  });

  it("shortens a flick's settle the faster it was, but never below the floor", () => {
    const at = (v: number) =>
      decideTurnRelease({ direction: "prev", progress: 0.1, commitAt: 0.271, velocityX: v }).settleScale;
    expect(at(FLICK_VELOCITY_PX_PER_MS)).toBeCloseTo(1);
    expect(at(2 * FLICK_VELOCITY_PX_PER_MS)).toBeCloseTo(0.5);
    expect(at(100)).toBe(FLICK_MIN_SETTLE_SCALE);
  });
});

import { describe, expect, it } from "vitest";
import {
  FORMER_AMBIENT,
  HEMISPHERE_GROUND,
  HEMISPHERE_SKY,
  PLANE_IRRADIANCE,
  floorShadowOffset,
  keyLightIncidence,
  keyLightOffset,
  neutralKeyLight,
  verticalFillDeficit,
} from "./sceneLightMath.js";

const WINDOWS = [
  [1440, 900],
  [1920, 1080],
  [1280, 800],
  [900, 900],
  [2560, 1440],
] as const;

describe("the π calibration", () => {
  for (const [width, height] of WINDOWS) {
    it(`sums to π in every channel on the desk plane at ${width}x${height}`, () => {
      const cos = keyLightIncidence(width, height);
      const key = neutralKeyLight(HEMISPHERE_SKY, cos);
      for (let channel = 0; channel < 3; channel += 1) {
        const irradiance = HEMISPHERE_SKY[channel] + key.intensity * key.color[channel] * cos;
        expect(irradiance).toBeCloseTo(PLANE_IRRADIANCE, 9);
      }
    });
  }

  it("keeps the key light's colour within a whisker of white", () => {
    const key = neutralKeyLight(HEMISPHERE_SKY, keyLightIncidence(1440, 900));
    expect(Math.max(...key.color)).toBe(1);
    expect(Math.min(...key.color)).toBeGreaterThan(0.95);
  });

  it("was calibrated for one window shape before M49, and now holds for all of them", () => {
    // The pre-M49 lights: a flat 1.7 ambient and a fixed 1.55 key.
    const old = WINDOWS.map(([w, h]) => FORMER_AMBIENT + 1.55 * keyLightIncidence(w, h));
    expect(Math.max(...old) - Math.min(...old)).toBeGreaterThan(0.05);
  });
});

describe("the hemisphere fill", () => {
  it("is warm from above and cool from below", () => {
    expect(HEMISPHERE_SKY[0]).toBeGreaterThan(HEMISPHERE_SKY[2]);
    expect(HEMISPHERE_GROUND[2]).toBeGreaterThan(HEMISPHERE_GROUND[0]);
  });

  it("leaves a vertical face darker than the flat ambient did, which is the shape", () => {
    expect(verticalFillDeficit()).toBeGreaterThan(0.3);
  });

  it("leaves shadowed desk darker than before, but not black", () => {
    const sky = Math.max(...HEMISPHERE_SKY);
    expect(sky).toBeLessThan(FORMER_AMBIENT);
    expect(sky / PLANE_IRRADIANCE).toBeGreaterThan(0.4);
  });
});

describe("keyLightOffset", () => {
  it("stays over the reader's left shoulder (up, left, and back)", () => {
    const [x, y, z] = keyLightOffset(1440, 900);
    expect(x).toBeLessThan(0);
    expect(y).toBeGreaterThan(0);
    expect(z).toBeLessThan(0);
  });
});

describe("floorShadowOffset", () => {
  it("throws the desk's shadow down and to the right, further for a deeper floor", () => {
    const near = floorShadowOffset(1440, 900, 100);
    const far = floorShadowOffset(1440, 900, 200);
    expect(near.x).toBeGreaterThan(0);
    expect(near.z).toBeGreaterThan(0);
    expect(far.x).toBeCloseTo(near.x * 2, 9);
  });
});

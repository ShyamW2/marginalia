import { describe, expect, it } from "vitest";
import { OrthographicCamera, Vector3 } from "three";
import { fitShadowBounds } from "./shadowFrustum.js";
import { keyLightOffset } from "./sceneLightMath.js";

/** Builds the light's shadow camera the way three's `DirectionalLightShadow`
 * does — `lookAt` from the light to its target — and fits it. */
function fittedCamera(width: number, height: number, rect: { left: number; right: number; top: number; bottom: number }) {
  const target = new Vector3(width / 2, 0, height / 2);
  const [dx, dy, dz] = keyLightOffset(width, height);
  const light = target.clone().add(new Vector3(dx, dy, dz));
  const up = new Vector3(0, 0, -1);
  const bounds = fitShadowBounds(light, target, up, rect);
  const camera = new OrthographicCamera(bounds.left, bounds.right, bounds.top, bounds.bottom, 100, 4000);
  camera.up.copy(up);
  camera.position.copy(light);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const ndc = (x: number, y: number, z: number) => new Vector3(x, y, z).project(camera);
  return { ndc };
}

describe("fitShadowBounds", () => {
  const rect = { left: 24, right: 1416, top: 0, bottom: 900 };
  const { ndc } = fittedCamera(1440, 900, rect);

  it("covers every corner of the receiving rect, and touches its edges", () => {
    const corners = [
      ndc(rect.left, 0, rect.top),
      ndc(rect.right, 0, rect.top),
      ndc(rect.right, 0, rect.bottom),
      ndc(rect.left, 0, rect.bottom),
    ];
    for (const p of corners) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(1 + 1e-9);
    }
    expect(Math.max(...corners.map((p) => p.x))).toBeCloseTo(1, 9);
    expect(Math.min(...corners.map((p) => p.x))).toBeCloseTo(-1, 9);
    expect(Math.max(...corners.map((p) => p.y))).toBeCloseTo(1, 9);
    expect(Math.min(...corners.map((p) => p.y))).toBeCloseTo(-1, 9);
  });

  it("covers a caster standing over a receiver, because it lies on the same ray", () => {
    // A point 60px up the key light's ray from the rect's far corner.
    const [dx, dy, dz] = keyLightOffset(1440, 900);
    const t = 60 / dy;
    const caster = ndc(rect.right + dx * t, 60, rect.bottom + dz * t);
    const receiver = ndc(rect.right, 0, rect.bottom);
    expect(caster.x).toBeCloseTo(receiver.x, 9);
    expect(caster.y).toBeCloseTo(receiver.y, 9);
  });

  it("is tighter than the viewport plus the old 300px margin", () => {
    const [dx, dy, dz] = keyLightOffset(1440, 900);
    const target = new Vector3(720, 0, 450);
    const light = target.clone().add(new Vector3(dx, dy, dz));
    const fitted = fitShadowBounds(light, target, new Vector3(0, 0, -1), rect);
    const area = (fitted.right - fitted.left) * (fitted.top - fitted.bottom);
    expect(area).toBeLessThan((1440 + 600) * (900 + 600) * 0.6);
  });
});

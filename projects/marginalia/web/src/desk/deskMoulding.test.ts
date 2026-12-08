import { describe, expect, it } from "vitest";
import { buildMoulding, mouldingProfile } from "./deskMoulding.js";
import { DESK_RIM_HEIGHT, DESK_RIM_WIDTH, clampToDesk, rotatedHalfExtents, BOOK_FOOTPRINT_WIDTH } from "./deskBounds.js";

const W = 1200;
const H = 800;

function vertices(width = W, height = H) {
  const { positions, normals } = buildMoulding(width, height);
  const out: { x: number; y: number; z: number; nx: number; ny: number; nz: number }[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    out.push({
      x: positions[i],
      y: positions[i + 1],
      z: positions[i + 2],
      nx: normals[i],
      ny: normals[i + 1],
      nz: normals[i + 2],
    });
  }
  return out;
}

describe("mouldingProfile", () => {
  const runs = mouldingProfile();
  const points = runs.flat();

  it("starts at the outer foot and ends at the inner foot, on the board", () => {
    expect(points[0]).toMatchObject({ s: 0, h: 0 });
    const last = points[points.length - 1];
    expect(last.s).toBeCloseTo(DESK_RIM_WIDTH);
    expect(last.h).toBeCloseTo(0);
  });

  it("rises to the rim height and never leaves the rim's box", () => {
    const top = Math.max(...points.map((p) => p.h));
    expect(top).toBeCloseTo(DESK_RIM_HEIGHT);
    for (const p of points) {
      expect(p.s).toBeGreaterThanOrEqual(-1e-9);
      expect(p.s).toBeLessThanOrEqual(DESK_RIM_WIDTH + 1e-9);
      expect(p.h).toBeGreaterThanOrEqual(-1e-9);
    }
  });

  it("has unit normals that never point into the board", () => {
    for (const p of points) {
      expect(Math.hypot(p.ns, p.nh)).toBeCloseTo(1);
      expect(p.nh).toBeGreaterThanOrEqual(-1e-9);
    }
  });

  it("is smooth inside each run: neighbouring normals within 25°", () => {
    for (const run of runs) {
      for (let i = 1; i < run.length; i += 1) {
        const dot = run[i].ns * run[i - 1].ns + run[i].nh * run[i - 1].nh;
        expect(dot).toBeGreaterThan(Math.cos((25 * Math.PI) / 180));
      }
    }
  });

  it("scales with the rim constants", () => {
    const wide = mouldingProfile(44, 24).flat();
    expect(Math.max(...wide.map((p) => p.s))).toBeCloseTo(44);
    expect(Math.max(...wide.map((p) => p.h))).toBeCloseTo(24);
  });
});

describe("buildMoulding", () => {
  const verts = vertices();

  it("stays inside the desk's rect and above the board", () => {
    for (const v of verts) {
      expect(v.x).toBeGreaterThanOrEqual(-1e-6);
      expect(v.x).toBeLessThanOrEqual(W + 1e-6);
      expect(v.z).toBeGreaterThanOrEqual(-1e-6);
      expect(v.z).toBeLessThanOrEqual(H + 1e-6);
      expect(v.y).toBeGreaterThanOrEqual(-1e-6);
      expect(v.y).toBeLessThanOrEqual(DESK_RIM_HEIGHT + 1e-6);
    }
  });

  it("its inner foot is deskBounds' bound — the rect inset by DESK_RIM_WIDTH", () => {
    const feet = verts.filter((v) => v.y < 1e-6 && v.nx * v.nx + v.nz * v.nz > 0.5);
    const inner = feet.filter(
      (v) =>
        Math.abs(v.x - DESK_RIM_WIDTH) < 1e-6 ||
        Math.abs(v.x - (W - DESK_RIM_WIDTH)) < 1e-6 ||
        Math.abs(v.z - DESK_RIM_WIDTH) < 1e-6 ||
        Math.abs(v.z - (H - DESK_RIM_WIDTH)) < 1e-6,
    );
    expect(inner.length).toBeGreaterThan(0);
    // No vertex of the moulding reaches inside the bound.
    for (const v of verts) {
      const inside =
        v.x > DESK_RIM_WIDTH + 1e-6 &&
        v.x < W - DESK_RIM_WIDTH - 1e-6 &&
        v.z > DESK_RIM_WIDTH + 1e-6 &&
        v.z < H - DESK_RIM_WIDTH - 1e-6;
      expect(inside).toBe(false);
    }
    // And a book clamped hard into the top-left corner sits exactly on it.
    const clamped = clampToDesk({ x: -500, y: -500 }, 0, { width: W, height: H });
    expect(clamped).toEqual({ x: DESK_RIM_WIDTH, y: DESK_RIM_WIDTH });
    expect(rotatedHalfExtents(0).halfWidth * 2).toBe(BOOK_FOOTPRINT_WIDTH);
  });

  it("mitres the corners: every corner vertex lies on its corner's diagonal", () => {
    // Float32 buffers: ~1e-4 of rounding at x ≈ 1200.
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
    const corner = verts.filter((v) => v.x <= DESK_RIM_WIDTH + 1e-6 && v.z <= DESK_RIM_WIDTH + 1e-6);
    expect(corner.length).toBeGreaterThan(0);
    for (const v of corner) expect(near(v.x, v.z)).toBe(true);
    const farCorner = verts.filter((v) => v.x >= W - DESK_RIM_WIDTH - 1e-6 && v.z >= H - DESK_RIM_WIDTH - 1e-6);
    for (const v of farCorner) expect(near(W - v.x, H - v.z)).toBe(true);
  });

  it("faces every triangle the way its normals point", () => {
    const { positions, normals, indices } = buildMoulding(W, H);
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]];
      const p = (i: number) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
      const [A, B, C] = [p(a), p(b), p(c)];
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const n = [normals[a * 3], normals[a * 3 + 1], normals[a * 3 + 2]];
      expect(face[0] * n[0] + face[1] * n[1] + face[2] * n[2]).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it("runs the grain along each rail: u follows the rail's own axis", () => {
    const { positions, uvs } = buildMoulding(W, H);
    // The first vertices belong to the top rail, which runs along x.
    const u0 = uvs[0];
    const u1 = uvs[2];
    expect(u1 - u0).toBeCloseTo((positions[3] - positions[0]) / 1024);
  });
});

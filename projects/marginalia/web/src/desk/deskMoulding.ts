/**
 * The desk's raised edge (M49 §D): one moulding profile swept around the
 * desk's rectangle with mitred corners. Pure arithmetic producing buffer data,
 * so it is testable without a GPU; `DeskScene3D.tsx` uploads it.
 *
 * ⚠️ **Only material above `y = 0` can be seen.** The camera hangs over the
 * middle of the desk, so any face below the desk plane that points outward
 * faces away from it, and a thick slab would look exactly like the old flat
 * lip. So the detail is a raised, rounded profile standing on the board, and
 * its outer face stops at the plane.
 *
 * The profile is an ogee rail, read from the outside in: a short vertical
 * outer face, a bullnose rolling over to a flat top, a small shoulder, a cove
 * running down toward the desk, and a 2px fillet straight down at the inner
 * foot — a crisp edge where a book stops. That foot is `DESK_RIM_WIDTH` in
 * from the desk's rect on every side, which is exactly `deskBounds.ts`'s
 * bound.
 */
import { DESK_RIM_HEIGHT, DESK_RIM_WIDTH } from "./deskBounds.js";
import { RAIL_TILE_HEIGHT, RAIL_TILE_WIDTH } from "./woodTexture.js";

/** A point on the profile: `s` is the distance in from the desk's outer edge,
 * `h` the height above the board; `ns`/`nh` its unit normal in the same axes
 * (+s points toward the desk's centre). */
export interface ProfilePoint {
  s: number;
  h: number;
  ns: number;
  nh: number;
}

/** A run of the profile with smooth normals. Runs meet at creases, where the
 * normal jumps, so each run gets its own vertices. */
export type ProfileRun = ProfilePoint[];

/** Authored at 22×12 and scaled to the rim constants, so tuning those by eye
 * keeps the proportions. */
const AUTHORED_WIDTH = 22;
const AUTHORED_HEIGHT = 12;

function arc(
  cs: number,
  ch: number,
  radius: number,
  from: number,
  to: number,
  segments: number,
  concave: boolean,
): ProfilePoint[] {
  const points: ProfilePoint[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const a = from + ((to - from) * i) / segments;
    const ds = Math.cos(a);
    const dh = Math.sin(a);
    // Convex: the surface normal points away from the centre; concave (the
    // cove), toward it.
    const sign = concave ? -1 : 1;
    points.push({ s: cs + radius * ds, h: ch + radius * dh, ns: sign * ds, nh: sign * dh });
  }
  return points;
}

/** The profile, outer foot to inner foot, in px. */
export function mouldingProfile(width = DESK_RIM_WIDTH, height = DESK_RIM_HEIGHT): ProfileRun[] {
  const sx = width / AUTHORED_WIDTH;
  const sy = height / AUTHORED_HEIGHT;
  const scale = (run: ProfilePoint[]): ProfilePoint[] =>
    run.map((p) => {
      // Scaling the axes unequally bends normals the inverse way.
      const ns = p.ns / sx;
      const nh = p.nh / sy;
      const len = Math.hypot(ns, nh) || 1;
      return { s: p.s * sx, h: p.h * sy, ns: ns / len, nh: nh / len };
    });

  const smooth: ProfilePoint[] = [
    // Outer face, straight up from the board…
    { s: 0, h: 0, ns: -1, nh: 0 },
    // …into the bullnose (centre (7, 5), radius 7), over to the top…
    ...arc(7, 5, 7, Math.PI, Math.PI / 2, 10, false),
    // …a short flat…
    { s: 12, h: 12, ns: 0, nh: 1 },
    // …the shoulder (centre (12, 9), radius 3)…
    ...arc(12, 9, 3, Math.PI / 2, 0, 5, false).slice(1),
    // …and the cove (centre (22, 9), radius 7) running down to the fillet.
    ...arc(22, 9, 7, Math.PI, (3 * Math.PI) / 2, 8, true).slice(1),
  ];
  // The fillet: a vertical step down at the inner foot, facing the desk.
  const fillet: ProfilePoint[] = [
    { s: 22, h: 2, ns: 1, nh: 0 },
    { s: 22, h: 0, ns: 1, nh: 0 },
  ];
  return [scale(smooth), scale(fillet)];
}

export interface MouldingBuffers {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

interface Side {
  /** The side's corner points at inset `s`, start then end. */
  ends: (s: number) => [[number, number], [number, number]];
  /** Unit vector pointing in toward the desk, in (x, z). */
  inward: [number, number];
  /** Which world coordinate runs along this side, for the grain's u. */
  alongAxis: 0 | 1;
}

/**
 * The moulding for a desk `width`×`height`, in **desk-local** coordinates:
 * origin at the desk's top-left, +x right, +z down the screen, +y up. Each of
 * the four sides is swept between the inset rectangles of its profile points,
 * so the sides meet on the diagonals — a mitre, with a crease where the
 * normals change direction, as a real mitred frame has.
 */
export function buildMoulding(width: number, height: number, profile = mouldingProfile()): MouldingBuffers {
  const sides: Side[] = [
    // top, bottom, left, right
    { ends: (s) => [[s, s], [width - s, s]], inward: [0, 1], alongAxis: 0 },
    { ends: (s) => [[s, height - s], [width - s, height - s]], inward: [0, -1], alongAxis: 0 },
    { ends: (s) => [[s, s], [s, height - s]], inward: [1, 0], alongAxis: 1 },
    { ends: (s) => [[width - s, s], [width - s, height - s]], inward: [-1, 0], alongAxis: 1 },
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const side of sides) {
    let arcLength = 0;
    for (const run of profile) {
      const base = positions.length / 3;
      for (let i = 0; i < run.length; i += 1) {
        const p = run[i];
        if (i > 0) arcLength += Math.hypot(p.s - run[i - 1].s, p.h - run[i - 1].h);
        const nx = side.inward[0] * p.ns;
        const nz = side.inward[1] * p.ns;
        for (const [x, z] of side.ends(p.s)) {
          positions.push(x, p.h, z);
          normals.push(nx, p.nh, nz);
          uvs.push((side.alongAxis === 0 ? x : z) / RAIL_TILE_WIDTH, arcLength / RAIL_TILE_HEIGHT);
        }
      }
      for (let i = 0; i + 1 < run.length; i += 1) {
        const a = base + i * 2; // start, inset i
        const b = a + 1; // end, inset i
        const c = a + 2; // start, inset i+1
        const d = a + 3; // end, inset i+1
        // Wind each quad so its front face agrees with its normal.
        const winding = frontFacing(positions, normals, a, b, c);
        if (winding) indices.push(a, b, c, b, d, c);
        else indices.push(a, c, b, b, c, d);
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
  };
}

/** Does the triangle (a, b, c), counter-clockwise, face along a's normal? */
function frontFacing(positions: number[], normals: number[], a: number, b: number, c: number): boolean {
  const p = (i: number) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  const [ax, ay, az] = p(a);
  const [bx, by, bz] = p(b);
  const [cx, cy, cz] = p(c);
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  const fx = uy * vz - uz * vy;
  const fy = uz * vx - ux * vz;
  const fz = ux * vy - uy * vx;
  return fx * normals[a * 3] + fy * normals[a * 3 + 1] + fz * normals[a * 3 + 2] >= 0;
}

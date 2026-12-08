/**
 * The figure of a wooden board (M49 §D): pure per-pixel arithmetic, kept apart
 * from `woodTexture.ts`'s canvas painting so it is testable without a DOM.
 *
 * A tile is a stack of boards laid left to right (the grain runs along x, as it
 * always has on this desk). Each board has its own growth-ring figure, tone and
 * end joint, so neighbouring boards never line up and a wide desk shows no
 * obvious period. The figure is plain-sawn: rings are the level sets of a
 * distance from the board's "heart" line, bent by a slow cathedral wave and
 * warped by low-frequency noise, so they arch and wander the way a flat-sawn
 * face does instead of running as parallel stripes.
 *
 * Everything is deterministic from the seed: the desk must not reshuffle its
 * own grain on a re-render or a theme toggle.
 */

/** A seeded LCG — the same generator the floor and the old board used. */
export function makeRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** An integer-lattice hash in [0, 1). */
function hash2(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 0x100000000;
}

/** Smooth value noise in [0, 1). Cheap enough to run per pixel on a 2048-wide
 * tile once per theme. */
export function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

export interface Board {
  /** Top edge and height in the tile, px. */
  top: number;
  height: number;
  /** Where this board's end joint falls across the tile, px. The board starts
   * there and wraps around the tile's width, so the tile still repeats
   * cleanly; `null` for a board with no joint (the rail). */
  joint: number | null;
  /** The heart line the rings are centred on, relative to the board's top.
   * Often outside the board, which gives straighter grain. */
  heart: number;
  /** Ring spacing, px. */
  spacing: number;
  /** The cathedral wave: how far it bends the rings, its wavelength along the
   * board, and its phase. */
  archDepth: number;
  archWave: number;
  archPhase: number;
  /** Lightness shift for the whole board, −1…1 (small). */
  tone: number;
  seed: number;
}

/** Shortest gap allowed between two neighbouring boards' end joints, as a
 * fraction of the tile width — stagger, so joints never stack into a line. */
export const MIN_JOINT_STAGGER = 0.18;

/**
 * Lays `count` boards down a `width`×`height` tile. With `joints`, each board
 * gets one end joint, staggered from the board above.
 */
export function layoutBoards(width: number, height: number, count: number, joints: boolean, seed: number): Board[] {
  const random = makeRandom(seed);
  const boards: Board[] = [];
  const boardHeight = height / count;
  let previousJoint = random() * width;
  for (let i = 0; i < count; i += 1) {
    let joint: number | null = null;
    if (joints) {
      // Step a random distance from the board above, never closer than the
      // stagger (wrapping both ways round the tile).
      const step = MIN_JOINT_STAGGER + random() * (1 - 2 * MIN_JOINT_STAGGER);
      joint = (previousJoint + step * width) % width;
      previousJoint = joint;
    }
    boards.push({
      top: i * boardHeight,
      height: boardHeight,
      joint,
      heart: boardHeight * (-0.4 + random() * 1.8),
      spacing: 7 + random() * 6,
      archDepth: boardHeight * (0.25 + random() * 0.5),
      archWave: width * (0.35 + random() * 0.4),
      archPhase: random() * Math.PI * 2,
      tone: (random() - 0.5) * 0.08,
      seed: Math.floor(random() * 1e9),
    });
  }
  return boards;
}

export interface WoodSample {
  /** How far toward the grain colour this pixel goes, −0.15…1 (a little
   * below 0 is a little lighter than the board). */
  figure: number;
  /** An open pore (a short dark dash along the grain), 0…1. */
  pore: number;
  /** A pale fleck (a ray), 0…1. */
  fleck: number;
  /** Depth of a seam or end joint here: 0 on the board face, 1 at the bottom
   * of the groove. */
  groove: number;
  /** The board's own tone shift. */
  tone: number;
}

/** Width of a seam's groove, px, from edge to edge. */
export const SEAM_WIDTH = 3;

function grooveAt(distance: number): number {
  const half = SEAM_WIDTH / 2;
  return distance >= half ? 0 : 1 - distance / half;
}

/** Along the board, measured from its own joint, so the figure is continuous
 * everywhere except at the joint, where a real board ends too. */
function alongBoard(board: Board, x: number, width: number): number {
  return board.joint === null ? x : (((x - board.joint) % width) + width) % width;
}

/**
 * The slowly varying part of the figure at one point: the rings' offset from
 * the heart (warped, so they wander rather than run as ruled lines), the
 * cathedral arch, the drift in ring spacing, and the fibre streaks. All of it
 * changes over tens of px along the board, which is what lets
 * `paintBoardRow` evaluate it every `ROW_STRIDE` px and interpolate.
 */
function lowField(board: Board, along: number, across: number, out: Float64Array, at: number) {
  const warp =
    (valueNoise(along / 260, across / 90, board.seed) - 0.5) * 18 +
    (valueNoise(along / 70, across / 30, board.seed + 7) - 0.5) * 4;
  out[at] = across - board.heart + warp;
  out[at + 1] = board.archDepth * (0.5 + 0.5 * Math.sin((along / board.archWave) * Math.PI * 2 + board.archPhase));
  // Ring spacing drifts along the board — a tree doesn't grow evenly year to
  // year — so the figure doesn't read as a contour map.
  out[at + 2] = 0.6 * valueNoise(along / 190, across / 70, board.seed + 3);
  // Fine fibre streaks along the grain.
  out[at + 3] = valueNoise(along / 48, across / 1.6, board.seed + 13);
}

/** The rest of the figure, from the low field: rings, pores, flecks, seams. */
function finishSample(
  board: Board,
  along: number,
  across: number,
  width: number,
  dy: number,
  arch: number,
  drift: number,
  fibre: number,
  out: WoodSample,
): WoodSample {
  const ringPosition = Math.sqrt(dy * dy + arch * arch) / board.spacing + drift;
  const t = ringPosition - Math.floor(ringPosition);
  // Earlywood darkens gradually into latewood, then resets sharply at the next
  // ring — the asymmetry is what reads as growth rings rather than stripes.
  const latewood = t * t * t * t;
  // Fibre is signed about the board's own tone, so the board's *average*
  // stays close to its token: §C's lights are solved so the desk centre lands
  // on `--desk-surface`, and a figure that only ever darkened would pull it off.
  out.figure = Math.max(-0.15, Math.min(1, 0.42 * latewood + 0.34 * (fibre - 0.5)));

  const poreNoise = valueNoise(along / 5, across / 0.8, board.seed + 29);
  out.pore = poreNoise > 0.86 ? (poreNoise - 0.86) / 0.14 : 0;
  const fleckNoise = valueNoise(along / 3.2, across / 2.4, board.seed + 41);
  out.fleck = fleckNoise > 0.93 ? (fleckNoise - 0.93) / 0.07 : 0;

  // A jointed board is one of several in a panel, with seams on every side; an
  // unjointed one (the shelf's plank, the moulding) is a single piece of stock.
  out.groove =
    board.joint === null
      ? 0
      : Math.max(grooveAt(across), grooveAt(board.height - across), grooveAt(Math.min(along, width - along)));
  out.tone = board.tone;
  return out;
}

/**
 * The wood at tile pixel (x, y) of `board`, in a tile `width` px wide — the
 * exact reference. `paintBoardRow` is the fast path the texture uses, and is
 * tested against this.
 */
export function sampleWood(board: Board, x: number, y: number, width: number): WoodSample {
  const along = alongBoard(board, x, width);
  const across = y - board.top;
  const low = new Float64Array(4);
  lowField(board, along, across, low, 0);
  return finishSample(board, along, across, width, low[0], low[1], low[2], low[3], {
    figure: 0,
    pore: 0,
    fleck: 0,
    groove: 0,
    tone: 0,
  });
}

/** How far apart, along the board, `paintBoardRow` evaluates the low field. */
export const ROW_STRIDE = 8;

/**
 * Paints one row of `board` — tile row `y` — into RGBA buffers: colour into
 * `color`, and height (R) / roughness (G) into `surface`, from byte `offset`.
 *
 * The fast path behind the texture. A tile is 2M pixels, and a straight
 * per-pixel `sampleWood` took ~510ms in the browser — on the Desk's first
 * frame and on every theme toggle. The low field changes over tens of px, so it
 * is evaluated every `ROW_STRIDE` px along the board and interpolated, and
 * nothing in the loop allocates.
 */
export function paintBoardRow(
  board: Board,
  y: number,
  width: number,
  palette: WoodPalette,
  color: Uint8ClampedArray,
  surface: Uint8ClampedArray,
  offset: number,
) {
  const across = y - board.top;
  const knots = Math.ceil(width / ROW_STRIDE) + 1;
  const low = new Float64Array(knots * 4);
  for (let k = 0; k < knots; k += 1) lowField(board, k * ROW_STRIDE, across, low, k * 4);

  const sample: WoodSample = { figure: 0, pore: 0, fleck: 0, groove: 0, tone: 0 };
  const px: PixelOut = { r: 0, g: 0, b: 0, height: 0, roughness: 0 };
  for (let x = 0; x < width; x += 1) {
    const along = alongBoard(board, x + 0.5, width);
    const position = along / ROW_STRIDE;
    const k = Math.min(knots - 2, Math.floor(position));
    const f = position - k;
    const a = k * 4;
    const b = a + 4;
    finishSample(
      board,
      along,
      across,
      width,
      low[a] + (low[b] - low[a]) * f,
      low[a + 1] + (low[b + 1] - low[a + 1]) * f,
      low[a + 2] + (low[b + 2] - low[a + 2]) * f,
      low[a + 3] + (low[b + 3] - low[a + 3]) * f,
      sample,
    );
    woodPixelInto(sample, palette, px);
    const i = offset + x * 4;
    color[i] = px.r;
    color[i + 1] = px.g;
    color[i + 2] = px.b;
    color[i + 3] = 255;
    surface[i] = Math.round(px.height * 255);
    surface[i + 1] = Math.round(px.roughness * 255);
    surface[i + 2] = 0;
    surface[i + 3] = 255;
  }
}

/** `#rrggbb` → [r, g, b], or `null` for anything else. */
export function parseHex(color: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

export interface WoodPalette {
  surface: [number, number, number];
  grain: [number, number, number];
  seam: [number, number, number];
}

interface PixelOut {
  r: number;
  g: number;
  b: number;
  height: number;
  roughness: number;
}

/**
 * One pixel of the board: its colour, and its surface — `height` for the bump
 * map and `roughness` for the roughness map, both 0…1. Latewood is denser and
 * takes a finish better, so it is a little smoother and stands a little proud;
 * pores and seams are rough and low.
 */
export function woodPixel(
  sample: WoodSample,
  palette: WoodPalette,
): { rgb: [number, number, number]; height: number; roughness: number } {
  const px: PixelOut = { r: 0, g: 0, b: 0, height: 0, roughness: 0 };
  woodPixelInto(sample, palette, px);
  return { rgb: [px.r, px.g, px.b], height: px.height, roughness: px.roughness };
}

function channel(surface: number, grain: number, seam: number, darken: number, sample: WoodSample): number {
  let v = surface + (grain - surface) * darken;
  v = sample.tone >= 0 ? v + (255 - v) * sample.tone : v * (1 + sample.tone);
  v += (seam - v) * sample.groove;
  return Math.round(Math.min(255, Math.max(0, v)));
}

function woodPixelInto(sample: WoodSample, palette: WoodPalette, out: PixelOut) {
  const { surface, grain, seam } = palette;
  // A fleck is a ray: paler than the grain around it, never paler than the
  // board itself. Lightening toward white (or by a factor) clipped paper's
  // near-white board to pure white and read as grit; it's a local lift of the
  // figure instead.
  const darken = Math.min(1, sample.figure * (1 - sample.fleck * 0.7) + sample.pore * 0.45);
  out.r = channel(surface[0], grain[0], seam[0], darken, sample);
  out.g = channel(surface[1], grain[1], seam[1], darken, sample);
  out.b = channel(surface[2], grain[2], seam[2], darken, sample);
  // Pores are shallow on purpose: a pore that dropped sharply in the bump
  // map caught the key light on its rim and sparkled like grit (seen, 2026-12-08).
  out.height = Math.min(1, Math.max(0, 0.55 + 0.12 * sample.figure - 0.08 * sample.pore - 0.5 * sample.groove));
  out.roughness = Math.min(1, Math.max(0, 0.85 - 0.14 * sample.figure + 0.14 * sample.pore + 0.2 * sample.groove));
}

/** What to paint: a tile's size, how many boards down it, whether they have
 * end joints (a panel) or not (a single piece of stock), and the seed. */
export interface WoodSpec {
  width: number;
  height: number;
  boards: number;
  joints: boolean;
  seed: number;
}

/**
 * Paints a whole tile: RGBA colour, and RGBA surface (R = height for the bump
 * map, G = roughness). No DOM, so it runs as-is in `woodWorker.ts` — off the
 * main thread, which is where it belongs at ~300ms for the desk's tile.
 */
export function paintWood(spec: WoodSpec, palette: WoodPalette): { color: Uint8ClampedArray; surface: Uint8ClampedArray } {
  const color = new Uint8ClampedArray(spec.width * spec.height * 4);
  const surface = new Uint8ClampedArray(spec.width * spec.height * 4);
  for (const board of layoutBoards(spec.width, spec.height, spec.boards, spec.joints, spec.seed)) {
    const y0 = Math.round(board.top);
    const y1 = Math.round(board.top + board.height);
    for (let y = y0; y < y1; y += 1) {
      paintBoardRow(board, y + 0.5, spec.width, palette, color, surface, y * spec.width * 4);
    }
  }
  return { color, surface };
}

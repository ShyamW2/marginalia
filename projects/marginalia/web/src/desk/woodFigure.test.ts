import { describe, expect, it } from "vitest";
import {
  MIN_JOINT_STAGGER,
  layoutBoards,
  paintBoardRow,
  parseHex,
  sampleWood,
  valueNoise,
  woodPixel,
} from "./woodFigure.js";

const WIDTH = 2048;
const HEIGHT = 1024;
const PALETTE = {
  surface: [0xee, 0xe6, 0xd6] as [number, number, number],
  grain: [0xdc, 0xcf, 0xb5] as [number, number, number],
  seam: [0xb4, 0xa2, 0x83] as [number, number, number],
};

describe("valueNoise", () => {
  it("is deterministic and stays in [0, 1)", () => {
    for (let i = 0; i < 200; i += 1) {
      const x = i * 1.37;
      const y = i * 0.71;
      const v = valueNoise(x, y, 5);
      expect(v).toBe(valueNoise(x, y, 5));
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("is continuous across lattice lines", () => {
    expect(Math.abs(valueNoise(2.9999, 1.5, 3) - valueNoise(3.0001, 1.5, 3))).toBeLessThan(0.01);
  });
});

describe("layoutBoards", () => {
  const boards = layoutBoards(WIDTH, HEIGHT, 4, true, 20260813);

  it("tiles the height exactly with the boards", () => {
    expect(boards).toHaveLength(4);
    expect(boards[0].top).toBe(0);
    for (let i = 1; i < boards.length; i += 1) expect(boards[i].top).toBeCloseTo(boards[i - 1].top + boards[i - 1].height);
    expect(boards[3].top + boards[3].height).toBeCloseTo(HEIGHT);
  });

  it("staggers neighbouring end joints, so they never stack into a line", () => {
    for (let i = 1; i < boards.length; i += 1) {
      const a = boards[i - 1].joint!;
      const b = boards[i].joint!;
      const gap = Math.min(Math.abs(a - b), WIDTH - Math.abs(a - b));
      expect(gap).toBeGreaterThanOrEqual(MIN_JOINT_STAGGER * WIDTH - 1e-6);
    }
  });

  it("is the same layout for the same seed (no reshuffle on a theme toggle)", () => {
    expect(layoutBoards(WIDTH, HEIGHT, 4, true, 20260813)).toEqual(boards);
  });

  it("gives an unjointed board no joint", () => {
    expect(layoutBoards(1024, 128, 1, false, 1)[0].joint).toBeNull();
  });
});

describe("sampleWood", () => {
  const [board] = layoutBoards(WIDTH, HEIGHT, 4, true, 20260813);

  it("cuts a groove at the board's edges and its end joint, and none on the face", () => {
    expect(sampleWood(board, 100, board.top + 0.2, WIDTH).groove).toBeGreaterThan(0.5);
    expect(sampleWood(board, 100, board.top + board.height - 0.2, WIDTH).groove).toBeGreaterThan(0.5);
    expect(sampleWood(board, board.joint! + 0.2, board.top + 100, WIDTH).groove).toBeGreaterThan(0.5);
    expect(sampleWood(board, (board.joint! + WIDTH / 2) % WIDTH, board.top + 100, WIDTH).groove).toBe(0);
  });

  it("wraps around the tile: the figure is continuous across x = 0 (away from a joint)", () => {
    // Far from the joint, the two sides of the tile's wrap are adjacent wood.
    if (Math.min(board.joint!, WIDTH - board.joint!) > 10) {
      const left = sampleWood(board, WIDTH - 0.25, board.top + 128, WIDTH).figure;
      const right = sampleWood(board, 0.25, board.top + 128, WIDTH).figure;
      expect(Math.abs(left - right)).toBeLessThan(0.08);
    }
  });

  it("gives a single piece of stock no grooves at all", () => {
    const [stock] = layoutBoards(1024, 128, 1, false, 1);
    for (const y of [0.1, 64, 127.9]) expect(sampleWood(stock, 3, y, 1024).groove).toBe(0);
  });

  it("averages close to the board's own tone, so §C's calibration holds", () => {
    let sum = 0;
    let n = 0;
    for (let y = 8; y < board.height - 8; y += 3) {
      for (let x = 0; x < WIDTH; x += 7) {
        sum += sampleWood(board, x, board.top + y, WIDTH).figure;
        n += 1;
      }
    }
    // Mean pull toward the grain colour: small, so the board's mean colour
    // is a few levels off `--desk-surface`, not a different wood.
    expect(sum / n).toBeLessThan(0.15);
    expect(sum / n).toBeGreaterThan(0);
  });
});

describe("woodPixel", () => {
  it("is the surface colour on a plain face and the seam colour at a groove's bottom", () => {
    const plain = woodPixel({ figure: 0, pore: 0, fleck: 0, groove: 0, tone: 0 }, PALETTE);
    expect(plain.rgb).toEqual(PALETTE.surface);
    const seam = woodPixel({ figure: 0.5, pore: 0, fleck: 0, groove: 1, tone: 0 }, PALETTE);
    expect(seam.rgb).toEqual(PALETTE.seam);
  });

  it("never lightens a fleck past the board itself (it read as grit on paper)", () => {
    const fleck = woodPixel({ figure: 0, pore: 0, fleck: 1, groove: 0, tone: 0 }, PALETTE);
    expect(fleck.rgb).toEqual(PALETTE.surface);
  });

  it("keeps height and roughness in [0, 1], seams low and rough", () => {
    const seam = woodPixel({ figure: 0, pore: 0, fleck: 0, groove: 1, tone: 0 }, PALETTE);
    const face = woodPixel({ figure: 0, pore: 0, fleck: 0, groove: 0, tone: 0 }, PALETTE);
    expect(seam.height).toBeLessThan(face.height);
    expect(seam.roughness).toBeGreaterThan(face.roughness);
    for (const px of [seam, face]) {
      for (const v of [px.height, px.roughness]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("paintBoardRow (the texture's fast path)", () => {
  it("matches the per-pixel reference to within a couple of levels", () => {
    const boards = layoutBoards(WIDTH, HEIGHT, 4, true, 20260813);
    let worst = 0;
    let off = 0;
    let total = 0;
    for (const board of boards) {
      for (const row of [3, 61, 128, 200]) {
        const y = board.top + row + 0.5;
        const color = new Uint8ClampedArray(WIDTH * 4);
        const surface = new Uint8ClampedArray(WIDTH * 4);
        paintBoardRow(board, y, WIDTH, PALETTE, color, surface, 0);
        for (let x = 0; x < WIDTH; x += 1) {
          const ref = woodPixel(sampleWood(board, x + 0.5, y, WIDTH), PALETTE);
          const d = Math.max(
            Math.abs(color[x * 4] - ref.rgb[0]),
            Math.abs(color[x * 4 + 1] - ref.rgb[1]),
            Math.abs(color[x * 4 + 2] - ref.rgb[2]),
          );
          worst = Math.max(worst, d);
          if (d > 2) off += 1;
          total += 1;
        }
      }
    }
    // Interpolating the low field moves a ring boundary by a fraction of a
    // px, so a pixel straddling one can differ by up to one whole ring step
    // (latewood's 0.42 × the surface–grain gap); almost none do.
    const ringStep = Math.max(...[0, 1, 2].map((c) => Math.abs(PALETTE.surface[c] - PALETTE.grain[c]))) * 0.42;
    expect(off / total).toBeLessThan(0.01);
    expect(worst).toBeLessThanOrEqual(Math.ceil(ringStep) + 1);
  });
});

describe("parseHex", () => {
  it("parses #rrggbb and refuses anything else", () => {
    expect(parseHex("#eee6d6")).toEqual([0xee, 0xe6, 0xd6]);
    expect(parseHex(" #2B2721 ")).toEqual([0x2b, 0x27, 0x21]);
    expect(parseHex("rgb(1,2,3)")).toBeNull();
    expect(parseHex("")).toBeNull();
  });
});

import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
  type MeshStandardMaterial,
} from "three";
import { paintWood, parseHex, type WoodPalette, type WoodSpec } from "./woodFigure.js";

/**
 * The desk's wood, as textures.
 *
 * Shared by the Desk's surface (`DeskScene3D.tsx`) and the shelf's plank
 * (`ShelfScene3D.tsx`) since M23 §D — they are the same piece of furniture seen
 * from two angles, and two boards with different grain in the same room would
 * read as two different rooms.
 *
 * Still painted pixels rather than a shader (M49 §D kept the reasoning): it is
 * the cheapest thing that survives a lost context gracefully and needs no
 * per-frame work. What M49 §D added is the figure (`woodFigure.ts`: growth
 * rings, boards with seams and staggered end joints, pores and flecks), a tile
 * large enough that a wide window shows no repeat, and a second texture baked
 * in the same pass: **R is height** for `bumpMap` and **G is roughness** for
 * `roughnessMap` (three reads exactly those channels), so the key light's
 * highlight breaks up along the grain.
 *
 * ⚠️ **Painted off the main thread.** The desk's tile is 2M pixels and costs
 * ~300ms to paint; on the main thread that was a visible hitch on the Desk's
 * first frame and on every theme toggle. `woodWorker.ts` paints it, so loading
 * is asynchronous — `useWood.ts` keeps the previous wood (or the flat token
 * colour, on first mount) until the new one arrives.
 */

export type WoodKind = "board" | "plank" | "rail";

/** One tile of the desk's board, in px. 2048 wide covers almost any window
 * without a repeat, and four 256px boards down its height — with an end joint
 * in each, staggered — hide the vertical repeat inside the boards' own seams. */
export const GRAIN_TILE_WIDTH = 2048;
export const GRAIN_TILE_HEIGHT = 1024;

/** The shelf's plank: one board of the desk's own figure and width, with no
 * seams or joints — a shelf is a single piece of stock, and a panel's seams
 * running across it read as a crack. */
export const PLANK_TILE_HEIGHT = 256;

/** The moulding's tile: one long board, grain along the rail, no joints. Its
 * v axis runs across the moulding's profile, which is ~30px of arc. */
export const RAIL_TILE_WIDTH = 1024;
export const RAIL_TILE_HEIGHT = 128;

const SPECS: Record<WoodKind, WoodSpec> = {
  board: { width: GRAIN_TILE_WIDTH, height: GRAIN_TILE_HEIGHT, boards: 4, joints: true, seed: 20260813 },
  plank: { width: GRAIN_TILE_WIDTH, height: PLANK_TILE_HEIGHT, boards: 1, joints: false, seed: 20260813 },
  rail: { width: RAIL_TILE_WIDTH, height: RAIL_TILE_HEIGHT, boards: 1, joints: false, seed: 20261208 },
};

export interface WoodColors {
  surface: string;
  grain: string;
  seam: string;
}

interface PaintedWood {
  spec: WoodSpec;
  color: Uint8Array;
  surface: Uint8Array;
}

function palette(colors: WoodColors): WoodPalette {
  // A non-hex token here would paint black; fall back to the paper theme's own
  // wood so a missing token degrades to "the default desk".
  return {
    surface: parseHex(colors.surface) ?? [0xee, 0xe6, 0xd6],
    grain: parseHex(colors.grain) ?? [0xdc, 0xcf, 0xb5],
    seam: parseHex(colors.seam) ?? [0xb4, 0xa2, 0x83],
  };
}

/**
 * Paintings, kept by kind and colour. A theme toggle needs the desk's board,
 * its rail and the shelf's plank, so all three are kept — and only those: the
 * board alone is 16MB of pixels, so a toggle back repaints (off the main
 * thread) rather than keeping every theme's wood resident.
 */
const painted = new Map<string, Promise<PaintedWood>>();
const PAINT_CACHE_LIMIT = 3;

type Pixels = { color: Uint8ClampedArray; surface: Uint8ClampedArray };

let worker: Worker | null | undefined;
let nextId = 0;
const pending = new Map<number, (result: Pixels) => void>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  worker = null;
  // No Worker under jsdom (tests); paint synchronously there.
  if (typeof Worker === "undefined" || import.meta.env?.VITEST) return worker;
  try {
    worker = new Worker(new URL("./woodWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<Pixels & { id: number }>) => {
      const resolve = pending.get(event.data.id);
      pending.delete(event.data.id);
      resolve?.(event.data);
    };
  } catch {
    worker = null;
  }
  return worker;
}

function requestPaint(kind: WoodKind, colors: WoodColors): Promise<PaintedWood> {
  const spec = SPECS[kind];
  const key = [kind, colors.surface, colors.grain, colors.seam].join("|");
  const hit = painted.get(key);
  if (hit) return hit;

  const pal = palette(colors);
  const w = getWorker();
  const pixels: Promise<Pixels> = w
    ? new Promise<Pixels>((resolve) => {
        const id = (nextId += 1);
        pending.set(id, resolve);
        w.postMessage({ id, spec, palette: pal });
      })
    : Promise.resolve().then(() => paintWood(spec, pal));
  const job = pixels.then(({ color, surface }) => ({
    spec,
    color: new Uint8Array(color.buffer, color.byteOffset, color.byteLength),
    surface: new Uint8Array(surface.buffer, surface.byteOffset, surface.byteLength),
  }));

  if (painted.size >= PAINT_CACHE_LIMIT) painted.delete(painted.keys().next().value!);
  painted.set(key, job);
  return job;
}

export interface WoodTextures {
  /** Colour, sRGB. */
  map: DataTexture;
  /** R = height (bump), G = roughness; linear. */
  surface: DataTexture;
  dispose(): void;
}

function makeTexture(data: Uint8Array, spec: WoodSpec, colorSpace: string): DataTexture {
  const t = new DataTexture(data, spec.width, spec.height, RGBAFormat, UnsignedByteType);
  t.colorSpace = colorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  // DataTexture defaults to nearest filtering with no mipmaps — right for
  // lookup tables, wrong for a surface seen at grazing angles.
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  // Grazing angles at the far edge of a wide field of view are exactly where
  // an unfiltered tile turns to moiré.
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/**
 * The wood of `kind` in these colours. Each call gets its own texture objects
 * (owned, and disposed, by the caller) around a shared painting.
 */
export async function loadWoodTextures(kind: WoodKind, colors: WoodColors): Promise<WoodTextures> {
  const wood = await requestPaint(kind, colors);
  const map = makeTexture(wood.color, wood.spec, SRGBColorSpace);
  // Data, not colour: an sRGB decode would bend the roughness curve.
  const surface = makeTexture(wood.surface, wood.spec, NoColorSpace);
  return {
    map,
    surface,
    dispose() {
      map.dispose();
      surface.dispose();
    },
  };
}

/** How hard the grain's relief catches the light. Small: this is a finished
 * board, not bark. */
export const WOOD_BUMP_SCALE = 0.35;

/**
 * Puts `wood` on `material`, or the flat `fallback` colour when there is none
 * (yet). The tint comes from the tile itself, so the material's own colour goes
 * white — multiplying the two would darken the board on every theme read — and
 * its roughness goes to 1, because three multiplies it by the map's G.
 */
export function applyWood(material: MeshStandardMaterial, wood: WoodTextures | null, fallback: string, roughness: number) {
  if (wood) {
    material.color.set("#ffffff");
    material.map = wood.map;
    material.roughnessMap = wood.surface;
    material.bumpMap = wood.surface;
    material.bumpScale = WOOD_BUMP_SCALE;
    material.roughness = 1;
  } else {
    material.color.set(fallback);
    material.map = null;
    material.roughnessMap = null;
    material.bumpMap = null;
    material.roughness = roughness;
  }
  material.needsUpdate = true;
}

/** Sets the same tiling on the colour and surface textures — three gives each
 * map its own UV transform, so they'd drift apart if only one were set. */
export function setWoodTiling(wood: WoodTextures | null, repeatX: number, repeatY: number, offsetX = 0, offsetY = 0) {
  if (!wood) return;
  for (const t of [wood.map, wood.surface]) {
    t.repeat.set(repeatX, repeatY);
    t.offset.set(offsetX, offsetY);
  }
}

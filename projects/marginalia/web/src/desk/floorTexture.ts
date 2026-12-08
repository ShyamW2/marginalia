import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

/**
 * The floor the Desk stands on (M49 §C): long boards, painted into a canvas
 * once per theme for the reasons `woodTexture.ts` gives for the desk's own
 * board — no shader, and cheap to repaint after a lost context.
 *
 * Boards run left to right, like the desk's grain, with staggered end joints
 * and a little tone variation between them so the floor reads as boards rather
 * than as a stripe pattern.
 */
export const FLOOR_TILE_WIDTH = 1024;
export const FLOOR_TILE_HEIGHT = 512;
/** Board width across the grain, in world px. The floor is further from the
 * camera than the desk, so it draws a little narrower than this. */
const BOARD_WIDTH = 64;

export interface FloorColors {
  floor: string;
  grain: string;
  seam: string;
}

/** Shifts a `#rrggbb` colour's lightness by `amount` (−1…1), for per-board
 * variation; anything that isn't a hex colour is returned unchanged. */
function shade(hex: string, amount: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return hex;
  const value = Number.parseInt(match[1], 16);
  const channel = (shift: number) => {
    const c = (value >> shift) & 0xff;
    const next = amount >= 0 ? c + (255 - c) * amount : c * (1 + amount);
    return Math.round(Math.min(255, Math.max(0, next)));
  };
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}

export function makeFloorTexture(colors: FloorColors): CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = FLOOR_TILE_WIDTH;
  canvas.height = FLOOR_TILE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Deterministic, like the desk's grain: a theme toggle repaints the same floor.
  let seed = 20260918;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  const rows = Math.round(FLOOR_TILE_HEIGHT / BOARD_WIDTH);
  for (let row = 0; row < rows; row += 1) {
    const top = row * BOARD_WIDTH;
    // Two or three boards per row, joints staggered from the row above, and
    // the row wrapping around the tile's width so the tile repeats cleanly.
    const joints: number[] = [];
    let x = random() * FLOOR_TILE_WIDTH;
    const count = 2 + Math.floor(random() * 2);
    for (let i = 0; i < count; i += 1) {
      joints.push(x % FLOOR_TILE_WIDTH);
      x += FLOOR_TILE_WIDTH / count + (random() - 0.5) * 180;
    }
    joints.sort((a, b) => a - b);
    for (let i = 0; i < joints.length; i += 1) {
      const start = joints[i];
      const end = i + 1 < joints.length ? joints[i + 1] : joints[0] + FLOOR_TILE_WIDTH;
      const tone = shade(colors.floor, (random() - 0.5) * 0.12);
      ctx.fillStyle = tone;
      ctx.fillRect(start, top, end - start, BOARD_WIDTH);
      if (end > FLOOR_TILE_WIDTH) ctx.fillRect(start - FLOOR_TILE_WIDTH, top, end - start, BOARD_WIDTH);

      // Grain along the board.
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, top, FLOOR_TILE_WIDTH, BOARD_WIDTH);
      ctx.clip();
      ctx.strokeStyle = colors.grain;
      ctx.lineCap = "round";
      for (let s = 0; s < 26; s += 1) {
        const y = top + random() * BOARD_WIDTH;
        const amplitude = 0.5 + random() * 2.5;
        const wavelength = 90 + random() * 220;
        const phase = random() * Math.PI * 2;
        ctx.globalAlpha = 0.08 + random() * 0.2;
        ctx.lineWidth = 0.5 + random() * 1.6;
        for (const offset of [0, -FLOOR_TILE_WIDTH]) {
          ctx.beginPath();
          for (let gx = start; gx <= end; gx += 8) {
            const gy = y + Math.sin((gx / wavelength) * Math.PI * 2 + phase) * amplitude;
            if (gx === start) ctx.moveTo(gx + offset, gy);
            else ctx.lineTo(gx + offset, gy);
          }
          ctx.stroke();
        }
      }
      ctx.restore();

      // The end joint.
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = colors.seam;
      ctx.fillRect(start - 0.75, top, 1.5, BOARD_WIDTH);
      ctx.globalAlpha = 1;
    }
    // The long seam between this row and the next.
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = colors.seam;
    ctx.fillRect(0, top + BOARD_WIDTH - 1.5, FLOOR_TILE_WIDTH, 1.5);
    ctx.globalAlpha = 1;
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

/**
 * The floor's falloff toward the edges of the view, as an alpha mask: clear in
 * a wide ellipse, darkening toward the corners. Centred up and to the left of
 * the view's middle — toward the key light — so the room is brightest where
 * the light comes from and the header, which sits top-left, stays on the
 * brightest part of the floor.
 */
export function makeVignetteTexture(): CanvasTexture | null {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const cx = size * 0.4;
  const cy = size * 0.36;
  const gradient = ctx.createRadialGradient(cx, cy, size * 0.18, cx, cy, size * 0.78);
  gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
  gradient.addColorStop(0.55, "rgba(0, 0, 0, 0.12)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0.5)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

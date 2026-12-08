import type { CanvasHost } from "@marginalia/core/platform/host.js";

/**
 * `@napi-rs/canvas`, chosen for its prebuilt N-API binaries — no node-gyp, no
 * per-Node-ABI rebuild (decisions.md 2026-09-03). Imported on first use so a
 * machine where it cannot load degrades one PDF import instead of failing to
 * start.
 */
export const nodeCanvas: CanvasHost = {
  async create(width, height) {
    const { createCanvas } = await import("@napi-rs/canvas");
    const canvas = createCanvas(width, height);
    return {
      context: canvas.getContext("2d"),
      toPng: async () => canvas.toBuffer("image/png"),
    };
  },
  async decodePng(png) {
    const { loadImage } = await import("@napi-rs/canvas");
    return loadImage(Buffer.from(png.buffer, png.byteOffset, png.byteLength));
  },
};

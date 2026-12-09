/**
 * core's `Canvas` seam on iOS: `OffscreenCanvas`, which a Worker has. Every
 * method may reject, and PDF rasterization then degrades to text-only
 * (PDF.md §3), exactly as on a desktop where `@napi-rs/canvas` will not load.
 */
import type { CanvasHost } from "@marginalia/core/platform/host.js";

export const offscreenCanvas: CanvasHost = {
  async create(width, height) {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("OffscreenCanvas 2d context unavailable");
    return {
      context: context as unknown as { drawImage(image: never, x: number, y: number): void },
      async toPng() {
        const blob = await canvas.convertToBlob({ type: "image/png" });
        return new Uint8Array(await blob.arrayBuffer());
      },
    };
  },
  async decodePng(png) {
    return createImageBitmap(new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" }));
  },
};

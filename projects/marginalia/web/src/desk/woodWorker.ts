/**
 * Paints the desk's wood off the main thread (M49 §D). `woodTexture.ts` posts
 * a spec and a palette; the pixels come back as transferred buffers, so
 * nothing is copied on the way out.
 */
import { paintWood, type WoodPalette, type WoodSpec } from "./woodFigure.js";

interface WorkerScope {
  onmessage: ((event: MessageEvent<{ id: number; spec: WoodSpec; palette: WoodPalette }>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, spec, palette } = event.data;
  const { color, surface } = paintWood(spec, palette);
  scope.postMessage({ id, color, surface }, [color.buffer, surface.buffer]);
};

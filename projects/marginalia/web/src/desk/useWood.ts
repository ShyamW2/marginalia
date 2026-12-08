import { useEffect, useRef, type RefObject } from "react";
import type { MeshStandardMaterial } from "three";
import { applyWood, loadWoodTextures, type WoodColors, type WoodKind, type WoodTextures } from "./woodTexture.js";

/**
 * Keeps `material` dressed in the wood of `kind` for these colours (M49 §D).
 *
 * The wood is painted off the main thread (`woodTexture.ts`), so it arrives
 * a few hundred ms after it is asked for. Until then the material shows the
 * **previous** wood — a theme toggle swaps one board for the other rather than
 * flashing flat — or, on first mount, the flat `colors.surface` token colour.
 *
 * Returns a ref to the current textures, for per-frame tiling.
 */
export function useWood(
  material: MeshStandardMaterial,
  kind: WoodKind,
  colors: WoodColors,
  fallbackRoughness: number,
): RefObject<WoodTextures | null> {
  const woodRef = useRef<WoodTextures | null>(null);
  const { surface, grain, seam } = colors;

  useEffect(() => {
    let cancelled = false;
    if (!woodRef.current) applyWood(material, null, surface, fallbackRoughness);
    loadWoodTextures(kind, { surface, grain, seam }).then(
      (wood) => {
        if (cancelled) {
          wood.dispose();
          return;
        }
        // The new textures start at the default tiling; carry the old one's
        // over so the frame they appear on isn't drawn at repeat 1.
        const previous = woodRef.current;
        if (previous) {
          for (const [from, to] of [
            [previous.map, wood.map],
            [previous.surface, wood.surface],
          ] as const) {
            to.repeat.copy(from.repeat);
            to.offset.copy(from.offset);
          }
        }
        applyWood(material, wood, surface, fallbackRoughness);
        woodRef.current = wood;
        previous?.dispose();
      },
      () => {
        // A failed paint leaves the flat colour, which is a designed state.
      },
    );
    return () => {
      cancelled = true;
    };
  }, [material, kind, surface, grain, seam, fallbackRoughness]);

  useEffect(
    () => () => {
      woodRef.current?.dispose();
      woodRef.current = null;
    },
    [],
  );

  return woodRef;
}

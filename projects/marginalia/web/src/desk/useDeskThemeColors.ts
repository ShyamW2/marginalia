import { useEffect, useState } from "react";

export interface DeskThemeColors {
  /** The desk board's base tone. */
  surface: string;
  /** The grain drawn over it. */
  grain: string;
  /** The seams between the desk's boards (M49 §D). */
  seam: string;
  /** The moulding around the desk's edge, and its grain. */
  rim: string;
  rimGrain: string;
  /** The floor the desk stands on (M49 §C), its grain, and its board seams. */
  floor: string;
  floorGrain: string;
  floorSeam: string;
  /** The turntable's cabinet (M23 §C). */
  plinth: string;
  /** Its spindle, arm and trim. */
  metal: string;
  /** The room's accent, for anything that lights up. */
  accent: string;
  /** The legal pad (M49 §E): its paper, the page block's edge, rules, margin,
   * binding tape and chipboard back. */
  notepadPaper: string;
  notepadEdge: string;
  notepadRule: string;
  notepadMargin: string;
  notepadBinding: string;
  notepadBacking: string;
}

// Read before the stylesheet has applied (or in a test environment with no
// theme.css at all), `getComputedStyle` returns "" for a custom property.
// Feeding "" to three.js's Color.set throws, so every read has a floor.
const FALLBACK: DeskThemeColors = {
  surface: "#eee6d6",
  grain: "#dccfb5",
  seam: "#b4a283",
  rim: "#c3b092",
  rimGrain: "#a8946f",
  floor: "#c2b194",
  floorGrain: "#ab9a7c",
  floorSeam: "#a39174",
  plinth: "#3a322a",
  metal: "#b9ac93",
  accent: "#c98b3a",
  notepadPaper: "#f8eda0",
  notepadEdge: "#ddd08a",
  notepadRule: "#8fb4d4",
  notepadMargin: "#d4625a",
  notepadBinding: "#7a2633",
  notepadBacking: "#8e887d",
};

function readDeskColors(): DeskThemeColors {
  const style = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    surface: v("--desk-surface", FALLBACK.surface),
    grain: v("--desk-grain", FALLBACK.grain),
    seam: v("--desk-seam", FALLBACK.seam),
    rim: v("--desk-rim", FALLBACK.rim),
    rimGrain: v("--desk-rim-grain", FALLBACK.rimGrain),
    floor: v("--desk-floor", FALLBACK.floor),
    floorGrain: v("--desk-floor-grain", FALLBACK.floorGrain),
    floorSeam: v("--desk-floor-seam", FALLBACK.floorSeam),
    plinth: v("--turntable-plinth", FALLBACK.plinth),
    metal: v("--turntable-metal", FALLBACK.metal),
    accent: v("--color-accent", FALLBACK.accent),
    notepadPaper: v("--notepad-paper", FALLBACK.notepadPaper),
    notepadEdge: v("--notepad-edge", FALLBACK.notepadEdge),
    notepadRule: v("--notepad-rule", FALLBACK.notepadRule),
    notepadMargin: v("--notepad-margin", FALLBACK.notepadMargin),
    notepadBinding: v("--notepad-binding", FALLBACK.notepadBinding),
    notepadBacking: v("--notepad-backing", FALLBACK.notepadBacking),
  };
}

/**
 * The CSS custom properties the desk's 3D surface materials need, kept in
 * sync the same way `reader/useReaderThemeVars.ts` does for the epub iframe:
 * three.js can't see the stylesheet either, so it needs its own reactive read
 * of the same values.
 */
export function useDeskThemeColors(): DeskThemeColors {
  const [colors, setColors] = useState<DeskThemeColors>(readDeskColors);

  useEffect(() => {
    const update = () =>
      setColors((prev) => {
        const next = readDeskColors();
        // Referential stability matters: this object is an effect dependency
        // in `DeskScene3D`'s surface, where a new identity repaints the grain
        // texture and re-uploads it. Compared key-by-key rather than field-by-
        // field so adding a colour can't silently opt it out of the check.
        const keys = Object.keys(next) as (keyof DeskThemeColors)[];
        return keys.every((key) => prev[key] === next[key]) ? prev : next;
      });
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", update);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", update);
    };
  }, []);

  return colors;
}

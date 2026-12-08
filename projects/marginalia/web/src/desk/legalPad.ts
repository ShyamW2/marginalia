import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

/**
 * The yellow legal pad's top sheet (M49 §E): where its rules, margin and
 * perforation fall, and the textures painted from that.
 *
 * ⚠️ **The sheet is drawn from the DOM's own layout**, not from constants that
 * would have to agree with `Notepad.module.css`: the rules are placed from the
 * textarea's measured top and line height, so the 3D lines and the typed text
 * can't drift apart when the stylesheet changes. (The DOM pad is then scaled
 * by the same `raisedPlaneTransform` the sheet's height implies, so the two
 * stay together on screen as well — `deskDepthMath.ts`.)
 */

/** How far above the bottom of each line box its rule sits, px: handwriting
 * sits on a rule, so the rule is a little below the text's baseline, not at
 * the bottom of the line's leading. */
export const RULE_LIFT = 4;
/** The red double margin line — its first stroke's centre, px in from the
 * sheet's left edge — and the gap between its two strokes. Centred on
 * `Notepad.module.css`'s 1px strokes at 30–31 and 33–34. */
export const MARGIN_X = 30.5;
export const MARGIN_GAP = 3;
/** The perforation runs this far below the binding strip. */
export const PERFORATION_GAP = 7;

export interface PadMeasurements {
  /** The sheet's size, px (the DOM pad's layout box). */
  width: number;
  height: number;
  /** The binding strip's height, from the sheet's top. */
  bindingHeight: number;
  /** Where the first line box of text starts, from the sheet's top (the
   * textarea's top plus its top padding). */
  textTop: number;
  /** The textarea's line height, px. */
  lineHeight: number;
}

export interface PadLayout {
  /** The y of each pale-blue rule, from the sheet's top. */
  rules: number[];
  /** The heavier rule closing the header band (the space between the binding
   * and the writing). */
  headerRule: number;
  perforation: number;
  /** The two strokes of the red margin line. */
  margins: [number, number];
}

export function legalPadLayout(m: PadMeasurements): PadLayout {
  const rules: number[] = [];
  if (m.lineHeight > 0) {
    for (let y = m.textTop + m.lineHeight - RULE_LIFT; y < m.height - 2; y += m.lineHeight) rules.push(y);
  }
  return {
    rules,
    // Half a line above the first line box: a band, not a rule crowding the
    // first line of text.
    headerRule: Math.max(m.bindingHeight + PERFORATION_GAP + 4, m.textTop - m.lineHeight / 2),
    perforation: m.bindingHeight + PERFORATION_GAP,
    margins: [MARGIN_X, MARGIN_X + MARGIN_GAP],
  };
}

export interface PadColors {
  paper: string;
  rule: string;
  margin: string;
}

/** Texels per px: the sheet is a small object read up close, so its rules
 * are painted at twice the world resolution to stay crisp at DPR 2. */
const SHEET_RESOLUTION = 2;

/** Paints the top sheet. Repainted only when the pad's size, its layout or
 * the theme changes — a 260×300 canvas, cheap. */
export function makeSheetTexture(m: PadMeasurements, colors: PadColors): CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(m.width * SHEET_RESOLUTION));
  canvas.height = Math.max(1, Math.round(m.height * SHEET_RESOLUTION));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(SHEET_RESOLUTION, SHEET_RESOLUTION);
  const layout = legalPadLayout(m);

  ctx.fillStyle = colors.paper;
  ctx.fillRect(0, 0, m.width, m.height);

  // A faint tooth, so the sheet reads as paper rather than plastic. Seeded:
  // the pad must not reshuffle its fibres on a repaint.
  let seed = 20261208;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  ctx.fillStyle = "#000000";
  for (let i = 0; i < (m.width * m.height) / 30; i += 1) {
    ctx.globalAlpha = 0.015 + random() * 0.03;
    ctx.fillRect(random() * m.width, random() * m.height, 0.5 + random() * 1.5, 0.5);
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = colors.rule;
  ctx.lineWidth = 0.8;
  for (const y of layout.rules) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(m.width, y);
    ctx.stroke();
  }
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, layout.headerRule);
  ctx.lineTo(m.width, layout.headerRule);
  ctx.stroke();

  // The perforation: short dashes, a little darker than a rule.
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.setLineDash([2.2, 1.6]);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, layout.perforation);
  ctx.lineTo(m.width, layout.perforation);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = colors.margin;
  ctx.lineWidth = 0.9;
  for (const x of layout.margins) {
    ctx.beginPath();
    ctx.moveTo(x, m.bindingHeight);
    ctx.lineTo(x, m.height);
    ctx.stroke();
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The block of sheets seen edge-on: fine light/dark striations, one per
 * sheet, repeated along the edge. Mapped onto the stack's side faces. */
export function makeEdgeTexture(paper: string, edge: string): CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  for (let y = 0; y < canvas.height; y += 1) {
    ctx.fillStyle = y % 2 === 0 ? paper : edge;
    ctx.fillRect(0, y, canvas.width, 1);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
}

/**
 * The arithmetic behind `SceneLights`, kept free of three.js so the
 * calibration it encodes is a test rather than a comment (M49 §C).
 *
 * ## The π calibration
 *
 * three.js runs every light through `BRDF_Lambert`, which divides by π, so an
 * up-facing matte surface renders at exactly its own colour when the
 * irradiance reaching it sums to π in each channel. The Desk depends on that:
 * its board takes its colour from a CSS token, and the middle of the desk has
 * to *be* that token, in every theme (`SceneLights.tsx` ⚠️).
 *
 * Before M49 the fill was a flat ambient light, and `ambient + key·cos θ ≈ π`
 * held for one window shape (θ moves with the viewport's aspect, because the
 * key light is placed relative to it). Now the fill is a hemisphere light —
 * warm from above, cooler from below — so an up-facing surface sees only the
 * sky term, and the key light is solved per channel and per window size to
 * make up the rest exactly.
 */

export type Rgb = readonly [number, number, number];

/** The Lambert normaliser the calibration targets. */
export const PLANE_IRRADIANCE = Math.PI;

/** Where the key light sits relative to the viewport's centre, in world px:
 * up and back over the reader's left shoulder (unchanged by M49, decision 1).
 * Returned as the offset from the light's target to the light. */
export function keyLightOffset(width: number, height: number): Rgb {
  return [-width * 0.35, 1600, -height * 0.45];
}

/** cos θ between the desk plane's normal (+Y) and the direction to the key. */
export function keyLightIncidence(width: number, height: number): number {
  const [x, y, z] = keyLightOffset(width, height);
  return y / Math.hypot(x, y, z);
}

/**
 * The hemisphere fill, in **linear** RGB (three's working space), as the
 * irradiance it delivers to a surface facing straight up (`sky`) and straight
 * down (`ground`). A vertical face gets their average.
 *
 * - `sky` is below the old flat 1.7 so shadowed parts of the desk go deeper,
 *   and faintly warm.
 * - `ground` is well below it and faintly cool, so the side of a book turned
 *   away from the key light reads as a shaded face rather than one flat tone.
 */
export const HEMISPHERE_SKY: Rgb = [1.5, 1.48, 1.44];
export const HEMISPHERE_GROUND: Rgb = [0.74, 0.78, 0.86];

/** The flat ambient light the hemisphere replaced — kept only so the surfaces
 * that bring their own camera-facing key (`FrontKeyLight`) can make up what a
 * vertical face lost in the swap. */
export const FORMER_AMBIENT = 1.7;

/**
 * The key light that makes an up-facing surface sum to exactly π in every
 * channel, given the sky term and this window's incidence: a colour (max
 * channel 1) and an intensity. The warm sky therefore comes with a very
 * slightly cool key, and the two cancel on the desk plane — the warmth shows
 * up in the shadows, where only the sky reaches.
 */
export function neutralKeyLight(sky: Rgb, cosIncidence: number): { color: Rgb; intensity: number } {
  const cos = Math.max(1e-3, cosIncidence);
  const needed = sky.map((channel) => Math.max(0, PLANE_IRRADIANCE - channel) / cos);
  const intensity = Math.max(...needed);
  const color = needed.map((channel) => (intensity > 0 ? channel / intensity : 1));
  return { color: [color[0], color[1], color[2]], intensity };
}

/** What a vertical face used to get from the flat ambient and no longer gets
 * from the hemisphere's average. `FrontKeyLight` makes it up on the surfaces
 * whose subjects face the camera. Averaged over channels: the hemisphere's
 * tints roughly cancel on a vertical face. */
export function verticalFillDeficit(): number {
  const sum = (rgb: Rgb) => rgb[0] + rgb[1] + rgb[2];
  const average = (sum(HEMISPHERE_SKY) + sum(HEMISPHERE_GROUND)) / 6;
  return Math.max(0, FORMER_AMBIENT - average);
}

/**
 * Where a point on the desk plane (`y = 0`) lands when its shadow is thrown
 * `depth` px further down, onto the floor under the desk: the offset, in world
 * px, along the key light's direction.
 */
export function floorShadowOffset(width: number, height: number, depth: number): { x: number; z: number } {
  const [x, y, z] = keyLightOffset(width, height);
  return { x: (-x / y) * depth, z: (-z / y) * depth };
}

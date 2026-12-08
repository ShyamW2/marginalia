import { Matrix4, Vector3, type WebGLRenderer } from "three";

/**
 * The part of the world a surface wants shadows on, in world px on the plane
 * `y = 0` (M49 §C). Published by the surface, read by `SceneLights`, which
 * otherwise has no idea where the Desk is.
 */
export interface ShadowFocus {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

let focus: ShadowFocus | null = null;

/** The Desk's visible receiving area, or `null` to go back to the viewport. */
export function setShadowFocus(next: ShadowFocus | null): void {
  focus = next;
}

export function getShadowFocus(): ShadowFocus | null {
  return focus;
}

export interface OrthoBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * The tightest orthographic box, in a directional light's own view space,
 * around a rectangle on the plane `y = 0`.
 *
 * Only the receiving rectangle has to be covered: a caster standing on it
 * lies along the light's own ray from the point it shades, and an
 * orthographic projection maps a whole ray to one point. So anything that can
 * throw a shadow into the rect projects inside the rect's own bounds, and only
 * `near`/`far` (which this leaves alone) have to reach it.
 *
 * `up` must be the shadow camera's own up vector — three builds the light's
 * view with `lookAt`, and this repeats that construction rather than
 * approximating it.
 */
export function fitShadowBounds(
  lightPosition: Vector3,
  target: Vector3,
  up: Vector3,
  rect: ShadowFocus,
  margin = 0,
): OrthoBounds {
  const view = new Matrix4().lookAt(lightPosition, target, up).setPosition(lightPosition).invert();
  const corners = [
    [rect.left, rect.top],
    [rect.right, rect.top],
    [rect.right, rect.bottom],
    [rect.left, rect.bottom],
  ];
  let left = Infinity;
  let right = -Infinity;
  let bottom = Infinity;
  let top = -Infinity;
  const point = new Vector3();
  for (const [x, z] of corners) {
    point.set(x, 0, z).applyMatrix4(view);
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    bottom = Math.min(bottom, point.y);
    top = Math.max(top, point.y);
  }
  return { left: left - margin, right: right + margin, bottom: bottom - margin, top: top + margin };
}

/**
 * Ask for the shadow map to be redrawn on the frame about to render. A no-op
 * while three is redrawing it every frame anyway; while a surface has taken
 * the shadow map off auto-update (`useScene3DLayer`'s `manualShadows`), this is
 * how anything that moves a caster says so.
 *
 * Call it from `useFrame`, before the render: the flag is read by the render
 * that follows and cleared by it.
 */
export function requestShadowUpdate(gl: WebGLRenderer): void {
  gl.shadowMap.needsUpdate = true;
}

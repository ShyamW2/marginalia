import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3, type DirectionalLight, type HemisphereLight, type Object3D } from "three";
import {
  HEMISPHERE_GROUND,
  HEMISPHERE_SKY,
  keyLightIncidence,
  keyLightOffset,
  neutralKeyLight,
} from "./sceneLightMath.js";
import { fitShadowBounds, getShadowFocus, requestShadowUpdate, type ShadowFocus } from "./shadowFrustum.js";

/**
 * M49 §C: a 2048² map over a frustum fitted to the receiving area (about one
 * viewport) comes to roughly 0.7 world px per texel — fine enough to resolve a
 * book's board overhang and spine round, which the old 1024² map over the
 * viewport plus 300px each side (about 2 px per texel) could not. Affordable
 * because the Desk no longer redraws the map on frames where nothing moved
 * (`manualShadows`).
 */
const SHADOW_MAP_SIZE = 2048;
/** Receiving area margin, in world px: the receiver rect is fitted exactly
 * (see `fitShadowBounds` for why casters come free), and this only keeps the
 * filter kernel off the frustum's edge. */
const SHADOW_FIT_MARGIN = 8;
/** PCF kernel radius, in texels. three r185 retired `PCFSoftShadowMap`
 * (it warns and falls back to `PCFShadowMap`), whose hardware-filtered,
 * noise-rotated five-tap kernel is what softens the edge now — this widens it
 * to about 2px of penumbra at the map's density. */
const SHADOW_RADIUS = 3;
/** Along the receiver's normal, in world px, at the map's density: enough to
 * keep acne off the desk, little enough that the shadow still meets the book. */
const SHADOW_NORMAL_BIAS = 0.6;
const SHADOW_BIAS = -0.0002;
/** The shadow camera's up: screen-up on the Desk. three's default (+Y) is
 * almost parallel to a light that hangs nearly overhead, which leaves the
 * light's view basis at the mercy of the light's small sideways offset. */
const SHADOW_UP = new Vector3(0, 0, -1);

/**
 * Shared across every consumer — a surface registering its own lights would
 * double them up the moment two are mounted together, which the seam's own
 * "one narrow seam" rule (CLAUDE.md) says belongs here.
 *
 * Both the key light and its shadow camera are sized in **viewport pixels**,
 * per `Scene3D.tsx`'s coordinate convention: a directional light's shadow frustum
 * does not follow the scene on its own, and three.js's default (a ±5-unit
 * box at the world origin) covers roughly the top-left corner pixel of the
 * page — which is why `castShadow` was on and no surface ever had a shadow.
 *
 * M49 §C: the flat ambient is now a hemisphere fill, the key light is solved
 * so the desk plane still lands on its token colour (`sceneLightMath.ts`),
 * and the shadow frustum follows the area a surface says it wants shadows on
 * (`setShadowFocus`) instead of the viewport plus a margin.
 */
export function SceneLights({ manualShadows = false }: { manualShadows?: boolean }) {
  const { size, gl } = useThree();
  const keyRef = useRef<DirectionalLight>(null);
  const fillRef = useRef<HemisphereLight>(null);
  const targetRef = useRef<Object3D>(null);
  const fittedFor = useRef("");

  const cos = keyLightIncidence(size.width, size.height);
  const key = useMemo(() => neutralKeyLight(HEMISPHERE_SKY, cos), [cos]);
  // HemisphereLight has one intensity for both colours, so the sky's own
  // strength is the intensity and each colour carries the rest.
  const skyIntensity = Math.max(...HEMISPHERE_SKY);

  useEffect(() => {
    const fill = fillRef.current;
    if (!fill) return;
    fill.color.setRGB(...(HEMISPHERE_SKY.map((c) => c / skyIntensity) as [number, number, number]));
    fill.groundColor.setRGB(...(HEMISPHERE_GROUND.map((c) => c / skyIntensity) as [number, number, number]));
  }, [skyIntensity]);

  useEffect(() => {
    keyRef.current?.color.setRGB(...key.color);
  }, [key]);

  useEffect(() => {
    const light = keyRef.current;
    const target = targetRef.current;
    if (!light || !target) return;

    const centerX = size.width / 2;
    const centerZ = size.height / 2;
    target.position.set(centerX, 0, centerZ);
    target.updateMatrixWorld();
    light.target = target;
    // Up and back over the reader's left shoulder, so objects throw their
    // shadows down and to the right — the direction a page of text is lit
    // from in every other room.
    const [dx, dy, dz] = keyLightOffset(size.width, size.height);
    light.position.set(centerX + dx, dy, centerZ + dz);
    light.updateMatrixWorld();

    const shadow = light.shadow;
    shadow.camera.up.copy(SHADOW_UP);
    shadow.camera.near = 100;
    shadow.camera.far = 4000;
    shadow.radius = SHADOW_RADIUS;
    shadow.normalBias = SHADOW_NORMAL_BIAS;
    shadow.bias = SHADOW_BIAS;
    fittedFor.current = "";
  }, [size]);

  // A layer that manages its own updates still needs one draw to start from,
  // and one whenever the choice changes hands.
  useEffect(() => {
    gl.shadowMap.autoUpdate = !manualShadows;
    requestShadowUpdate(gl);
  }, [gl, manualShadows]);

  useFrame((state) => {
    const light = keyRef.current;
    const target = targetRef.current;
    if (!light || !target) return;
    const viewport: ShadowFocus = { left: 0, right: size.width, top: 0, bottom: size.height };
    const focus = getShadowFocus() ?? viewport;
    // Never wider than what can be seen: an off-screen receiver needs no
    // shadow, and every px of frustum spent there is resolution lost here.
    const rect: ShadowFocus = {
      left: Math.max(viewport.left, focus.left),
      right: Math.min(viewport.right, focus.right),
      top: Math.max(viewport.top, focus.top),
      bottom: Math.min(viewport.bottom, focus.bottom),
    };
    if (rect.right <= rect.left || rect.bottom <= rect.top) return;
    const signature = `${rect.left},${rect.right},${rect.top},${rect.bottom}`;
    if (signature === fittedFor.current) return;
    fittedFor.current = signature;

    const bounds = fitShadowBounds(light.position, target.position, SHADOW_UP, rect, SHADOW_FIT_MARGIN);
    const camera = light.shadow.camera;
    camera.left = bounds.left;
    camera.right = bounds.right;
    camera.top = bounds.top;
    camera.bottom = bounds.bottom;
    camera.updateProjectionMatrix();
    requestShadowUpdate(state.gl);
  });

  return (
    <>
      {/* ⚠️ These look high and are not. three.js runs every light through
          `BRDF_Lambert`, which divides by π, so an up-facing surface renders
          at its true colour only when the irradiance reaching it sums to π —
          at a "reasonable-looking" 0.6/0.55 the whole desk came out at 36% of
          its own CSS token, which reads as a broken material rather than as
          dim light (found live, measured off the canvas). Since M49 the sum is
          solved rather than tuned: `sceneLightMath.ts`, and its test. */}
      <hemisphereLight ref={fillRef} intensity={skyIntensity} />
      <directionalLight
        ref={keyRef}
        intensity={key.intensity}
        castShadow
        shadow-mapSize-width={SHADOW_MAP_SIZE}
        shadow-mapSize-height={SHADOW_MAP_SIZE}
      />
      <object3D ref={targetRef} />
    </>
  );
}

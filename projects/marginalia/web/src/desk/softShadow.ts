import { Color, PlaneGeometry, ShaderMaterial, type Mesh } from "three";

/**
 * A soft, rounded-rectangle shadow drawn on a single quad (M49 §C) — the
 * contact shadow under each book, and the desk's own shadow on the floor.
 *
 * A signed-distance falloff rather than a baked texture, because both things
 * it draws change shape: a book's shadow widens as it lifts, and the desk's
 * changes size with the window and the bottom-edge handle. A texture would be
 * stretched by either. It is a material on one quad, not a post-process pass.
 *
 * ⚠️ `material.opacity` is honoured (copied into the shader before each draw),
 * because `Scene3D.tsx`'s `FadingLayer` fades a layer by writing it and a
 * ShaderMaterial otherwise ignores it.
 */
export interface SoftShadowShape {
  /** The shadowed rectangle's full size, in world px. */
  width: number;
  height: number;
  /** Distance over which the edge fades, each side of the rectangle's edge. */
  blur: number;
  radius: number;
}

export const SOFT_SHADOW_GEOMETRY = new PlaneGeometry(1, 1);

const vertexShader = /* glsl */ `
  uniform vec2 uQuad;
  varying vec2 vPos;
  void main() {
    vPos = position.xy * uQuad;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec2 uHalf;
  uniform float uBlur;
  uniform float uRadius;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vPos;
  float roundedBox(vec2 p, vec2 halfSize, float r) {
    vec2 q = abs(p) - halfSize + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  void main() {
    float d = roundedBox(vPos, uHalf, uRadius);
    float a = 1.0 - smoothstep(-uBlur, uBlur, d);
    gl_FragColor = vec4(uColor, a * uOpacity);
    #include <colorspace_fragment>
  }
`;

export function makeSoftShadowMaterial(opacity: number): ShaderMaterial {
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uQuad: { value: [1, 1] },
      uHalf: { value: [0.5, 0.5] },
      uBlur: { value: 1 },
      uRadius: { value: 0 },
      uOpacity: { value: opacity },
      uColor: { value: new Color(0, 0, 0) },
    },
    transparent: true,
    depthWrite: false,
    // Lies a hair above the surface it shades; the offset keeps it from
    // z-fighting that surface at the far end of a wide field of view.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
  });
  material.opacity = opacity;
  return material;
}

/** Sizes the quad to the shape plus its fade, and hands the shape to the
 * shader. The mesh must use `SOFT_SHADOW_GEOMETRY` (a unit quad). */
export function applySoftShadowShape(mesh: Mesh, material: ShaderMaterial, shape: SoftShadowShape): void {
  const quadWidth = shape.width + shape.blur * 2 + 2;
  const quadHeight = shape.height + shape.blur * 2 + 2;
  mesh.scale.set(quadWidth, quadHeight, 1);
  material.uniforms.uQuad.value = [quadWidth, quadHeight];
  material.uniforms.uHalf.value = [shape.width / 2, shape.height / 2];
  material.uniforms.uBlur.value = Math.max(0.5, shape.blur);
  material.uniforms.uRadius.value = Math.min(shape.radius, shape.width / 2, shape.height / 2);
}

/** For `mesh.onBeforeRender`: carries `material.opacity` into the shader. */
export function syncSoftShadowOpacity(material: ShaderMaterial): void {
  material.uniforms.uOpacity.value = material.opacity;
}

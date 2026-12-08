import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { MeshStandardMaterial, type CanvasTexture, type Group, type Mesh } from "three";
import { requestShadowUpdate } from "../scene3d/shadowFrustum.js";
import { NOTEPAD_BACKING_HEIGHT, NOTEPAD_PAPER_HEIGHT, NOTEPAD_STACK_HEIGHT } from "./deskDepthMath.js";
import { makeEdgeTexture, makeSheetTexture, type PadMeasurements } from "./legalPad.js";
import { SOFT_SHADOW_GEOMETRY, applySoftShadowShape, makeSoftShadowMaterial, syncSoftShadowOpacity } from "./softShadow.js";
import { useDeskThemeColors } from "./useDeskThemeColors.js";

/** The binding strip stands this far proud of the top sheet, and wraps this
 * far over the pad's top edge — glued tape folded over the block. */
const BINDING_RISE = 1.5;
const BINDING_WRAP = 1.5;
/** Sheet plane above the block's top face, so the two never z-fight (~10× the
 * depth buffer's resolution at the Desk's eye distance). */
const SHEET_LIFT = 0.1;
/** Edge striations: one light/dark pair of texel rows per ~0.4px of block. */
const EDGE_REPEAT = 0.5;
const CONTACT_OPACITY = 0.4;
const CONTACT_BLUR = 3;

export interface Notepad3DProps {
  /** The DOM pad's **untransformed** anchor: its rect is the footprint, read
   * every frame — the turntable's and the books' contract. (The pad inside it
   * is scaled to sit on this object's raised top sheet, so its own rect is not
   * the footprint.) */
  anchorRef: RefObject<HTMLElement>;
  /** The binding strip and the textarea, measured so the sheet's rules and
   * header land under the DOM's own text (`legalPad.ts`). */
  bindingRef: RefObject<HTMLElement>;
  textareaRef: RefObject<HTMLTextAreaElement>;
}

function measure(
  anchor: HTMLElement,
  binding: HTMLElement | null,
  textarea: HTMLTextAreaElement | null,
): PadMeasurements | null {
  if (!binding || !textarea) return null;
  // Layout offsets, not rects: they ignore the pad's own scale transform.
  const style = getComputedStyle(textarea);
  const lineHeight = Number.parseFloat(style.lineHeight);
  return {
    width: anchor.offsetWidth,
    height: anchor.offsetHeight,
    bindingHeight: binding.offsetHeight,
    textTop: textarea.offsetTop + (Number.parseFloat(style.paddingTop) || 0),
    lineHeight: Number.isFinite(lineHeight) ? lineHeight : 0,
  };
}

/**
 * M49 §E: the Desk's notepad as a yellow legal pad standing on the desk — a
 * grey chipboard back, a block of yellow sheets with its edge showing, a
 * maroon binding strip glued across the top, and a top sheet with pale blue
 * rules, a red double margin and a perforation under the binding.
 *
 * ⚠️ **The DOM `Notepad` is still the whole control** (decision 3, on the
 * turntable's pattern): typing, IME, spellcheck and the screen reader all stay
 * with its textarea, and Publish and the save status are DOM on the binding.
 * This draws, and takes no input. Under reduced motion or a lost context it is
 * simply absent, and the DOM pad's own CSS legal pad renders instead.
 */
export function Notepad3D({ anchorRef, bindingRef, textareaRef }: Notepad3DProps) {
  const groupRef = useRef<Group>(null!);
  const backingRef = useRef<Mesh>(null!);
  const stackRef = useRef<Mesh>(null!);
  const sheetRef = useRef<Mesh>(null!);
  const bindingMeshRef = useRef<Mesh>(null!);
  const contactRef = useRef<Mesh>(null!);
  const lastRectRef = useRef<DOMRect | null>(null);
  const layoutSignatureRef = useRef("");
  const shadowSignatureRef = useRef("");
  const measurementsRef = useRef<PadMeasurements | null>(null);
  const sheetTextureRef = useRef<CanvasTexture | null>(null);
  const colors = useDeskThemeColors();

  const materials = useMemo(
    () => ({
      backing: new MeshStandardMaterial({ roughness: 0.92, metalness: 0 }),
      edge: new MeshStandardMaterial({ roughness: 0.9, metalness: 0 }),
      sheet: new MeshStandardMaterial({ roughness: 0.88, metalness: 0 }),
      binding: new MeshStandardMaterial({ roughness: 0.62, metalness: 0 }),
    }),
    [],
  );
  const contactMaterial = useMemo(() => makeSoftShadowMaterial(CONTACT_OPACITY), []);

  // The sheet is painted from the DOM's measurements and the theme; it is
  // repainted when either changes (`repaintSheet`, from the frame loop for
  // layout and from here for the theme).
  const repaintSheet = useMemo(
    () => (m: PadMeasurements) => {
      const texture = makeSheetTexture(m, {
        paper: colors.notepadPaper,
        rule: colors.notepadRule,
        margin: colors.notepadMargin,
      });
      sheetTextureRef.current?.dispose();
      sheetTextureRef.current = texture;
      materials.sheet.map = texture;
      // Tint comes from the canvas, so the material goes white (the desk's
      // surface carries the same note).
      materials.sheet.color.set(texture ? "#ffffff" : colors.notepadPaper);
      materials.sheet.needsUpdate = true;
    },
    [colors, materials],
  );

  useEffect(() => {
    materials.backing.color.set(colors.notepadBacking);
    materials.binding.color.set(colors.notepadBinding);
    const edge = makeEdgeTexture(colors.notepadPaper, colors.notepadEdge);
    if (edge) edge.repeat.set(1, EDGE_REPEAT);
    materials.edge.map = edge;
    materials.edge.color.set(edge ? "#ffffff" : colors.notepadEdge);
    materials.edge.needsUpdate = true;
    if (measurementsRef.current) repaintSheet(measurementsRef.current);
    return () => edge?.dispose();
  }, [colors, materials, repaintSheet]);

  useEffect(() => {
    contactRef.current.onBeforeRender = () => syncSoftShadowOpacity(contactMaterial);
    return () => {
      for (const material of Object.values(materials)) material.dispose();
      contactMaterial.dispose();
      sheetTextureRef.current?.dispose();
      sheetTextureRef.current = null;
    };
  }, [materials, contactMaterial]);

  useFrame((state) => {
    const anchor = anchorRef.current;
    const live = anchor?.getBoundingClientRect();
    // The **last** rect while the opening holds this layer after the DOM has
    // gone — `Turntable3D`'s rule, for the same reason.
    if (live && live.width > 0 && live.height > 0) lastRectRef.current = live;
    const rect = lastRectRef.current;
    if (!rect) {
      groupRef.current.visible = false;
      contactRef.current.visible = false;
      return;
    }
    groupRef.current.visible = true;
    contactRef.current.visible = true;

    if (anchor && live && live.width > 0) {
      const m = measure(anchor, bindingRef.current, textareaRef.current);
      if (m) {
        const signature = `${m.width},${m.height},${m.bindingHeight},${m.textTop},${m.lineHeight}`;
        if (signature !== layoutSignatureRef.current) {
          layoutSignatureRef.current = signature;
          measurementsRef.current = m;
          repaintSheet(m);
        }
      }
    }
    const m = measurementsRef.current;
    const width = m?.width ?? rect.width;
    const depth = m?.height ?? rect.height;
    const bindingDepth = m?.bindingHeight ?? 0;

    // The footprint's centre, from the anchor's viewport rect (world px).
    const cx = rect.left + width / 2;
    const cz = rect.top + depth / 2;
    groupRef.current.position.set(cx, 0, cz);

    backingRef.current.scale.set(width, NOTEPAD_BACKING_HEIGHT, depth);
    backingRef.current.position.set(0, NOTEPAD_BACKING_HEIGHT / 2, 0);
    stackRef.current.scale.set(width, NOTEPAD_STACK_HEIGHT, depth);
    stackRef.current.position.set(0, NOTEPAD_BACKING_HEIGHT + NOTEPAD_STACK_HEIGHT / 2, 0);
    sheetRef.current.scale.set(width, depth, 1);
    sheetRef.current.position.set(0, NOTEPAD_PAPER_HEIGHT + SHEET_LIFT, 0);

    const bindingVisible = bindingDepth > 0;
    bindingMeshRef.current.visible = bindingVisible;
    if (bindingVisible) {
      const height = NOTEPAD_PAPER_HEIGHT + BINDING_RISE;
      const z = bindingDepth + BINDING_WRAP;
      bindingMeshRef.current.scale.set(width + 1, height, z);
      bindingMeshRef.current.position.set(0, height / 2, -depth / 2 - BINDING_WRAP + z / 2);
    }

    contactRef.current.position.set(cx, 0.1, cz);

    const shadowSignature = `${cx},${cz},${width},${depth},${bindingDepth}`;
    if (shadowSignature !== shadowSignatureRef.current) {
      shadowSignatureRef.current = shadowSignature;
      applySoftShadowShape(contactRef.current, contactMaterial, { width: width - 2, height: depth - 2, blur: CONTACT_BLUR, radius: 3 });
      requestShadowUpdate(state.gl);
    }
  });

  return (
    <>
      <mesh ref={contactRef} geometry={SOFT_SHADOW_GEOMETRY} rotation={[-Math.PI / 2, 0, 0]}>
        <primitive object={contactMaterial} attach="material" />
      </mesh>
      <group ref={groupRef}>
        {/* The chipboard back. Scaled from the live rect, so unit boxes here. */}
        <mesh ref={backingRef} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <primitive object={materials.backing} attach="material" />
        </mesh>
        {/* The block of sheets; its sides show the page edges. */}
        <mesh ref={stackRef} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <primitive object={materials.edge} attach="material" />
        </mesh>
        {/* The top sheet, laid flat facing up: the plane's +v runs up the
            screen, so the canvas's top row is the pad's top edge. */}
        <mesh ref={sheetRef} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[1, 1]} />
          <primitive object={materials.sheet} attach="material" />
        </mesh>
        {/* The binding strip. */}
        <mesh ref={bindingMeshRef} castShadow receiveShadow>
          <boxGeometry args={[1, 1, 1]} />
          <primitive object={materials.binding} attach="material" />
        </mesh>
      </group>
    </>
  );
}

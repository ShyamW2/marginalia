import { useEffect, useMemo, useRef, type MutableRefObject, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
  type Group,
  type Mesh,
} from "three";
import type { MotionValue } from "motion/react";
import { Book3D } from "../scene3d/Book3D.js";
import { CameraRig } from "../scene3d/CameraRig.js";
import { useDepartedVisibility } from "../scene3d/departedBook.js";
import { floorShadowOffset } from "../scene3d/sceneLightMath.js";
import { requestShadowUpdate, setShadowFocus } from "../scene3d/shadowFrustum.js";
import {
  BOOK_BASE_ELEVATION,
  BOOK_DRAG_LIFT,
  DESK_CAMERA_UP,
  FLOOR_DEPTH,
  bookThickness,
  deskViewFrame,
  depthPlaneRect,
  stackElevation,
} from "./deskDepthMath.js";
import { FLOOR_TILE_HEIGHT, FLOOR_TILE_WIDTH, makeFloorTexture, makeVignetteTexture } from "./floorTexture.js";
import {
  SOFT_SHADOW_GEOMETRY,
  applySoftShadowShape,
  makeSoftShadowMaterial,
  syncSoftShadowOpacity,
} from "./softShadow.js";
import { buildMoulding } from "./deskMoulding.js";
import { GRAIN_TILE_HEIGHT, GRAIN_TILE_WIDTH, setWoodTiling } from "./woodTexture.js";
import { useWood } from "./useWood.js";
import { Notepad3D, type Notepad3DProps } from "./Notepad3D.js";
import { Turntable3D, type Turntable3DProps } from "./Turntable3D.js";
import { useDeskThemeColors } from "./useDeskThemeColors.js";

// BookObject.module.css/DeskCanvas.tsx's own footprint: 168px cover, 2:3.
const BOOK_WIDTH = 168;
const BOOK_HEIGHT = 252;
// Enough separation that two overlapping books never z-fight, small enough
// that the perspective splay it costs stays under a pixel (deskDepthMath.ts's
// `stackElevation`).
const STACK_STEP = 0.5;
// Exponential-decay rate for the lift, in units of "e-folds per second" —
// MathUtils.damp's own lambda. High enough to feel immediate, low enough that
// the book settles rather than snapping.
const LIFT_LAMBDA = 13;

const UP = new Vector3(0, 1, 0);

/** A book's contact shadow (M49 §C): how dark at rest, how far it fades by the
 * time the book is lifted for a drag, and how soft it gets on the way. */
const CONTACT_OPACITY = 0.42;
const CONTACT_OPACITY_LIFTED = 0.14;
const CONTACT_BLUR = 3.5;
const CONTACT_BLUR_LIFTED = 16;
/** Pulled in from the footprint, so at rest only the blur shows past the
 * book's edge — a dark seam where it meets the desk, not a halo. */
const CONTACT_INSET = 1.5;
/** Lift below this is treated as resting, so the damped lift can settle and
 * stop asking for shadow redraws. */
const LIFT_EPSILON = 0.01;

/** The desk's shadow on the floor: its blur, and how dark it is. */
const DESK_FLOOR_SHADOW_BLUR = 34;
const DESK_FLOOR_SHADOW_OPACITY = 0.5;

export interface DeskBookPlacement {
  resourceId: string;
  /** M23 §D: lettered down the binding, so a book dragged off the optical axis
   * is identifiable by its spine the same way it is on the shelf. */
  title: string;
  rotationDeg: number;
  zOrder: number;
  x: MotionValue<number>;
  y: MotionValue<number>;
  /** Target height above the desk, in px — written by the DOM `BookObject`
   * (hover, drag) and damped toward here, so the 3D object reacts to the same
   * gesture as its hit target without the two needing to share a spring. */
  lift: MotionValue<number>;
}

interface Origin {
  x: number;
  z: number;
}

/**
 * M23 §B: the desk's 3D depth layer, registered into the one shared canvas
 * (`scene3d/Scene3D.tsx`) by `DeskCanvas.tsx`. Renders the same `Book3D`
 * asset §A built, laid flat on a surface seen from above through a real
 * perspective camera — see `deskDepthMath.ts` for the camera's construction,
 * for why its 1:1 desk plane is what keeps drag/drop hit-testing exact, and
 * for the three defects in the faked-tilt version this replaced.
 *
 * This component only ever *reads* book position (via the live `x`/`y` motion
 * values `DeskCanvas.tsx` owns) — it never writes back to the desk's layout
 * state, so no camera or material change here can re-lay-out the desk.
 */
export function DeskScene3D({
  books,
  deskRef,
  turntable,
  notepad,
}: {
  books: DeskBookPlacement[];
  deskRef: RefObject<HTMLElement>;
  /** M23 §C. Optional so the desk's scene stays renderable without it — the
   * turntable is an object standing on this surface, not part of it. */
  turntable?: Turntable3DProps;
  /** M49 §E: the legal pad. Optional for the same reason. */
  notepad?: Notepad3DProps;
}) {
  const originRef = useRef<Origin>({ x: 0, z: 0 });

  useFrame(() => {
    const rect = deskRef.current?.getBoundingClientRect();
    if (rect) {
      originRef.current.x = rect.left;
      originRef.current.z = rect.top;
    }
  });

  const zOrders = useMemo(() => books.map((b) => b.zOrder), [books]);
  return (
    <>
      <DeskCameraRig />
      <DeskRoom deskRef={deskRef} originRef={originRef} />
      <DeskSurface deskRef={deskRef} originRef={originRef} />
      {turntable && <Turntable3D {...turntable} />}
      {notepad && <Notepad3D {...notepad} />}
      {books.map((book) => (
        <DeskBook3D
          key={book.resourceId}
          book={book}
          originRef={originRef}
          elevation={BOOK_BASE_ELEVATION + stackElevation(book.zOrder, zOrders, STACK_STEP)}
        />
      ))}
    </>
  );
}

/**
 * A perspective camera hung straight above the viewport's centre, refitted
 * every frame, whose field of view is chosen so the desk plane (`y = 0`) maps
 * to viewport pixels 1:1 — `deskDepthMath.ts`'s `deskCameraFrame` does the
 * arithmetic and carries the derivation, and `scene3d/CameraRig.tsx` owns the
 * R3F plumbing every surface's camera needs identically.
 *
 * Anchored to the **viewport**, not to the desk element: scrolling a desk
 * taller than the window then slides the surface under a fixed eye, exactly
 * as moving a page around under a desk lamp would, rather than dragging the
 * whole point of view along with it.
 *
 * ⚠️ The frame comes from `deskViewFrame`, which the opening borrows verbatim
 * when it continues a book off the Desk (M23 §E) — one function, so the two
 * can't drift and the book can't jump on the overlay's first frame.
 */
function DeskCameraRig() {
  return <CameraRig fit={deskViewFrame} up={DESK_CAMERA_UP} />;
}

/**
 * M49 §C: the room the desk stands in — a floor `FLOOR_DEPTH` px below the
 * desk, the desk's own soft shadow on it, and a falloff toward the edges of
 * the view. Before this, the page's plain background showed around the desk
 * and the canvas drew nothing there.
 *
 * ⚠️ The floor is further from the camera than the desk, so settled decision
 * 14b's 1:1 mapping doesn't hold for it: it is sized with `depthPlaneRect`
 * to reach the viewport's edges, and centred under the camera rather than
 * under the desk. It is never a hit target.
 *
 * The floor's boards scroll with the desk (the whole room moves under a fixed
 * eye, `DeskCameraRig`); the falloff doesn't, because it belongs to the view.
 *
 * The desk's shadow on the floor is a soft rectangle, not a shadow-map
 * shadow: a desk-sized caster would need the key light's frustum to cover the
 * floor as well as the desk, which spends the map's resolution on a shadow
 * whose whole job is to be soft. It is thrown along the key light's own
 * direction (`floorShadowOffset`), so it agrees with every book's cast shadow.
 */
function DeskRoom({ deskRef, originRef }: { deskRef: RefObject<HTMLElement>; originRef: MutableRefObject<Origin> }) {
  const floorRef = useRef<Mesh>(null!);
  const vignetteRef = useRef<Mesh>(null!);
  const shadowRef = useRef<Mesh>(null!);
  const colors = useDeskThemeColors();

  const floorMaterial = useMemo(() => new MeshStandardMaterial({ roughness: 0.7, metalness: 0 }), []);
  const vignetteMaterial = useMemo(
    () => new MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false }),
    [],
  );
  const shadowMaterial = useMemo(() => makeSoftShadowMaterial(DESK_FLOOR_SHADOW_OPACITY), []);

  useEffect(() => {
    const texture = makeFloorTexture({ floor: colors.floor, grain: colors.floorGrain, seam: colors.floorSeam });
    if (texture) {
      floorMaterial.color.set("#ffffff");
      floorMaterial.map = texture;
    } else {
      floorMaterial.color.set(colors.floor);
      floorMaterial.map = null;
    }
    floorMaterial.needsUpdate = true;
    return () => texture?.dispose();
  }, [colors, floorMaterial]);

  useEffect(() => {
    const texture = makeVignetteTexture();
    // The mask is black-on-clear; used as the colour map of a black material
    // its alpha is what shows.
    vignetteMaterial.map = texture;
    vignetteMaterial.needsUpdate = true;
    return () => texture?.dispose();
  }, [vignetteMaterial]);

  useEffect(() => {
    shadowRef.current.onBeforeRender = () => syncSoftShadowOpacity(shadowMaterial);
    return () => {
      floorMaterial.dispose();
      vignetteMaterial.dispose();
      shadowMaterial.dispose();
    };
  }, [floorMaterial, vignetteMaterial, shadowMaterial]);

  useFrame((state) => {
    const { width, height } = state.size;
    const plane = depthPlaneRect(width, height, FLOOR_DEPTH);

    floorRef.current.scale.set(plane.width, plane.height, 1);
    floorRef.current.position.set(plane.centerX, -FLOOR_DEPTH, plane.centerZ);
    vignetteRef.current.scale.set(plane.width, plane.height, 1);
    vignetteRef.current.position.set(plane.centerX, -FLOOR_DEPTH + 0.5, plane.centerZ);

    const map = floorMaterial.map;
    if (map) {
      map.repeat.set(plane.width / FLOOR_TILE_WIDTH, plane.height / FLOOR_TILE_HEIGHT);
      // Anchored to the desk rather than to the plane, so the boards move
      // with the desk as the page scrolls. The plane's UV v runs up the
      // screen (the plane is laid flat facing the camera), hence the sign.
      map.offset.set(
        (plane.centerX - plane.width / 2 - originRef.current.x) / FLOOR_TILE_WIDTH,
        (originRef.current.z - (plane.centerZ + plane.height / 2)) / FLOOR_TILE_HEIGHT,
      );
    }

    const rect = deskRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      shadowRef.current.visible = false;
      return;
    }
    shadowRef.current.visible = true;
    const offset = floorShadowOffset(width, height, FLOOR_DEPTH);
    applySoftShadowShape(shadowRef.current, shadowMaterial, {
      width: rect.width,
      height: rect.height,
      blur: DESK_FLOOR_SHADOW_BLUR,
      radius: 12,
    });
    shadowRef.current.position.set(
      originRef.current.x + rect.width / 2 + offset.x,
      -FLOOR_DEPTH + 0.25,
      originRef.current.z + rect.height / 2 + offset.z,
    );
  });

  return (
    <>
      <mesh ref={floorRef} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1, 1]} />
        <primitive object={floorMaterial} attach="material" />
      </mesh>
      <mesh ref={shadowRef} rotation={[-Math.PI / 2, 0, 0]} geometry={SOFT_SHADOW_GEOMETRY} renderOrder={1}>
        <primitive object={shadowMaterial} attach="material" />
      </mesh>
      <mesh ref={vignetteRef} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[1, 1]} />
        <primitive object={vignetteMaterial} attach="material" />
      </mesh>
    </>
  );
}

/**
 * The desk's own surface and its raised edge — TASKS.md M23 §B's "a desk that
 * looks like a desk". Sized and positioned from the same container rect every
 * frame as the books above it, so it always exactly covers the desk's real
 * (possibly taller-than-viewport, scrollable) extent rather than just
 * whatever's currently on screen.
 *
 * The surface sits at `y = 0`, which is the plane `DeskCameraRig` maps 1:1 to
 * the viewport: the desk is the one thing in the scene guaranteed to land
 * exactly on its DOM footprint, and everything else gets its depth by
 * standing on it.
 */
function DeskSurface({ deskRef, originRef }: { deskRef: RefObject<HTMLElement>; originRef: MutableRefObject<Origin> }) {
  const planeRef = useRef<Mesh>(null!);
  const mouldingRef = useRef<Mesh>(null!);
  const shadowSignatureRef = useRef("");
  const mouldingSizeRef = useRef("");
  const colors = useDeskThemeColors();

  const surfaceMaterial = useMemo(() => new MeshStandardMaterial({ roughness: 0.82, metalness: 0 }), []);
  // M49 §D: the moulding is its own piece of wood, grain running along the
  // rail (its UVs, `deskMoulding.ts`), a little more polished than the board.
  const mouldingMaterial = useMemo(() => new MeshStandardMaterial({ roughness: 0.6, metalness: 0 }), []);
  const mouldingGeometry = useMemo(() => new BufferGeometry(), []);

  const boardRef = useWood(surfaceMaterial, "board", { surface: colors.surface, grain: colors.grain, seam: colors.seam }, 0.82);
  // Tiling is baked into the moulding's UVs (world px), so nothing per frame.
  useWood(mouldingMaterial, "rail", { surface: colors.rim, grain: colors.rimGrain, seam: colors.rimGrain }, 0.6);

  useEffect(() => {
    return () => {
      surfaceMaterial.dispose();
      mouldingMaterial.dispose();
      mouldingGeometry.dispose();
      setShadowFocus(null);
    };
  }, [surfaceMaterial, mouldingMaterial, mouldingGeometry]);

  useFrame((state) => {
    const rect = deskRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const width = rect.width;
    const height = rect.height;

    // M49 §C: the key light's shadows are only wanted on the desk. Its
    // left/right edges, and the whole height of the view: the vertical extent
    // changes as the page scrolls, and a frustum that resized with every
    // scroll step would make shadow edges crawl.
    setShadowFocus({ left: rect.left, right: rect.right, top: 0, bottom: state.size.height });
    // The rim is a caster, and it moves whenever the desk does.
    const signature = `${rect.left},${rect.top},${width},${height}`;
    if (signature !== shadowSignatureRef.current) {
      shadowSignatureRef.current = signature;
      requestShadowUpdate(state.gl);
    }
    const centerX = originRef.current.x + width / 2;
    const centerZ = originRef.current.z + height / 2;

    const plane = planeRef.current;
    plane.scale.set(width, height, 1);
    plane.position.set(centerX, 0, centerZ);
    // Repeat in world px, not in plane-local UVs — otherwise the grain
    // stretches with the window instead of the desk simply showing more of
    // the same board. Anchored to the desk's **top** edge (the plane's v runs
    // up the screen, so v = 1 is the top): dragging the bottom edge then
    // reveals more boards below instead of sliding every seam up the desk.
    const repeatY = height / GRAIN_TILE_HEIGHT;
    setWoodTiling(boardRef.current, width / GRAIN_TILE_WIDTH, repeatY, 0, -(repeatY % 1));

    // M49 §D: the moulding, rebuilt only when the desk changes size (a window
    // resize, or the bottom edge being dragged) — a few hundred vertices.
    // Built in desk-local px, so a scroll only moves the mesh.
    const size = `${width}x${height}`;
    if (size !== mouldingSizeRef.current) {
      mouldingSizeRef.current = size;
      const buffers = buildMoulding(width, height);
      mouldingGeometry.setAttribute("position", new BufferAttribute(buffers.positions, 3));
      mouldingGeometry.setAttribute("normal", new BufferAttribute(buffers.normals, 3));
      mouldingGeometry.setAttribute("uv", new BufferAttribute(buffers.uvs, 2));
      mouldingGeometry.setIndex(new BufferAttribute(buffers.indices, 1));
      mouldingGeometry.computeBoundingSphere();
    }
    mouldingRef.current.position.set(originRef.current.x, 0, originRef.current.z);
  });

  return (
    <>
      <mesh ref={planeRef} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1, 1]} />
        <primitive object={surfaceMaterial} attach="material" />
      </mesh>
      {/* M49 §D: one ogee moulding swept round the desk with mitred corners
          (`deskMoulding.ts`), replacing the four flat boxes. Inside the desk's
          rect, so the rect is the whole piece of furniture and the moulding's
          inner foot is exactly where `deskBounds.ts` stops a book. */}
      <mesh ref={mouldingRef} geometry={mouldingGeometry} receiveShadow castShadow>
        <primitive object={mouldingMaterial} attach="material" />
      </mesh>
    </>
  );
}

/**
 * One book, resting on the desk and followed live off the DOM `BookObject`'s
 * own motion values so it moves in step with an in-progress drag rather than
 * jumping once the drag commits (TASKS.md: "smoothly animated, not stepped").
 *
 * The group's origin is the centre of the book's **footprint** — the face
 * touching the desk — because that footprint is what the perspective camera
 * maps 1:1 onto the DOM hit target (`deskDepthMath.ts`). Everything that gives
 * the book its depth stands above that origin, so no amount of thickness or
 * hover lift can move the object away from the rect you can actually grab.
 */
function DeskBook3D({
  book,
  originRef,
  elevation,
}: {
  book: DeskBookPlacement;
  originRef: MutableRefObject<Origin>;
  elevation: number;
}) {
  const groupRef = useRef<Group>(null!);
  const contactRef = useRef<Mesh>(null!);
  const liftRef = useRef(0);
  const shadowSignatureRef = useRef("");
  const contactLiftRef = useRef<number | null>(null);
  const thickness = useMemo(() => bookThickness(book.resourceId), [book.resourceId]);
  const contactMaterial = useMemo(() => makeSoftShadowMaterial(CONTACT_OPACITY), []);
  const gl = useThree((state) => state.gl);

  // The book the opening (or the put-down) has taken off this desk is hidden,
  // not unmounted: the room keeps rendering under the travelling book, and
  // this copy must vanish in the very frame that one first draws and come back
  // in the frame it leaves (M59, `departedBook.ts`). A remount would cost
  // that frame.
  useDepartedVisibility(book.resourceId, (visible) => {
    groupRef.current.visible = visible;
    contactRef.current.visible = visible;
    requestShadowUpdate(gl);
  });

  useEffect(() => {
    contactRef.current.onBeforeRender = () => syncSoftShadowOpacity(contactMaterial);
    return () => {
      contactMaterial.dispose();
      // Its shadow goes with it.
      requestShadowUpdate(gl);
    };
  }, [contactMaterial, gl]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    const worldX = originRef.current.x + book.x.get() + BOOK_WIDTH / 2;
    const worldZ = originRef.current.z + book.y.get() + BOOK_HEIGHT / 2;

    // Clamped: a backgrounded tab resumes with a delta of whole seconds, and
    // an unclamped damp over that snaps rather than settles.
    const targetLift = book.lift.get();
    liftRef.current = MathUtils.damp(liftRef.current, targetLift, LIFT_LAMBDA, Math.min(delta, 0.05));
    if (Math.abs(liftRef.current - targetLift) < LIFT_EPSILON) liftRef.current = targetLift;

    group.position.set(worldX, elevation + liftRef.current, worldZ);
    group.quaternion.identity();
    // Lay the book flat (its local +z, the cover's outward normal, becomes
    // world +y), then yaw it about the world vertical. Negated because the
    // stored rotation is a CSS `rotate()` — positive is *clockwise* on screen,
    // where a positive rotation about +Y is counter-clockwise seen from above.
    // The two disagreeing is a silent bug: the 3D book and its DOM hit target
    // sit at mirrored angles, worst at the corners where the rect is widest.
    group.rotateX(-Math.PI / 2);
    group.rotateOnWorldAxis(UP, MathUtils.degToRad(-book.rotationDeg));

    // M49 §C: the shadow map is only redrawn when something moved.
    const signature = `${worldX},${worldZ},${elevation + liftRef.current},${book.rotationDeg}`;
    if (signature !== shadowSignatureRef.current) {
      shadowSignatureRef.current = signature;
      requestShadowUpdate(state.gl);
    }

    // The contact shadow: what makes a book look like it rests on the desk
    // (the cast shadow only gives the light a direction). It softens, fades
    // and slides away along the light as the book lifts, the way the cast
    // shadow does.
    const contact = contactRef.current;
    const liftAmount = Math.min(1, liftRef.current / BOOK_DRAG_LIFT);
    const drift = floorShadowOffset(state.size.width, state.size.height, liftRef.current);
    contact.position.set(worldX + drift.x, 0.1, worldZ + drift.z);
    contact.rotation.set(-Math.PI / 2, 0, MathUtils.degToRad(-book.rotationDeg));
    if (contactLiftRef.current !== liftRef.current) {
      contactLiftRef.current = liftRef.current;
      applySoftShadowShape(contact, contactMaterial, {
        width: BOOK_WIDTH - CONTACT_INSET * 2,
        height: BOOK_HEIGHT - CONTACT_INSET * 2,
        blur: MathUtils.lerp(CONTACT_BLUR, CONTACT_BLUR_LIFTED, liftAmount),
        radius: 4,
      });
      // Written only when the lift changes, so a layer fade (which writes
      // opacity every frame of its own) isn't fought on every frame.
      contactMaterial.opacity = MathUtils.lerp(CONTACT_OPACITY, CONTACT_OPACITY_LIFTED, liftAmount);
    }
  });

  return (
    <>
      <mesh ref={contactRef} geometry={SOFT_SHADOW_GEOMETRY}>
        <primitive object={contactMaterial} attach="material" />
      </mesh>
      <group ref={groupRef}>
        {/* Local-space offset, so it yaws with the book: back half a cover width
            to centre the spine-at-x=0 asset on the group, and up half a
            thickness so the book's underside — not its middle — rests at y = 0.
            Book3D is centred on its own z (see its docstring); skipping this
            buries half the book under the desk, which is what read as "the
            books are cut off" in the faked-tilt version. */}
        <group position={[-BOOK_WIDTH / 2, 0, thickness / 2]}>
          <Book3D
            resourceId={book.resourceId}
            title={book.title}
            width={BOOK_WIDTH}
            height={BOOK_HEIGHT}
            thickness={thickness}
          />
        </group>
      </group>
    </>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { motion, motionValue, type MotionValue } from "motion/react";
import type { CursorStyleChoice, ResourceSummary, ShelfState } from "@marginalia/shared";
import { useScene3DAvailable, useScene3DLayer } from "../scene3d/Scene3D.js";
import { BookObject } from "./BookObject.js";
import { Notepad } from "./Notepad.js";
import { CursorTrail } from "./CursorTrail.js";
import { ListeningTool } from "./ListeningTool.js";
import { useDeskParallax } from "./useDeskParallax.js";
import { defaultShelfState } from "./shelfDefaults.js";
import { DeskScene3D, type DeskBookPlacement } from "./DeskScene3D.js";
import { isOverPlatter } from "./turntableMath.js";
import {
  clampToDesk,
  deskDragBounds,
  deskRequestedHeight,
  legacyDeskHeight,
  lowestBookBottom,
  type DeskSize,
} from "./deskBounds.js";
import { DeskResizeHandle } from "./DeskResizeHandle.js";
import styles from "./DeskCanvas.module.css";
import { useHostCapabilities } from "../app/hostCapabilities.js";

const DESK_LAYER_OPTIONS = { manualShadows: true } as const;

interface DeskCanvasProps {
  resources: ResourceSummary[];
  reducedMotion: boolean;
  cursorStyle: CursorStyleChoice;
  cursorTrailEnabled: boolean;
  publishingId: string | null;
  onPublish: (resourceId: string) => void;
  onDelete: (resourceId: string) => void;
  onToast: (toast: { message: string; tone: "success" | "error" }) => void;
  /** M22 "the desk tool": while engaged, a plain click on a book opens it
   * listening instead of reading. */
  listeningEngaged: boolean;
  onToggleListening: () => void;
  /** M49 §B: the height the reader gave the desk with its bottom-edge
   * handle, or 0 if they never have. */
  savedDeskHeight: number;
  onDeskHeightChange: (height: number) => void;
}

/**
 * The Desk's freeform workspace (DESIGN.md "Room 1"): books as
 * cover-forward draggable objects on a tiltable surface, plus the notepad
 * and the ambient cursor trail. Position/z-order live in React state,
 * seeded from persisted `shelf` values (or a deterministic default for a
 * book that's never been arranged) and written back on drag end.
 */
export function DeskCanvas({
  resources,
  reducedMotion,
  cursorStyle,
  cursorTrailEnabled,
  publishingId,
  onPublish,
  onDelete,
  onToast,
  listeningEngaged,
  onToggleListening,
  savedDeskHeight,
  onDeskHeightChange,
}: DeskCanvasProps) {
  const host = useHostCapabilities();
  const containerRef = useRef<HTMLDivElement>(null);
  const tiltLayerRef = useRef<HTMLDivElement>(null);
  const turntableRef = useRef<HTMLButtonElement>(null);
  // M49 §E: the notepad's footprint, binding and textarea, read by the 3D pad.
  const notepadAnchorRef = useRef<HTMLDivElement>(null);
  const notepadBindingRef = useRef<HTMLDivElement>(null);
  const notepadTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [positions, setPositions] = useState<Record<string, ShelfState>>({});
  // M23 §C: a book is currently over the turntable. Owned here rather than in
  // `BookObject` because the *desk* knows what its drop targets are — a book
  // only ever reports where it is.
  const [dropOnTurntable, setDropOnTurntable] = useState(false);
  const zCounter = useRef(0);
  const show3D = useScene3DAvailable();
  // ⚠️ The ambient CSS parallax is a *2D* effect on this DOM subtree, and the
  // 3D camera does not share it. Left on alongside 3D it rotates every book's
  // real hit target a degree or two away from the object drawn for it — small
  // at rest, worst at the corners, and exactly the DOM/3D disagreement the
  // 1:1 desk plane exists to prevent. The 3D presentation earns its depth from
  // the camera instead, so the tilt is the 2D presentation's alone.
  const { rotateX, rotateY, onPointerMove, onPointerLeave } = useDeskParallax(!reducedMotion && !show3D);

  // M23 §B: one motion-value bundle per book, owned here rather than inside
  // `BookObject` so the desk's 3D depth layer (`DeskScene3D.tsx`) can read the
  // same live values every frame and follow an in-progress drag — if each
  // `BookObject` kept its own via `useMotionValue`, the 3D layer would have no
  // way to see a drag before it commits to `positions` state. `lift` carries
  // the hover/drag gesture the same way: the DOM owns the gesture, the 3D
  // object owns how it looks.
  const motionValues = useRef(
    new Map<string, { x: MotionValue<number>; y: MotionValue<number>; lift: MotionValue<number> }>(),
  ).current;

  // M49 §B: the desk's own measured size, which is what the rim bounds are
  // measured against — the laid-out element, not the requested height, since
  // CSS adds the viewport minimum on top of that.
  const [deskSize, setDeskSize] = useState<DeskSize | null>(null);
  useEffect(() => {
    const el = tiltLayerRef.current;
    if (!el) return;
    const measure = () =>
      setDeskSize((prev) =>
        prev && prev.width === el.clientWidth && prev.height === el.clientHeight
          ? prev
          : { width: el.clientWidth, height: el.clientHeight },
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Books that have a stored position — from the server, or from a drag this
  // session (the resource list isn't refetched after a drag, so its `shelf`
  // alone would go on calling a just-placed book unplaced).
  const [placedThisSession, setPlacedThisSession] = useState<ReadonlySet<string>>(() => new Set());

  // The height the handle is being dragged to, ahead of the saved setting
  // catching up with it.
  const [liveDeskHeight, setLiveDeskHeight] = useState<number | null>(null);
  // Taken once, when the library first arrives — see `legacyDeskHeight`.
  const [legacyHeight, setLegacyHeight] = useState<number | null>(null);
  useEffect(() => {
    if (legacyHeight !== null || resources.length === 0) return;
    setLegacyHeight(legacyDeskHeight(resources.flatMap((r) => (r.shelf ? [r.shelf.y] : []))));
  }, [resources, legacyHeight]);
  const deskHeight = liveDeskHeight ?? (savedDeskHeight > 0 ? savedDeskHeight : (legacyHeight ?? 0));

  // Books are absolutely positioned, so they never contribute to the
  // surface's natural height — without this, a default layout with more rows
  // than a viewport would silently clip under the surface's
  // `overflow: hidden` instead of growing so the page can scroll to them
  // (TASKS.md M20.7). Since M49 the reader sets the height with the bottom
  // edge instead; see `deskRequestedHeight` for how the two combine. Fed to
  // DeskCanvas.module.css as `--desk-content-height`.
  const contentHeight = useMemo(() => {
    const defaultPlaced: number[] = [];
    const placed: { y: number; rotationDeg: number }[] = [];
    for (const resource of resources) {
      const position = positions[resource.id];
      if (!position) continue;
      if (resource.shelf || placedThisSession.has(resource.id)) {
        placed.push({ y: position.y, rotationDeg: position.rotation });
      } else {
        defaultPlaced.push(position.y);
      }
    }
    return deskRequestedHeight({ savedHeight: deskHeight, defaultPlaced, placed });
  }, [resources, positions, placedThisSession, deskHeight]);

  useEffect(() => {
    setPositions((prev) => {
      const next = { ...prev };
      resources.forEach((resource, index) => {
        if (!next[resource.id]) {
          next[resource.id] = resource.shelf ?? defaultShelfState(resource.id, index);
        }
      });
      for (const id of Object.keys(next)) {
        if (!resources.some((r) => r.id === id)) delete next[id];
      }
      return next;
    });
    const maxZ = resources.reduce((max, resource, index) => {
      const z = (resource.shelf ?? defaultShelfState(resource.id, index)).zOrder;
      return Math.max(max, z);
    }, 0);
    zCounter.current = Math.max(zCounter.current, maxZ);

    // Keep the motion-value map in step with the resource list — a plain
    // side effect, not folded into the `setPositions` updater above, since
    // that updater must stay pure (React may invoke it more than once).
    const activeIds = new Set(resources.map((r) => r.id));
    resources.forEach((resource, index) => {
      if (motionValues.has(resource.id)) return;
      const seed = resource.shelf ?? defaultShelfState(resource.id, index);
      motionValues.set(resource.id, { x: motionValue(seed.x), y: motionValue(seed.y), lift: motionValue(0) });
    });
    for (const id of motionValues.keys()) {
      if (!activeIds.has(id)) motionValues.delete(id);
    }
  }, [resources, motionValues]);

  function bringToFront(resourceId: string): number {
    zCounter.current += 1;
    const z = zCounter.current;
    setPositions((prev) => ({
      ...prev,
      [resourceId]: { ...prev[resourceId], zOrder: z },
    }));
    return z;
  }

  function persistPosition(resourceId: string, next: ShelfState) {
    setPositions((prev) => ({ ...prev, [resourceId]: next }));
    setPlacedThisSession((prev) => (prev.has(resourceId) ? prev : new Set(prev).add(resourceId)));
    fetch(`/api/resources/${resourceId}/shelf`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    }).catch(() => {
      // best-effort — the next reload falls back to the deterministic default
    });
  }

  /** Is a book's cover, right now, over the turntable's platter? */
  const overTurntable = useCallback((coverRect: DOMRect | null): boolean => {
    const tool = turntableRef.current?.getBoundingClientRect();
    return !!coverRect && !!tool && isOverPlatter(coverRect, tool);
  }, []);

  const handleDragOver = useCallback(
    (coverRect: DOMRect | null) => {
      // Called on every frame of a drag, so it must not re-render on every
      // frame of a drag.
      const over = overTurntable(coverRect);
      setDropOnTurntable((prev) => (prev === over ? prev : over));
    },
    [overTurntable],
  );

  const handleDrop = useCallback(
    (coverRect: DOMRect) => {
      setDropOnTurntable(false);
      return overTurntable(coverRect);
    },
    [overTurntable],
  );

  // M49 §B: where each book is *drawn* — its stored position clamped inside
  // the rim. Written to the motion values the DOM hit target and the 3D book
  // both read, and never to the store: a position saved on a wider window (or
  // before M49) stays as saved until the reader moves that book, so widening
  // the window again restores the arrangement. Re-applied only when a stored
  // position or the desk's size actually changes — `positions` also changes on
  // bring-to-front, mid-drag, and re-applying then would yank the book back
  // under the pointer.
  const dragging = useRef(new Set<string>()).current;
  const applied = useRef(new Map<string, string>()).current;
  useEffect(() => {
    if (!deskSize) return;
    for (const [id, position] of Object.entries(positions)) {
      const values = motionValues.get(id);
      if (!values || dragging.has(id)) continue;
      const key = `${position.x},${position.y},${position.rotation},${deskSize.width},${deskSize.height}`;
      if (applied.get(id) === key) continue;
      applied.set(id, key);
      const shown = clampToDesk(position, position.rotation, deskSize);
      values.x.set(shown.x);
      values.y.set(shown.y);
    }
  }, [positions, deskSize, motionValues, dragging, applied]);

  const handleDragActive = useCallback(
    (resourceId: string, active: boolean) => {
      if (active) dragging.add(resourceId);
      else dragging.delete(resourceId);
    },
    [dragging],
  );

  // The rail can't be pulled up past the lowest book as it is drawn.
  const minDeskHeight = useMemo(() => {
    if (!deskSize) return 0;
    return lowestBookBottom(
      Object.values(positions).map((position) => ({
        y: clampToDesk(position, position.rotation, deskSize).y,
        rotationDeg: position.rotation,
      })),
    );
  }, [positions, deskSize]);

  const handleDeskHeightCommit = useCallback(
    (height: number) => {
      setLiveDeskHeight(height);
      onDeskHeightChange(height);
    },
    [onDeskHeightChange],
  );
  // Hand back to the saved value once it has caught up.
  useEffect(() => {
    if (liveDeskHeight !== null && savedDeskHeight === liveDeskHeight) setLiveDeskHeight(null);
  }, [liveDeskHeight, savedDeskHeight]);

  const deskBooks: DeskBookPlacement[] = useMemo(
    () =>
      resources.flatMap((resource) => {
        const position = positions[resource.id];
        const values = motionValues.get(resource.id);
        if (!position || !values) return [];
        return [
          {
            resourceId: resource.id,
            title: resource.title,
            rotationDeg: position.rotation,
            zOrder: position.zOrder,
            ...values,
          },
        ];
      }),
    [resources, positions, motionValues],
  );
  const deskSceneNode = useMemo(
    () => (
      <DeskScene3D
        books={deskBooks}
        deskRef={tiltLayerRef}
        // IPAD.md §3.4: no audio on this host, so no listening tool to drop a book on.
        turntable={host?.audio ? { toolRef: turntableRef, engaged: listeningEngaged, dropActive: dropOnTurntable } : undefined}
        notepad={{ anchorRef: notepadAnchorRef, bindingRef: notepadBindingRef, textareaRef: notepadTextareaRef }}
      />
    ),
    [deskBooks, listeningEngaged, dropOnTurntable, host?.audio],
  );
  // M49 §C: every caster on the Desk reports its own movement, so the shadow
  // map is redrawn only on frames where something moved.
  useScene3DLayer("desk", deskSceneNode, DESK_LAYER_OPTIONS);

  return (
    <motion.div
      ref={containerRef}
      className={[styles.surface, cursorStyle === "system" ? styles.systemCursor : "", show3D ? styles.surfaceIs3D : ""]
        .filter(Boolean)
        .join(" ")}
      style={{ rotateX, rotateY, "--desk-content-height": `${contentHeight}px` } as CSSProperties}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      {!show3D && <div className={styles.grain} aria-hidden="true" />}
      <div className={styles.tiltLayer} ref={tiltLayerRef}>
        {resources.map((resource) => {
          const position = positions[resource.id];
          const values = motionValues.get(resource.id);
          if (!position || !values) return null;
          return (
            <BookObject
              key={resource.id}
              resource={resource}
              position={position}
              x={values.x}
              y={values.y}
              lift={values.lift}
              reducedMotion={reducedMotion}
              cursorStyle={cursorStyle}
              onBringToFront={bringToFront}
              onPositionChange={persistPosition}
              onPublish={onPublish}
              onDelete={onDelete}
              publishing={publishingId === resource.id}
              listeningEngaged={listeningEngaged}
              show3D={show3D}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              bounds={deskSize ? deskDragBounds(position.rotation, deskSize) : null}
              onDragActive={handleDragActive}
            />
          );
        })}
        <Notepad
          onToast={onToast}
          show3D={show3D}
          anchorRef={notepadAnchorRef}
          bindingRef={notepadBindingRef}
          textareaRef={notepadTextareaRef}
        />
        {host?.audio && (
          <ListeningTool
            toolRef={turntableRef}
            engaged={listeningEngaged}
            onToggle={onToggleListening}
            show3D={show3D}
            dropActive={dropOnTurntable}
          />
        )}
      </div>
      {deskSize && (
        <DeskResizeHandle
          height={deskSize.height}
          minHeight={minDeskHeight}
          onPreview={setLiveDeskHeight}
          onCommit={handleDeskHeightCommit}
        />
      )}
      <CursorTrail containerRef={containerRef} enabled={cursorTrailEnabled && !reducedMotion} />
    </motion.div>
  );
}

import { useLayoutEffect, useRef } from "react";

/**
 * Which book has left its surface and is currently being drawn by the opening
 * or the put-down instead (M23 §E; made frame-exact in M59).
 *
 * ## Why a store and not a prop
 *
 * The Desk and the shelf keep rendering *after their room has unmounted* while
 * the opening holds their layer on the canvas (`Scene3D.tsx`'s
 * `useScene3DHold`) — that is what keeps the room underneath the travelling
 * book. Nothing above those components can re-render them any more: their
 * props were fixed at the moment their room went away. So the one thing that
 * still has to change about them — *the clicked book is no longer here, the
 * opening has it* — has to arrive from the side, through a subscription they
 * own themselves.
 *
 * Without it the book is drawn twice: once flying out of the desk, once still
 * lying on it.
 *
 * ## M59: one state change, in the frame that draws
 *
 * Settled decision 14: "object permanence is a property of the handoff, not of
 * the animation." Before M59 the handoff was two state changes in two
 * reconcilers. The opening set this store from a DOM `useEffect`. The Desk
 * then *unmounted* its copy through a `useSyncExternalStore` re-render in the
 * canvas's own React root. Neither was tied to the frame in which the opening
 * first drew, so whichever landed first decided whether a frame showed both
 * copies or neither. Showing the copy again was a remount, which is a frame or
 * more with nothing there.
 *
 * Now:
 * - **A surface's copy is hidden, never unmounted.** `useDepartedVisibility`
 *   writes `visible` on the surface's own three.js objects from a synchronous
 *   listener. A listener that runs inside a frame callback has written before
 *   that frame's `gl.render`, whatever order the frame callbacks ran in.
 * - **The thing that draws the book claims it.** `BookOpening3D` claims from
 *   inside its first `useFrame`, the frame its own copy is first rendered, and
 *   releases in a layout-effect cleanup, which runs in the same commit that
 *   takes its copy out of the scene (`useDepartureClaim`).
 * - **More than one claim can hold a book.** The put-down hides the Desk's copy
 *   from the moment it starts, because its 2D bridge picture already *is* the
 *   book (`BookClosing.tsx`). Its own claim ends when the put-down does, a few
 *   frames before the canvas takes the closing book away. The book shows again
 *   only when the last claim goes, which is the frame its 3D copy leaves.
 */
const claims = new Map<string, number>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

/** Is `resourceId` held by anything that is drawing it elsewhere? */
export function isBookDeparted(resourceId: string): boolean {
  return (claims.get(resourceId) ?? 0) > 0;
}

/**
 * Takes `resourceId` off its surface until the returned release is called.
 * Release is idempotent. Listeners run synchronously, so a claim made inside a
 * frame callback hides the surface's copy before that frame renders.
 */
export function claimDeparture(resourceId: string): () => void {
  claims.set(resourceId, (claims.get(resourceId) ?? 0) + 1);
  notify();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = (claims.get(resourceId) ?? 1) - 1;
    if (next > 0) claims.set(resourceId, next);
    else claims.delete(resourceId);
    notify();
  };
}

/**
 * For a surface's copy of a book: calls `apply(visible)` now and every time the
 * book's departure changes. `apply` writes three.js state directly. It must
 * not set React state, because that would bring back the commit lag this
 * exists to remove.
 */
export function useDepartedVisibility(resourceId: string, apply: (visible: boolean) => void): void {
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useLayoutEffect(() => {
    let last: boolean | null = null;
    const update = () => {
      const visible = !isBookDeparted(resourceId);
      if (visible === last) return;
      last = visible;
      applyRef.current(visible);
    };
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, [resourceId]);
}

/**
 * For the component that draws a departed book: call `claimOnFrame()` from
 * inside its `useFrame`. The first call claims the book. The claim is released
 * when the component unmounts, in the layout phase of the commit that removes
 * its objects from the scene.
 */
export function useDepartureClaim(resourceId: string): () => void {
  const releaseRef = useRef<(() => void) | null>(null);
  useLayoutEffect(
    () => () => {
      releaseRef.current?.();
      releaseRef.current = null;
    },
    [resourceId],
  );
  return () => {
    releaseRef.current ??= claimDeparture(resourceId);
  };
}

/** Testing seam. */
export function resetDeparturesForTest(): void {
  claims.clear();
  notify();
}

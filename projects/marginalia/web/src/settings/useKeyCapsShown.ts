import { useEffect, useState } from "react";

/**
 * Whether keycap hints should show at all (M56). No web API reports a hardware
 * keyboard, so the rule is two observable facts:
 *
 * - **No coarse pointer anywhere** — `(any-pointer: coarse)` is false. That is
 *   the desktop, and keycaps show there exactly as they always have.
 * - **A physical keydown outside a text field has been seen this session.** A
 *   soft keyboard's keydowns only ever fire inside the field it was raised
 *   for, so they never count; one press on an iPad's attached keyboard brings
 *   every keycap in, and they stay for the rest of the session.
 *
 * `(any-pointer)` rather than `(pointer)` for the reason `useCoarsePointer`
 * gives: a touchscreen laptop with a mouse is still a touch device. It errs
 * towards hiding, and its own keyboard brings the keycaps back on the first
 * shortcut pressed.
 */
export function useKeyCapsShown(): boolean {
  const [shown, setShown] = useState(currentlyShown);
  useEffect(() => {
    ensureListening();
    const update = () => setShown(currentlyShown());
    update();
    listeners.add(update);
    const mql = typeof matchMedia === "function" ? matchMedia(COARSE) : null;
    mql?.addEventListener("change", update);
    return () => {
      listeners.delete(update);
      mql?.removeEventListener("change", update);
    };
  }, []);
  return shown;
}

/**
 * Report a keydown from a document the window listener can't see — the
 * reading pane's section `<iframe>` is its own document, and a keypress inside
 * it never reaches `window` (ReaderView forwards its shortcuts the same way).
 */
export function noteKeydown(event: KeyboardEvent): void {
  if (keyboardSeen || isTypingTarget(event.target)) return;
  keyboardSeen = true;
  for (const listener of listeners) listener();
}

const COARSE = "(any-pointer: coarse)";
let keyboardSeen = false;
let listening = false;
const listeners = new Set<() => void>();

function currentlyShown(): boolean {
  if (keyboardSeen) return true;
  return !(typeof matchMedia === "function" && matchMedia(COARSE).matches);
}

function ensureListening(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  // Capture phase: a scope that stops propagation (a dialog's own Escape)
  // must not hide the fact that a key was pressed.
  window.addEventListener("keydown", noteKeydown, true);
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return el?.tagName === "TEXTAREA" || el?.tagName === "INPUT" || Boolean(el?.isContentEditable);
}

/** Tests only: forget the session's keyboard. */
export function resetKeyCapsShownForTest(): void {
  keyboardSeen = false;
}

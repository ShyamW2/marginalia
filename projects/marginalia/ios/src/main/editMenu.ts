/**
 * M54: the page's side of the native edit-menu suppression
 * (native/App/App/CapacitorView.swift, `MarginaliaWebView`). Over reading text
 * iOS's edit menu is emptied and only the selection pill shows. In an editable
 * field it is kept, or Paste would go with it (an API key is pasted, not typed).
 * Native code cannot see the DOM's focus, so this reports it.
 *
 * Host code, not web/: web/ learns only `HostCapabilities.editMenu` (IPAD.md §3.4).
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

interface EditMenuPlugin {
  setEditableFocused(options: { focused: boolean }): Promise<void>;
}

const native = registerPlugin<EditMenuPlugin>("MarginaliaEditMenu");

/** `<input>` types that take typed text, so a menu with Paste belongs on them. */
const TEXT_INPUT_TYPES = new Set(["", "text", "search", "url", "tel", "email", "password", "number"]);

export interface FocusTarget {
  tagName: string;
  type?: string;
  isContentEditable?: boolean;
  readOnly?: boolean;
}

export function isEditable(el: FocusTarget | null | undefined): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toUpperCase();
  if (tag === "TEXTAREA") return !el.readOnly;
  if (tag === "INPUT") return !el.readOnly && TEXT_INPUT_TYPES.has((el.type ?? "").toLowerCase());
  return false;
}

export function watchEditableFocus(doc: Document = document): void {
  if (!Capacitor.isNativePlatform()) return;
  let last = false;
  const report = () => {
    const focused = isEditable(doc.activeElement as FocusTarget | null);
    if (focused === last) return;
    last = focused;
    native.setEditableFocused({ focused }).catch((err: unknown) => console.error("Edit menu focus report failed", err));
  };
  // focusout fires before the next element takes focus, so read activeElement
  // once the move has settled.
  doc.addEventListener("focusin", report);
  doc.addEventListener("focusout", () => queueMicrotask(report));
}

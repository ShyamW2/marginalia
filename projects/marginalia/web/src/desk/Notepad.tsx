import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Notepad as NotepadData, PublishResult } from "@marginalia/shared";
import { Button } from "../controls/Button.js";
import { NOTEPAD_PAPER_HEIGHT, raisedPlaneTransform } from "./deskDepthMath.js";
import styles from "./Notepad.module.css";
import { useHostCapabilities } from "../app/hostCapabilities.js";

const AUTOSAVE_DELAY_MS = 800;

function errorMessage(code: string | undefined, detail?: string): string {
  switch (code) {
    case "vault_path_unset":
      return "Set a vault path in Settings first.";
    case "provider_unconfigured":
      return "Configure an LLM provider in Settings first.";
    default:
      return detail ? `Publish failed: ${detail}` : "Publish failed.";
  }
}

function formatSummary(result: PublishResult): string {
  if (result.notes === 0) return "Already up to date — nothing new to publish.";
  return `Desk Notepad published, ${result.conceptsCreated} new concept${
    result.conceptsCreated === 1 ? "" : "s"
  }, ${result.conceptsLinked} linked`;
}

interface NotepadProps {
  onToast: (toast: { message: string; tone: "success" | "error" }) => void;
  /** M49 §E: the Desk's 3D layer is drawing this as a legal pad
   * (`Notepad3D.tsx`), so the pad's own paper, tape and shadow stand down —
   * as `BookObject` hides its cover — and the pad is lifted onto the 3D top
   * sheet. The textarea stays the writing surface either way. */
  show3D?: boolean;
  /** Read by `Notepad3D`: the untransformed footprint, the binding strip and
   * the textarea it lines its rules up with. Optional so the pad works alone. */
  anchorRef?: RefObject<HTMLDivElement>;
  bindingRef?: RefObject<HTMLDivElement>;
  textareaRef?: RefObject<HTMLTextAreaElement>;
}

/**
 * M49 §E: keeps the DOM pad on the 3D pad's top sheet, which stands
 * `NOTEPAD_PAPER_HEIGHT` px above the desk. Perspective draws that sheet larger
 * about the viewport's centre (~9px at the top-right corner of a wide window),
 * so the pad gets the same scale as a CSS transform — and because it is a pure
 * scale, the textarea's line height scales with it and stays on the rules.
 *
 * Recomputed on resize (the eye distance follows the viewport's height) and on
 * any scroll: the Desk's camera is fixed to the viewport, so scrolling moves
 * the pad relative to the centre it is scaled about.
 */
function useRaisedPad(anchorRef: RefObject<HTMLElement>, padRef: RefObject<HTMLElement>, enabled: boolean) {
  useLayoutEffect(() => {
    const pad = padRef.current;
    if (!pad) return;
    if (!enabled) {
      pad.style.transform = "";
      pad.style.transformOrigin = "";
      return;
    }
    let frame = 0;
    const update = () => {
      frame = 0;
      const anchor = anchorRef.current;
      if (!anchor) return;
      const root = document.documentElement;
      // The shared canvas is a fixed full-viewport layer, so its size — the
      // Desk camera's viewport — is the layout viewport's.
      const t = raisedPlaneTransform(anchor.getBoundingClientRect(), NOTEPAD_PAPER_HEIGHT, root.clientWidth, root.clientHeight);
      pad.style.transformOrigin = `${t.originX}px ${t.originY}px`;
      pad.style.transform = `scale(${t.scale})`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("resize", schedule);
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (anchorRef.current) observer?.observe(anchorRef.current);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("scroll", schedule, { capture: true });
      observer?.disconnect();
      pad.style.transform = "";
      pad.style.transformOrigin = "";
    };
  }, [anchorRef, padRef, enabled]);
}

/**
 * The desk's scratch pad (DESIGN.md "The notepad"): a single freeform
 * markdown note, autosaved, published through the same vault-compiler path
 * as thread notes into `Notes/Desk Notepad.md` — regenerate-in-place,
 * concept-linked, no-op when unchanged (core/src/notepad/store.ts).
 */
export function Notepad({ onToast, show3D = false, anchorRef, bindingRef, textareaRef }: NotepadProps) {
  const host = useHostCapabilities();
  const ownAnchorRef = useRef<HTMLDivElement>(null);
  const ownBindingRef = useRef<HTMLDivElement>(null);
  const ownTextareaRef = useRef<HTMLTextAreaElement>(null);
  const padRef = useRef<HTMLDivElement>(null);
  const anchor = anchorRef ?? ownAnchorRef;
  useRaisedPad(anchor, padRef, show3D);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [publishing, setPublishing] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    fetch("/api/notepad")
      .then((res) => (res.ok ? (res.json() as Promise<NotepadData>) : null))
      .then((data) => {
        if (!data) return;
        setContent(data.content);
        setDirty(data.dirty);
        loaded.current = true;
      })
      .catch(() => {
        loaded.current = true;
      });
  }, []);

  function scheduleSave(next: string) {
    setContent(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveState("idle");
    saveTimer.current = setTimeout(async () => {
      if (!loaded.current) return;
      setSaveState("saving");
      try {
        const res = await fetch("/api/notepad", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: next }),
        });
        if (res.ok) {
          const data = (await res.json()) as NotepadData;
          setDirty(data.dirty);
          setSaveState("saved");
        }
      } catch {
        setSaveState("idle");
      }
    }, AUTOSAVE_DELAY_MS);
  }

  async function handlePublish() {
    setPublishing(true);
    try {
      const res = await fetch("/api/notepad/publish", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { error?: string; detail?: string } & Partial<PublishResult>;
      if (!res.ok) {
        onToast({ message: errorMessage(body.error, body.detail), tone: "error" });
      } else {
        setDirty(false);
        onToast({ message: formatSummary(body as PublishResult), tone: "success" });
      }
    } catch {
      onToast({ message: "Couldn't reach the server.", tone: "error" });
    } finally {
      setPublishing(false);
    }
  }

  return (
    // The anchor is the pad's footprint on the desk and is never transformed;
    // the pad inside it is lifted onto the 3D sheet (`useRaisedPad`).
    <div ref={anchor} className={styles.anchor} onWheel={(e) => e.stopPropagation()}>
      <div ref={padRef} className={[styles.pad, show3D ? styles.padIs3D : ""].filter(Boolean).join(" ")}>
        {/* The binding strip: the glued tape across the top of a legal pad,
            carrying the title, the save status and Publish. */}
        <div ref={bindingRef ?? ownBindingRef} className={styles.binding}>
          <span className={styles.title}>Notepad</span>
          <span className={styles.status}>
            {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}
          </span>
          {host?.vault && (
            <Button
              variant="outline"
              size="sm"
              className={styles.publishButton}
              disabled={publishing || !dirty}
              onClick={handlePublish}
            >
              {publishing ? "Publishing…" : "Publish"}
            </Button>
          )}
        </div>
        {/* The header band between the tape and the first rule. */}
        <div className={styles.band} aria-hidden="true" />
        <textarea
          ref={textareaRef ?? ownTextareaRef}
          className={styles.textarea}
          aria-label="Notepad"
          placeholder="Loose thoughts, drift here…"
          value={content}
          onChange={(e) => scheduleSave(e.target.value)}
        />
      </div>
    </div>
  );
}

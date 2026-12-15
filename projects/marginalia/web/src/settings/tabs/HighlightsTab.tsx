import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { HighlightKind, Settings } from "@marginalia/shared";
import { DEFAULT_KIND_LABELS, HIGHLIGHT_KINDS } from "../../reader/highlightKinds.js";
import type { UpdateSetting } from "../SettingsPage.js";
import styles from "../SettingsPage.module.css";

type KindLabelField = "kindLabelRose" | "kindLabelSage" | "kindLabelHoney" | "kindLabelSlate";

// M30 A (decisions.md 2026-08-24, settled decision 16): the label is a
// setting, the hue is not — this only maps a kind to its Settings field, it
// never touches `--kind-*` in theme.css.
const KIND_LABEL_FIELD: Record<HighlightKind, KindLabelField> = {
  rose: "kindLabelRose",
  sage: "kindLabelSage",
  honey: "kindLabelHoney",
  slate: "kindLabelSlate",
};

/** How long a touch must rest on a tile before it opens the rename. Long
 * enough that a scroll that starts on a tile doesn't open it. */
export const LONG_PRESS_MS = 500;
/** A touch that wanders further than this is a scroll, not a press. */
const LONG_PRESS_SLOP_PX = 10;

interface HighlightsTabProps {
  form: Settings;
  update: UpdateSetting;
}

/**
 * M61: the four highlight kinds as squircle tiles in their own colours. A
 * tile renames on double-click, on a long-press, or with Enter/F2 from the
 * keyboard. There is deliberately no colour control anywhere here: per
 * decision 16 the label is the reader's and the hue is not, because the
 * theme ramp and the Scan's palette were solved against these four hues.
 */
export function HighlightsTab({ form, update }: HighlightsTabProps) {
  const [renaming, setRenaming] = useState<HighlightKind | null>(null);
  return (
    <>
      <p className={styles.hint}>
        Your four highlight colours. Double-click a tile, or press and hold it, to rename it; an empty
        name goes back to the default. The colours themselves are fixed, so no two kinds can ever look
        alike on the page or in the Scan.
      </p>
      <div className={styles.kindTiles} role="list" aria-label="Highlight kinds">
        {HIGHLIGHT_KINDS.map((kind) => (
          <KindTile
            key={kind}
            kind={kind}
            label={form[KIND_LABEL_FIELD[kind]] || DEFAULT_KIND_LABELS[kind]}
            renaming={renaming === kind}
            onStartRename={() => setRenaming(kind)}
            onFinishRename={(next) => {
              setRenaming(null);
              if (next !== null) update(KIND_LABEL_FIELD[kind], next.trim());
            }}
          />
        ))}
      </div>
    </>
  );
}

interface KindTileProps {
  kind: HighlightKind;
  label: string;
  renaming: boolean;
  onStartRename: () => void;
  /** null = cancelled; otherwise the new label ("" resets to the default). */
  onFinishRename: (next: string | null) => void;
}

function KindTile({ kind, label, renaming, onStartRename, onFinishRename }: KindTileProps) {
  const [draft, setDraft] = useState(label);
  const inputRef = useRef<HTMLInputElement>(null);
  const tileRef = useRef<HTMLButtonElement>(null);
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const wasRenaming = useRef(false);

  useEffect(() => {
    if (renaming) {
      setDraft(label);
      // After the input mounts.
      requestAnimationFrame(() => inputRef.current?.select());
    } else if (wasRenaming.current) {
      // Back to the tile, so the keyboard isn't dropped at the top of the sheet.
      tileRef.current?.focus();
    }
    wasRenaming.current = renaming;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renaming]);

  useEffect(() => () => cancelPress(), []);

  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType !== "touch") return;
    cancelPress();
    press.current = {
      x: event.clientX,
      y: event.clientY,
      timer: setTimeout(() => {
        press.current = null;
        onStartRename();
      }, LONG_PRESS_MS),
    };
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const p = press.current;
    if (p && Math.hypot(event.clientX - p.x, event.clientY - p.y) > LONG_PRESS_SLOP_PX) cancelPress();
  }

  function onTileKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Enter" || event.key === "F2") {
      event.preventDefault();
      onStartRename();
    }
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      onFinishRename(draft);
    } else if (event.key === "Escape") {
      // The sheet closes on Escape too; this one only cancels the rename.
      event.preventDefault();
      event.stopPropagation();
      onFinishRename(null);
    }
  }

  const style = { "--tile-kind": `var(--kind-${kind})` } as CSSProperties;
  return (
    <div role="listitem" className={styles.kindTileCell}>
      {renaming ? (
        <div className={`${styles.kindTile} ${styles.kindTileEditing}`} style={style}>
          <input
            ref={inputRef}
            className={styles.kindTileInput}
            aria-label={`Rename the ${kind} highlight`}
            value={draft}
            placeholder={DEFAULT_KIND_LABELS[kind]}
            maxLength={40}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onInputKeyDown}
            onBlur={() => onFinishRename(draft)}
          />
        </div>
      ) : (
        <button
          ref={tileRef}
          type="button"
          className={styles.kindTile}
          style={style}
          aria-label={`${label}. Press Enter to rename.`}
          onDoubleClick={onStartRename}
          onKeyDown={onTileKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={cancelPress}
          onPointerCancel={cancelPress}
          onPointerLeave={cancelPress}
          // A long-press on iOS would otherwise also raise the callout menu.
          onContextMenu={(e) => e.preventDefault()}
        >
          <span className={styles.kindTileSwatch} aria-hidden="true" />
          <span className={styles.kindTileLabel}>{label}</span>
        </button>
      )}
    </div>
  );
}

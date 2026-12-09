import { useEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { ResourceSummary } from "@marginalia/shared";
import { captureOverlayOrigin, setPendingOverlayOrigin } from "../controls/overlayOrigin.js";
import { IconButton } from "../controls/IconButton.js";
import { BrainIcon, MagnifierIcon, PlayIcon, PublishIcon, TrashIcon } from "../controls/icons.js";
import styles from "./BookActionCard.module.css";
import { useHostCapabilities } from "../app/hostCapabilities.js";

/** M22.6 §D: how close the card is allowed to sit to the viewport edge before
 * it gets nudged back in. */
const EDGE_MARGIN = 8;

function relativeLastRead(iso: string | null): string {
  if (!iso) return "never opened";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "read today";
  if (days === 1) return "read yesterday";
  if (days < 30) return `read ${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `read ${months}mo ago`;
  return `read ${Math.floor(months / 12)}y ago`;
}

interface BookActionCardProps {
  resource: ResourceSummary;
  publishing: boolean;
  onPublish: (resourceId: string) => void;
  /** M42: opens `DeleteConfirmDialog` — the card itself never deletes
   * directly, matching every other destructive-delete call site in the app
   * (decisions.md 2026-08-24, M30 E1). */
  onDelete: (resourceId: string) => void;
  /** Which side of the book it hangs from. The Desk looks *down* at a cover
   * and hangs it below; the shelf looks at an upright spine and floats it
   * over the book's head. */
  placement?: "below" | "above";
  /** What the reader's opening transition should fly from when "Listen" opens
   * the book — the *book*, not this card's button, so listening opens exactly
   * as clicking the book does. Scan and Digest deliberately fly from their own
   * buttons instead: they are popups put *on* this surface, not a room change.
   * Falls back to the button if the surface doesn't offer one. */
  openOriginRef?: RefObject<HTMLElement | null>;
  /** M23 §E: the surface's own "this is where the book is, as a 3D object"
   * capture, called instead of the rect handoff above when the surface has one.
   * Without it, "Listen" would open with the 2D presentation while clicking the
   * same book two px away opened in 3D. */
  onCaptureOpening?: () => void;
}

/**
 * A book's identity and its four actions, floating beside the book itself —
 * M22.6 §D's reworked card, extracted from `BookObject.tsx` at M23 §D so the
 * Desk and the shelf show the *same* card rather than two that drift apart.
 * Settled decision 12 ("one control system"): a control means the same thing on
 * every surface, and this is a control, not a per-room decoration.
 *
 * It positions itself against whichever ancestor establishes the containing
 * block — on the Desk that is the draggable book, on the shelf the book's slot
 * — and owns its own navigation, so a surface only has to say *which* book and
 * *where*.
 */
export function BookActionCard({
  resource,
  publishing,
  onPublish,
  onDelete,
  placement = "below",
  openOriginRef,
  onCaptureOpening,
}: BookActionCardProps) {
  const host = useHostCapabilities();
  const navigate = useNavigate();
  const location = useLocation();
  const cardRef = useRef<HTMLDivElement>(null);
  const openedRef = useRef(false);
  const [edgeShift, setEdgeShift] = useState(0);

  // The card is centred on the book (left: 50%, translateX(-50%)), which
  // pushes it off-screen for a book near either edge of the desk or of the
  // shelf — nothing clamps a drag position or a scroll offset. Measured after
  // it mounts, since centring depends on its own rendered width.
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (rect.right > window.innerWidth - EDGE_MARGIN) {
      setEdgeShift(window.innerWidth - EDGE_MARGIN - rect.right);
    } else if (rect.left < EDGE_MARGIN) {
      setEdgeShift(EDGE_MARGIN - rect.left);
    } else {
      setEdgeShift(0);
    }
    // Re-measured per book: the card is remounted (or re-keyed) as the active
    // book changes, and a wider title moves the clamp.
  }, [resource.id]);

  // M20.5 "the Scan becomes a popup": flies in from the button that opened it
  // (the same `background`-location pattern Settings already uses), not the
  // old Book<->Scan airlock — there's no longer a room to travel to
  // (decisions.md 2026-07-30). Deliberately *not* gated on `openedRef`: these
  // overlays leave the surface underneath mounted, so a permanent latch would
  // block re-opening either one after the first click.
  function openScan(event: MouseEvent<HTMLElement>) {
    setPendingOverlayOrigin(captureOverlayOrigin(event.currentTarget));
    navigate(`/scan/${resource.id}`, { state: { background: location } });
  }

  function openDigest(event: MouseEvent<HTMLElement>) {
    setPendingOverlayOrigin(captureOverlayOrigin(event.currentTarget));
    navigate(`/digest/${resource.id}`, { state: { background: location } });
  }

  // M21 "Listen" (AUDIO.md: "the tool is the charm, not the gate" — this plain
  // action is the canonical path). Opens the reader *room*, unlike Scan and
  // Digest, so it does take the one-shot guard.
  function openListen(event: MouseEvent<HTMLElement>) {
    if (openedRef.current) return;
    openedRef.current = true;
    if (onCaptureOpening) onCaptureOpening();
    else setPendingOverlayOrigin(captureOverlayOrigin(openOriginRef?.current ?? event.currentTarget));
    navigate(`/read/${resource.id}`, { state: { listenOnOpen: true } });
  }

  return (
    <div
      ref={cardRef}
      className={`${styles.card} ${placement === "above" ? styles.above : styles.below}`}
      role="note"
      style={edgeShift ? { transform: `translateX(calc(-50% + ${edgeShift}px))` } : undefined}
    >
      <div className={styles.title}>{resource.title}</div>
      {resource.textLayer ? (
        <div className={styles.meta}>
          {resource.author && <span>{resource.author}</span>}
          <span>{relativeLastRead(resource.lastReadAt)}</span>
          <span>
            {resource.threadCount} thread{resource.threadCount === 1 ? "" : "s"}
          </span>
          <span>
            {resource.highlightCount} highlight{resource.highlightCount === 1 ? "" : "s"}
          </span>
        </div>
      ) : (
        // M39 §E3 (PDF.md §6): a scan has no text layer — nothing here
        // (author aside) is meaningful without one, so say plainly why
        // instead of a row of zeros.
        <div className={styles.meta}>
          <span>No text layer — preview only. OCR isn't supported yet.</span>
        </div>
      )}
      {/* The same control system as the reader's own action row
          (ReaderActionsCluster) — IconButton plus the same icon components — so
          a control means the same thing on both surfaces (settled decision 12).
          `stopPropagation` stays on every one: without it the card's own click
          also opens the book (the Desk's `onTap`, the shelf's slot click),
          caught live on the Desk. */}
      {/* M39 §E3 (PDF.md §6): with zero `resource_text` rows there's nothing
          for any of Digest/Scan/Listen to show or narrate — omitted rather
          than three controls that open onto an empty surface, same call as
          LibraryGrid's for "Listen". */}
      <div className={styles.actions}>
        {resource.textLayer && (
          <>
            <IconButton
              variant="ghost"
              size="sm"
              icon={<BrainIcon size={16} />}
              label="Read digest"
              onClick={(e) => {
                e.stopPropagation();
                openDigest(e);
              }}
            />
            <IconButton
              variant="ghost"
              size="sm"
              icon={<MagnifierIcon size={16} />}
              label="Open scan"
              onClick={(e) => {
                e.stopPropagation();
                openScan(e);
              }}
            />
            {host?.audio && (
              <IconButton
                variant="ghost"
                size="sm"
                icon={<PlayIcon size={16} />}
                label="Listen"
                onClick={(e) => {
                  e.stopPropagation();
                  openListen(e);
                }}
              />
            )}
          </>
        )}
        {host?.vault && (
          <IconButton
            variant="ghost"
            size="sm"
            icon={<PublishIcon size={16} />}
            label={publishing ? "Publishing…" : "Publish"}
            disabled={publishing}
            onClick={(e) => {
              e.stopPropagation();
              onPublish(resource.id);
            }}
          />
        )}
        {/* Separated from the four identity actions above, not a fifth
            peer — the one destructive control on this card. */}
        <IconButton
          variant="danger"
          size="sm"
          className={styles.deleteButton}
          icon={<TrashIcon size={16} />}
          label="Delete book"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(resource.id);
          }}
        />
      </div>
    </div>
  );
}

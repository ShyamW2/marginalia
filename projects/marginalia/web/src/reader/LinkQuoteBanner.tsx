import { motion, useReducedMotion } from "motion/react";
import { Button } from "../controls/Button.js";
import { IconButton } from "../controls/IconButton.js";
import styles from "./LinkQuoteBanner.module.css";

interface LinkQuoteBannerProps {
  /** M56: where the banner lives — never over the page. "strip": in the
   * reader strip's slot, while the strip's own controls stand down. "floating":
   * fixed at the top of the screen (fullscreen has no strip), above the
   * turning page. */
  placement?: "strip" | "floating";
  /** Set once a selection or an eligible highlight click is waiting on the
   * reader to confirm it before it's actually linked. */
  pendingExact: string | null;
  /** M56: set when the pending click is another annotation's quote that
   * already has a note or conversation, so confirming merges this annotation
   * (`count` quotes so far) into that one. */
  pendingMerge?: { has: string; count: number } | null;
  /** A refusal or failure to show inline — cleared on the next action. */
  error: string | null;
  onConfirm: () => void;
  onCancelConfirm: () => void;
  onExit: () => void;
}

/**
 * M35 §G4's mode banner — same pebble-over-the-page pattern `FindBar` already
 * established (a direct child of `.stage`, centred, `pointer-events: none`
 * on the wrapper so the page underneath stays clickable/turnable, `auto` on
 * the pebble itself). Reused rather than a floating popover anchored to
 * wherever the reader clicked or selected, because a mark click carries no
 * pointer coordinates to anchor to (`markClicked` only hands back the CFI
 * range and the mark's own data) and a single fixed location is one thing to
 * build and test rather than two.
 */
export function LinkQuoteBanner({
  placement = "strip",
  pendingExact,
  pendingMerge = null,
  error,
  onConfirm,
  onCancelConfirm,
  onExit,
}: LinkQuoteBannerProps) {
  const reducedMotion = Boolean(useReducedMotion());

  return (
    <div className={`${styles.pebbleAnchor} ${placement === "floating" ? styles.floating : styles.inStrip}`}>
      <motion.div
        className={styles.pebble}
        role="status"
        initial={{ opacity: 0, y: reducedMotion ? 0 : -6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: reducedMotion ? 0 : -6 }}
        transition={{ duration: reducedMotion ? 0.001 : 0.14, ease: "easeOut" }}
      >
        {pendingExact && pendingMerge ? (
          <>
            <span className={`${styles.label} ${styles.labelWraps}`}>
              &ldquo;<span className={styles.quote}>{pendingExact}</span>&rdquo; has a {pendingMerge.has}. Add{" "}
              {pendingMerge.count === 1 ? "this quote" : `these ${pendingMerge.count} quotes`} to it?
            </span>
            <Button variant="solid" size="sm" onClick={onConfirm}>
              Add to it
            </Button>
            <Button variant="outline" size="sm" onClick={onCancelConfirm}>
              Cancel
            </Button>
          </>
        ) : pendingExact ? (
          <>
            <span className={styles.label}>
              Add &ldquo;<span className={styles.quote}>{pendingExact}</span>&rdquo; to this annotation?
            </span>
            <Button variant="solid" size="sm" onClick={onConfirm}>
              Add
            </Button>
            <Button variant="outline" size="sm" onClick={onCancelConfirm}>
              Cancel
            </Button>
          </>
        ) : (
          <span className={styles.label}>
            Select/add highlight — tap an existing highlight or select new text to add it here.
          </span>
        )}
        <IconButton icon="×" label="Stop linking quotes" size="sm" onClick={onExit} />
      </motion.div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

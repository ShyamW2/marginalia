import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { HighlightKind, PublishOptions, Settings } from "@marginalia/shared";
import { Button } from "../controls/Button.js";
import { useDialogA11y } from "../controls/useDialogA11y.js";
import { useJobs } from "../jobs/JobsContext.js";
import { HIGHLIGHT_KINDS, DEFAULT_KIND_LABELS, kindLabelsFromSettings } from "../reader/highlightKinds.js";
import { fetchPublishOptions, publishesSomething, savePublishOptions, startPublish } from "./publish.js";
import styles from "./PublishSheet.module.css";

interface PublishTarget {
  id: string;
  title: string;
}

interface PublishSheetContextValue {
  /** Opens the sheet for a book. Every Publish control calls this. */
  openPublishSheet: (target: PublishTarget) => void;
  /** True while a publish job for this book is running. */
  isPublishing: (resourceId: string) => boolean;
}

const PublishSheetContext = createContext<PublishSheetContextValue | null>(null);

/**
 * M60 "choose what to publish": one sheet for every Publish control (the desk
 * card, the list, the shelf, the reader's strip and cluster). It is mounted
 * once, inside `JobsProvider`, so the job it starts is registered the same
 * way a digest's is and shows in the tray and as a toast.
 */
export function PublishSheetProvider({ children }: { children: ReactNode }) {
  const { jobs } = useJobs();
  const [target, setTarget] = useState<PublishTarget | null>(null);

  const isPublishing = useCallback(
    (resourceId: string) =>
      jobs.some((j) => j.kind === "publish" && j.resourceId === resourceId && j.status === "running"),
    [jobs],
  );
  const value = useMemo(() => ({ openPublishSheet: setTarget, isPublishing }), [isPublishing]);

  return (
    <PublishSheetContext.Provider value={value}>
      {children}
      <AnimatePresence>
        {target && <PublishSheet key={target.id} target={target} onClose={() => setTarget(null)} />}
      </AnimatePresence>
    </PublishSheetContext.Provider>
  );
}

// Outside the provider (a room rendered alone in a test) there is no sheet to
// open; Publish does nothing rather than crashing the room around it.
const NO_SHEET: PublishSheetContextValue = { openPublishSheet: () => {}, isPublishing: () => false };

export function usePublishSheet(): PublishSheetContextValue {
  return useContext(PublishSheetContext) ?? NO_SHEET;
}

const CHOICES: { key: "annotations" | "quotes" | "digest" | "thematic"; label: string; hint: string }[] = [
  {
    key: "annotations",
    label: "Annotations",
    hint: "A note distilled from each answered conversation, linked to concepts. Uses the digest model.",
  },
  { key: "quotes", label: "Quotes", hint: "Your highlights, in reading order, one note for the book." },
  { key: "digest", label: "Digest", hint: "The book's summary, and a note for each digested chapter." },
  { key: "thematic", label: "Themes", hint: "The thematic reading: each chapter's analysis and its evidence." },
];

function PublishSheet({ target, onClose }: { target: PublishTarget; onClose: () => void }) {
  const reducedMotion = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const { registerStarted } = useJobs();
  const [options, setOptions] = useState<PublishOptions | null>(null);
  const [kindLabels, setKindLabels] = useState<Record<HighlightKind, string>>(DEFAULT_KIND_LABELS);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useDialogA11y(panelRef, onClose);

  useEffect(() => {
    let cancelled = false;
    void fetchPublishOptions(target.id).then((o) => !cancelled && setOptions(o));
    void fetch("/api/settings")
      .then((res) => (res.ok ? (res.json() as Promise<Settings>) : null))
      .then((s) => !cancelled && s && setKindLabels(kindLabelsFromSettings(s)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [target.id]);

  // The choice is remembered the moment it changes (M61's rule, applied here
  // too): closing the sheet without publishing still keeps it.
  function change(next: PublishOptions) {
    setOptions(next);
    setError(null);
    void savePublishOptions(target.id, next);
  }

  function toggleKind(kind: HighlightKind) {
    if (!options) return;
    const has = options.quoteKinds.includes(kind);
    const quoteKinds = has ? options.quoteKinds.filter((k) => k !== kind) : [...options.quoteKinds, kind];
    change({ ...options, quoteKinds: HIGHLIGHT_KINDS.filter((k) => quoteKinds.includes(k)) });
  }

  async function publish() {
    if (!options) return;
    setStarting(true);
    const outcome = await startPublish(target.id);
    setStarting(false);
    if (!outcome.ok) {
      setError(outcome.message);
      return;
    }
    registerStarted({ id: outcome.jobId, kind: "publish", resourceId: target.id, resourceTitle: target.title });
    onClose();
  }

  return (
    <motion.div
      className={styles.backdrop}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0.08 : 0.15 }}
      onClick={onClose}
    >
      <motion.div
        ref={panelRef}
        className={`${styles.panel} register-paper`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-sheet-title"
        tabIndex={-1}
        initial={{ opacity: 0, y: reducedMotion ? 0 : 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: reducedMotion ? 0 : 10 }}
        transition={reducedMotion ? { duration: 0.08 } : { type: "spring", stiffness: 420, damping: 36 }}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="publish-sheet-title" className={styles.title}>
          Publish to the vault
        </h2>
        <p className={styles.book}>{target.title}</p>

        {options && (
          <fieldset className={styles.choices}>
            <legend className={styles.legend}>What this book publishes</legend>
            {CHOICES.map((choice) => (
              <div key={choice.key} className={styles.choice}>
                <label className={styles.choiceRow}>
                  <input
                    type="checkbox"
                    checked={options[choice.key]}
                    onChange={(e) => change({ ...options, [choice.key]: e.target.checked })}
                  />
                  <span className={styles.choiceText}>
                    <span className={styles.choiceLabel}>{choice.label}</span>
                    <span className={styles.choiceHint}>{choice.hint}</span>
                  </span>
                </label>
                {choice.key === "quotes" && options.quotes && (
                  <div className={styles.kinds} role="group" aria-label="Which highlight colours">
                    {HIGHLIGHT_KINDS.map((kind) => {
                      const on = options.quoteKinds.includes(kind);
                      // Its own hue, not the accent: four chips pressed in
                      // the accent all read as the honey kind.
                      return (
                        <button
                          key={kind}
                          type="button"
                          className={styles.kindChip}
                          aria-pressed={on}
                          style={{ "--chip-kind": `var(--kind-${kind})` } as CSSProperties}
                          onClick={() => toggleKind(kind)}
                        >
                          <span className={styles.kindDot} aria-hidden="true" />
                          {kindLabels[kind]}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </fieldset>
        )}

        <p className={styles.footnote}>
          Conversations themselves are never published. Notes you've edited in the vault are left alone.
        </p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="solid"
            size="sm"
            onClick={() => void publish()}
            disabled={!options || starting || !publishesSomething(options)}
          >
            {starting ? "Starting…" : "Publish"}
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}

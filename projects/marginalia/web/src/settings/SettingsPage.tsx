import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Settings, SettingsUpdate } from "@marginalia/shared";
import { emitSettingsSaved } from "./settingsBus.js";
import { ReadingTab } from "./tabs/ReadingTab.js";
import { LLMTab } from "./tabs/LLMTab.js";
import { UsageDivider } from "./UsageDivider.js";
import { ScanTab } from "./tabs/ScanTab.js";
import { AudioTab } from "./tabs/AudioTab.js";
import { useHostCapabilities } from "../app/hostCapabilities.js";
import { DeskTab } from "./tabs/DeskTab.js";
import { AppearanceTab } from "./tabs/AppearanceTab.js";
import { HighlightsTab } from "./tabs/HighlightsTab.js";
import styles from "./SettingsPage.module.css";

type FormState = Settings;

export type TabId = "reading" | "highlights" | "llm" | "usage" | "scan" | "audio" | "desk" | "appearance";

/** The book/binder shell (TASKS.md M19: "tabbed dividers down the side").
 * M61: there is no Save. Every control applies the moment it changes (a text
 * field on blur or after a pause), through `update`; LLM manages its own
 * provider profiles/roles and validates a key or endpoint before applying
 * it, and Usage is a read-only ledger view. */
const TABS: { id: TabId; label: string }[] = [
  { id: "reading", label: "Reading" },
  { id: "highlights", label: "Highlights" },
  { id: "llm", label: "LLM" },
  { id: "usage", label: "Usage" },
  { id: "scan", label: "Scan" },
  { id: "audio", label: "Audio" },
  { id: "desk", label: "Desk" },
  { id: "appearance", label: "Appearance" },
];

/** How long a text field waits after the last keystroke before applying. */
export const TEXT_APPLY_DELAY_MS = 600;

export type UpdateSetting = <K extends keyof Settings>(
  key: K,
  value: Settings[K],
  /** "debounce": a text field mid-typing; applies after a pause, or on
   * `flush` (its blur). Anything else applies now. */
  mode?: "now" | "debounce",
) => void;

type ApplyState = { status: "idle" } | { status: "saved" } | { status: "error" };
async function fetchSettings(): Promise<Settings | null> {
  try {
    const res = await fetch("/api/settings");
    if (!res.ok) return null;
    return (await res.json()) as Settings;
  } catch {
    return null;
  }
}

interface SettingsLocationState {
  background?: unknown;
  /** Deep-link into a specific divider — used by the reader/scan provider
   * pickers' "Settings →" click-through so it lands on LLM, not the first tab. */
  settingsTab?: TabId;
}

interface SettingsPageProps {
  /** Set when rendered inside SettingsModal so aria-labelledby can point at
   * the heading; undefined (no id) when there's no dialog wrapper needing one. */
  titleId?: string;
  /** M61: tells the modal which divider is open, so it can clear its
   * backdrop on the tabs whose changes preview in the book behind it. */
  onTabChange?: (tab: TabId) => void;
}

/** The dividers whose changes show in the open book while Settings is up. */
export const PREVIEW_TABS: ReadonlySet<TabId> = new Set(["reading", "highlights"]);

export function SettingsPage({ titleId, onTabChange }: SettingsPageProps = {}) {
  const location = useLocation();
  const reducedMotion = Boolean(useReducedMotion());
  const requestedTab = (location.state as SettingsLocationState | null)?.settingsTab;

  const [form, setForm] = useState<FormState | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>(requestedTab ?? "reading");
  // No Audio divider on a host with no audio (IPAD.md §3.4).
  const host = useHostCapabilities();
  const tabs = TABS.filter((tab) => tab.id !== "audio" || host?.audio);
  const [applyState, setApplyState] = useState<ApplyState>({ status: "idle" });
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement>>>({});
  // One PUT at a time, in order: two quick changes must not land out of
  // order and leave the open book showing the older one.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef<Partial<Settings>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const body: SettingsUpdate = pending.current;
    pending.current = {};
    if (Object.keys(body).length === 0) return;
    queue.current = queue.current.then(async () => {
      try {
        const res = await fetch("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          setApplyState({ status: "error" });
          return;
        }
        // The open book and the Scan listen for this and apply it live
        // (settingsBus), which is the Reading tab's preview. The form keeps
        // its own state: the reply is never written back over a field the
        // reader may already be typing in again.
        emitSettingsSaved((await res.json()) as Settings);
        setApplyState({ status: "saved" });
        if (savedTimer.current) clearTimeout(savedTimer.current);
        savedTimer.current = setTimeout(() => setApplyState({ status: "idle" }), 1600);
      } catch {
        setApplyState({ status: "error" });
      }
    });
  }, []);

  // Closing Settings mid-typing still applies what was typed.
  useEffect(
    () => () => {
      flush();
      if (savedTimer.current) clearTimeout(savedTimer.current);
    },
    [flush],
  );

  useEffect(() => {
    fetchSettings().then((s) => setForm(s));
  }, []);

  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);

  // A click-through from the reader/scan pickers arrives with a fresh
  // `settingsTab` in location.state (react-router replaces state per
  // navigation) — jump the binder to it even if it's already mounted.
  useEffect(() => {
    if (requestedTab) setActiveTab(requestedTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedTab]);

  if (!form) {
    return (
      <div className={styles.page}>
        <h1 id={titleId} className={styles.title}>Settings</h1>
      </div>
    );
  }

  const update: UpdateSetting = (key, value, mode = "now") => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    pending.current = { ...pending.current, [key]: value };
    if (mode === "debounce") {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, TEXT_APPLY_DELAY_MS);
    } else {
      flush();
    }
  };

  function goToTab(id: TabId, focus: boolean) {
    setActiveTab(id);
    if (focus) tabRefs.current[id]?.focus();
  }

  // WAI-ARIA tabs pattern: Left/Right (Home/End) move focus *and* activate
  // (automatic activation) — a real tablist, never divs with click handlers
  // (TASKS.md acceptance).
  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    goToTab(tabs[nextIndex].id, true);
  }

  return (
    <div className={styles.page}>
      <h1 id={titleId} className={styles.title}>Settings</h1>

      <div className={styles.binder}>
        <div className={styles.dividers} role="tablist" aria-label="Settings sections" aria-orientation="vertical">
          {tabs.map((tab, index) => (
            <button
              key={tab.id}
              ref={(el) => {
                if (el) tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              id={`settings-tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              aria-controls={`settings-panel-${tab.id}`}
              tabIndex={activeTab === tab.id ? 0 : -1}
              className={activeTab === tab.id ? `${styles.divider} ${styles.dividerActive}` : styles.divider}
              onClick={() => goToTab(tab.id, false)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className={styles.pageArea}>
          {/* M19.7 "overlay motion": mode="popLayout" (not the previous
              "wait") is load-bearing, not a style choice — with "wait", the
              exiting tab stays in normal document flow for its whole exit
              transition, which hides the real size change from the outer
              FlyPanel's layout projection until the swap fully settles, so
              the panel snaps to its new height instead of morphing. Proven
              live: an isolated repro (AnimatePresence + layout, no other
              app code involved) reproduced the snap under "wait" and fixed
              it under "popLayout" — see NOTES.md "M19.7 — overlay motion". */}
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={activeTab}
              role="tabpanel"
              id={`settings-panel-${activeTab}`}
              aria-labelledby={`settings-tab-${activeTab}`}
              tabIndex={0}
              className={styles.panel}
              // This is the element whose size actually changes on a tab
              // switch. `layout` here is what lets FlyPanel's own `layout`
              // (several component boundaries up, in SettingsModal) notice
              // the resize at all — Framer's projection system only
              // propagates a size delta up through ancestors that are also
              // opted into layout tracking; without this, the outer panel
              // just snaps regardless of AnimatePresence mode.
              layout={!reducedMotion}
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, rotateY: -6, x: 10 }}
              animate={{ opacity: 1, rotateY: 0, x: 0 }}
              exit={reducedMotion ? { opacity: 1 } : { opacity: 0, rotateY: 6, x: -10 }}
              transition={{ duration: reducedMotion ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
              style={{ transformPerspective: 800 }}
            >
              {activeTab === "reading" && <ReadingTab form={form} update={update} />}
              {activeTab === "highlights" && <HighlightsTab form={form} update={update} />}
              {activeTab === "llm" && <LLMTab />}
              {activeTab === "usage" && <UsageDivider />}
              {activeTab === "scan" && <ScanTab form={form} update={update} />}
              {activeTab === "audio" && host?.audio && <AudioTab form={form} update={update} />}
              {activeTab === "desk" && <DeskTab form={form} update={update} onTextBlur={flush} />}
              {activeTab === "appearance" && <AppearanceTab />}
            </motion.div>
          </AnimatePresence>

          {/* M61: no Save bar — a quiet line that says a change took. */}
          <p className={styles.applyStatus} role="status" aria-live="polite">
            {applyState.status === "saved" && "Saved"}
            {applyState.status === "error" && (
              <span className={styles.statusError}>Couldn't save that change. Is the server running?</span>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

import type {
  PageNumberMode,
  PageTransition,
  ReaderMargin,
  Settings,
  SpreadMode,
} from "@marginalia/shared";
import { Button } from "../../controls/Button.js";
import { Slider } from "../../controls/Slider.js";
import { useCoarsePointer } from "../useCoarsePointer.js";
import styles from "../SettingsPage.module.css";

interface ReadingTabProps {
  form: Settings;
  update: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
}

// M22.5: "every 0.05" — today's step, i.e. the predetermined sizes the
// reader already supports — generated so the top of the range can't
// silently fall out of sync with the bottom, same reasoning as the two
// token-slider detent lists in ProviderPicker.tsx.
//
// Exported since M31 C6: the reader's own pinch-to-resize instrument
// (PinchResizeInstrument.tsx) renders the identical `Slider` config, so
// these three are the one source of truth for both rather than a value
// silently drifting between the two places it's typed.
export const TEXT_SIZE_MIN = 0.8;
export const TEXT_SIZE_MAX = 1.6;
export const TEXT_SIZE_DETENTS: number[] = [];
for (let d = TEXT_SIZE_MIN; d <= TEXT_SIZE_MAX + 1e-9; d += 0.05) {
  TEXT_SIZE_DETENTS.push(Math.round(d * 100) / 100);
}

/** One labelled row of pill toggles — the shape every choice on this tab has. */
function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <div className={styles.providerToggle} role="group" aria-label={label}>
        {options.map((option) => (
          <Button
            key={option.value}
            variant="outline"
            size="sm"
            className={styles.providerButton}
            pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function ReadingTab({ form, update }: ReadingTabProps) {
  const coarsePointer = useCoarsePointer();
  // M61: every control applies as it changes, and the open book previews it
  // (settingsBus). Related pairs share a row when the sheet is wide enough.
  return (
    <>
      <div className={styles.pair}>
        <Choice<SpreadMode>
          label="Page layout"
          value={form.spreadMode}
          options={[
            { value: "single", label: "Single page" },
            { value: "auto", label: "Two-page spread" },
          ]}
          onChange={(v) => update("spreadMode", v)}
        />
        {/* M20 step 3 (decisions.md 2026-08-03): a ceiling, not a mode switch —
            "Curl" means "curl if this machine and this capture can", and the
            reduced-motion/low-fps/failed-capture ladder still runs underneath
            both choices. */}
        <Choice<PageTransition>
          label="Page turn"
          value={form.pageTransition}
          options={[
            { value: "curl", label: "Curl" },
            { value: "slide", label: "Slide" },
          ]}
          onChange={(v) => update("pageTransition", v)}
        />
      </div>
      <div className={styles.pair}>
        <Choice<ReaderMargin>
          label="Page margins"
          value={form.readerMargin}
          options={[
            { value: "narrow", label: "Narrow" },
            { value: "normal", label: "Normal" },
            { value: "wide", label: "Wide" },
            { value: "generous", label: "Generous" },
          ]}
          onChange={(v) => update("readerMargin", v)}
        />
        <Choice<PageNumberMode>
          label="Page numbers"
          value={form.pageNumberMode}
          options={[
            { value: "off", label: "Off" },
            { value: "chapter", label: "Chapter" },
            { value: "book", label: "Book-wide" },
          ]}
          onChange={(v) => update("pageNumberMode", v)}
        />
      </div>
      <div className={styles.field}>
        <span className={styles.label} id="reader-font-scale-label">
          Text size
        </span>
        <Slider
          ariaLabel="Text size"
          value={form.readerFontScale}
          min={TEXT_SIZE_MIN}
          max={TEXT_SIZE_MAX}
          detents={TEXT_SIZE_DETENTS}
          capture={{ absolute: 0.012 }}
          step={0.01}
          dragPxPerUnit={200}
          keyboardStep={0.05}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onCommit={(value) => update("readerFontScale", value)}
        />
        {/* M31 C8: this replaces the on-page gesture hint the operator
            originally wanted (DESIGN.md) — there is no hint overlay in the
            reader itself, only this mention, and only where the gesture
            actually exists. */}
        {coarsePointer && (
          <p className={styles.hint}>Pinch the page in the reader to resize text live.</p>
        )}
      </div>
    </>
  );
}

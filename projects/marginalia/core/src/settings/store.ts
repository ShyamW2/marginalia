import type { Db } from "../platform/db.js";
import type {
  CursorStyleChoice,
  PageNumberMode,
  PageTransition,
  ReaderMargin,
  ReaderPaneWidth,
  Settings,
  SettingsUpdate,
  SpreadMode,
  TTSEngineId,
} from "@marginalia/shared";
import { getHost } from "../platform/host.js";

// M19 (docs/decisions.md 2026-07-29 later): provider config lives in
// provider_profiles/provider_roles now (see settings/providers.ts) — this
// table + DEFAULTS cover everything else settings has ever held.
const DEFAULTS = {
  vault_path: "",
  cursor_style: "custom" as CursorStyleChoice,
  cursor_trail_enabled: "true",
  // M49 §B: 0 = never resized, same "0 = no override" convention as
  // reader_pane_width below.
  desk_height: "0",
  // "auto": two pages side by side when the pane is wide enough, one when it
  // is not (epub.js decides per width). Was "single" until 2026-12-09, when
  // the operator asked for books to open as a spread (NOTES.md "M53 Verify").
  spread_mode: "auto" as SpreadMode,
  // M20 step 3 (decisions.md 2026-08-03): the plain slide is the default —
  // the curl is the strongest, most expensive thing the reader does, and a
  // reader who wants it opts in. Unlike the settings above, this one is *not*
  // "today's behavior unchanged": the curl shipped as the only transition.
  page_transition: "slide" as PageTransition,
  // M14: "normal" matches the pre-M14 fixed edge padding — unchanged until a
  // reader opts into something wider or narrower.
  reader_margin: "normal" as ReaderMargin,
  // M16: 1 = today's unscaled size, unchanged until a reader opts in.
  reader_font_scale: "1",
  // M15: a tasteful default — visible bow/glow without fighting legibility.
  scan_crt_intensity: "0.6",
  // M17: 0 = no ceiling — a digest run pre-flight estimate above this many
  // input tokens is refused rather than started.
  digest_token_budget: "0",
  // M19.6 "page numbers, book-wide and stable". On by default since
  // 2026-12-09 (the operator's M53 device run); was "off".
  page_number_mode: "book" as PageNumberMode,
  // M19.6 "the reading pane is resizable": 0 = unset, use the spread-mode
  // default (same "0 = no override" convention as digest_token_budget).
  reader_pane_width: "0",
  // M21 (AUDIO.md "Settings additions"): "kokoro" is the only engine so far.
  tts_engine: "kokoro" as TTSEngineId,
  // Empty = unset, meaning "use the host's `models` root" — same "empty string
  // is the boring default" convention vault_path already uses, not a real
  // path sentinel a caller needs to special-case.
  tts_model_path: "",
  // af_heart is Kokoro's own top-graded American-female voice — a sensible
  // default so single-voice listening works with zero setup (AUDIO.md).
  audio_default_voice: "af_heart",
  audio_auto_turn_pages: "true",
  // M30 A (decisions.md 2026-08-24): the operator's names for the four
  // permanent kind slots — see settled decision 16. Deleted, never stored
  // empty, on a clear (see updateSettings) so this default is what a
  // cleared field falls back to.
  kind_label_rose: "Regular annotation",
  kind_label_sage: "Define",
  kind_label_honey: "Key quote",
  kind_label_slate: "Thematic Question",
  // M44 (DESKTOP.md §3.4): these four used to live only in localStorage —
  // "" means unset (system theme / no accent / no paper tint / default desk
  // view), same convention as vault_path above.
  ui_theme: "",
  ui_accent: "",
  ui_paper_tint_hue: "",
  ui_desk_view_mode: "",
};

type SettingsKey = keyof typeof DEFAULTS;

/** M30 A: clearing one of these to "" resets to the default rather than
 * persisting a blank label — see updateSettings. */
const KIND_LABEL_KEYS = new Set<SettingsKey>([
  "kind_label_rose",
  "kind_label_sage",
  "kind_label_honey",
  "kind_label_slate",
]);

const KEY_TO_FIELD: Record<SettingsKey, keyof Settings> = {
  vault_path: "vaultPath",
  cursor_style: "cursorStyle",
  cursor_trail_enabled: "cursorTrailEnabled",
  desk_height: "deskHeight",
  spread_mode: "spreadMode",
  page_transition: "pageTransition",
  reader_margin: "readerMargin",
  reader_font_scale: "readerFontScale",
  scan_crt_intensity: "scanCrtIntensity",
  digest_token_budget: "digestTokenBudget",
  page_number_mode: "pageNumberMode",
  reader_pane_width: "readerPaneWidth",
  tts_engine: "ttsEngine",
  tts_model_path: "ttsModelPath",
  audio_default_voice: "audioDefaultVoice",
  audio_auto_turn_pages: "audioAutoTurnPages",
  kind_label_rose: "kindLabelRose",
  kind_label_sage: "kindLabelSage",
  kind_label_honey: "kindLabelHoney",
  kind_label_slate: "kindLabelSlate",
  ui_theme: "uiTheme",
  ui_accent: "uiAccent",
  ui_paper_tint_hue: "uiPaperTintHue",
  ui_desk_view_mode: "uiDeskViewMode",
};

const FIELD_TO_KEY = Object.fromEntries(
  Object.entries(KEY_TO_FIELD).map(([key, field]) => [field, key]),
) as Record<keyof Settings, SettingsKey>;

function readRaw(db: Db): Record<SettingsKey, string> {
  const rows = db.prepare("SELECT key, value FROM settings").all() as {
    key: string;
    value: string;
  }[];
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { ...DEFAULTS, ...stored } as Record<SettingsKey, string>;
}

/** Unmasked settings for internal use. Never expose via HTTP. */
export function getRawSettings(db: Db): {
  vaultPath: string;
  cursorStyle: CursorStyleChoice;
  cursorTrailEnabled: boolean;
  deskHeight: number;
  spreadMode: SpreadMode;
  pageTransition: PageTransition;
  readerMargin: ReaderMargin;
  readerFontScale: number;
  scanCrtIntensity: number;
  digestTokenBudget: number;
  pageNumberMode: PageNumberMode;
  readerPaneWidth: ReaderPaneWidth;
  ttsEngine: TTSEngineId;
  ttsModelPath: string;
  audioDefaultVoice: string;
  audioAutoTurnPages: boolean;
  kindLabelRose: string;
  kindLabelSage: string;
  kindLabelHoney: string;
  kindLabelSlate: string;
  uiTheme: "" | "paper" | "ink";
  uiAccent: string;
  uiPaperTintHue: string;
  uiDeskViewMode: "" | "desk" | "list" | "shelf";
} {
  const raw = readRaw(db);
  return {
    vaultPath: raw.vault_path,
    cursorStyle: raw.cursor_style as CursorStyleChoice,
    cursorTrailEnabled: raw.cursor_trail_enabled === "true",
    deskHeight: Number.parseInt(raw.desk_height, 10) || 0,
    spreadMode: raw.spread_mode as SpreadMode,
    pageTransition: raw.page_transition as PageTransition,
    readerMargin: raw.reader_margin as ReaderMargin,
    readerFontScale: Number.parseFloat(raw.reader_font_scale),
    scanCrtIntensity: Number.parseFloat(raw.scan_crt_intensity),
    digestTokenBudget: Number.parseInt(raw.digest_token_budget, 10),
    pageNumberMode: raw.page_number_mode as PageNumberMode,
    readerPaneWidth: Number.parseInt(raw.reader_pane_width, 10),
    ttsEngine: raw.tts_engine as TTSEngineId,
    ttsModelPath: raw.tts_model_path || getHost().files.locate("models"),
    audioDefaultVoice: raw.audio_default_voice,
    audioAutoTurnPages: raw.audio_auto_turn_pages === "true",
    kindLabelRose: raw.kind_label_rose,
    kindLabelSage: raw.kind_label_sage,
    kindLabelHoney: raw.kind_label_honey,
    kindLabelSlate: raw.kind_label_slate,
    uiTheme: raw.ui_theme as "" | "paper" | "ink",
    uiAccent: raw.ui_accent,
    uiPaperTintHue: raw.ui_paper_tint_hue,
    uiDeskViewMode: raw.ui_desk_view_mode as "" | "desk" | "list" | "shelf",
  };
}

/** GET /api/settings response — no secrets live here anymore (M19). */
export function getSettings(db: Db): Settings {
  return getRawSettings(db);
}

/** PUT /api/settings — partial update. */
export function updateSettings(
  db: Db,
  update: SettingsUpdate,
): Settings {
  const upsert = db.prepare(
    `INSERT INTO settings (key, value) VALUES (@key, @value)
     ON CONFLICT(key) DO UPDATE SET value = @value`,
  );
  const clear = db.prepare("DELETE FROM settings WHERE key = ?");

  const applyAll = db.transaction(() => {
    for (const [field, value] of Object.entries(update)) {
      if (value === undefined) continue;
      const key = FIELD_TO_KEY[field as keyof Settings];
      if (!key) continue;
      // M30 A: a kind label cleared to "" resets to its default rather than
      // persisting a blank one — deleting the row lets the DEFAULTS merge
      // in readRaw supply the fallback, the same mechanism an unset key
      // already uses.
      if (KIND_LABEL_KEYS.has(key) && value === "") {
        clear.run(key);
        continue;
      }
      upsert.run({ key, value: String(value) });
    }
  });
  applyAll();

  return getSettings(db);
}

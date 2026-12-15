import type { Db } from "./platform/db.js";

export interface Migration {
  version: number;
  /** Either a plain SQL script, or a `run` step for a migration that has to
   * check state before acting (see migration 37's own comment for why one
   * was needed). Exactly one of the two is set. */
  sql?: string;
  run?: (database: Db) => void;
  /** M40 §B3: set on a table-rebuild migration whose DROP TABLE needs
   * `foreign_keys = OFF` — migrate.ts's `runMigrations` toggles the pragma
   * outside this migration's own transaction (it's a documented no-op
   * inside one) and runs `foreign_key_check` before turning it back on. */
  requiresForeignKeysOff?: boolean;
}

/**
 * Numbered, ordered SQL migrations. Applied version is tracked in
 * `pragma user_version` (see migrate.ts). Append new migrations here — never edit
 * an already-applied one.
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE resources (
        id            TEXT PRIMARY KEY,
        title         TEXT NOT NULL,
        author        TEXT,
        format        TEXT NOT NULL,
        file_path     TEXT NOT NULL,
        metadata      TEXT NOT NULL DEFAULT '{}',
        imported_at   TEXT NOT NULL
      );

      CREATE TABLE resource_text (
        resource_id   TEXT NOT NULL REFERENCES resources(id),
        spine_index   INTEGER NOT NULL,
        href          TEXT NOT NULL,
        text          TEXT NOT NULL,
        PRIMARY KEY (resource_id, spine_index)
      );

      CREATE TABLE reading_state (
        resource_id   TEXT PRIMARY KEY REFERENCES resources(id),
        location      TEXT NOT NULL,
        updated_at    TEXT NOT NULL
      );

      CREATE TABLE highlights (
        id            TEXT PRIMARY KEY,
        resource_id   TEXT NOT NULL REFERENCES resources(id),
        exact         TEXT NOT NULL,
        prefix        TEXT NOT NULL,
        suffix        TEXT NOT NULL,
        cfi           TEXT NOT NULL,
        spine_index   INTEGER NOT NULL,
        created_at    TEXT NOT NULL
      );

      CREATE TABLE threads (
        id            TEXT PRIMARY KEY,
        highlight_id  TEXT NOT NULL UNIQUE REFERENCES highlights(id),
        created_at    TEXT NOT NULL
      );

      CREATE TABLE messages (
        id            TEXT PRIMARY KEY,
        thread_id     TEXT NOT NULL REFERENCES threads(id),
        role          TEXT NOT NULL CHECK (role IN ('user','assistant')),
        content       TEXT NOT NULL,
        created_at    TEXT NOT NULL
      );

      CREATE TABLE publishes (
        thread_id     TEXT PRIMARY KEY REFERENCES threads(id),
        note_path     TEXT NOT NULL,
        content_hash  TEXT NOT NULL,
        published_at  TEXT NOT NULL
      );

      CREATE TABLE settings (
        key           TEXT PRIMARY KEY,
        value         TEXT NOT NULL
      );

      CREATE INDEX idx_resource_text_resource ON resource_text(resource_id);
      CREATE INDEX idx_highlights_resource ON highlights(resource_id);
      CREATE INDEX idx_messages_thread ON messages(thread_id);
    `,
  },
  {
    // M7: highlight kinds (docs/decisions.md 2026-07-19). Four semantic
    // kinds chosen at capture time — rose (revisit/general), sage
    // (definition), honey (quote), slate (question, what Ask defaults to).
    // The enum itself is enforced at the zod boundary (shared/schemas.ts),
    // not a SQL CHECK, to avoid ALTER TABLE ADD COLUMN CHECK-constraint
    // portability concerns across better-sqlite3's bundled SQLite versions.
    version: 2,
    sql: `
      ALTER TABLE highlights ADD COLUMN kind TEXT NOT NULL DEFAULT 'rose';

      -- Backfill: a pre-existing highlight that already opened a thread was
      -- functionally a question, even though "kind" didn't exist yet.
      -- Everything else keeps the neutral default above.
      UPDATE highlights SET kind = 'slate'
        WHERE id IN (SELECT highlight_id FROM threads);
    `,
  },
  {
    // M8: the Desk (docs/marginalia/DESIGN.md). Per-resource freeform
    // shelf position/rotation/z-order, and a single-row notepad (the desk's
    // scratch pad) with its own publish ledger — `published_hash` compares
    // against the current content so "publish" is a no-op when nothing
    // changed, mirroring the `publishes` table's idempotency for threads
    // without needing a second table for a single row.
    version: 3,
    sql: `
      CREATE TABLE shelf_state (
        resource_id   TEXT PRIMARY KEY REFERENCES resources(id),
        x             REAL NOT NULL,
        y             REAL NOT NULL,
        rotation      REAL NOT NULL DEFAULT 0,
        z_order       INTEGER NOT NULL DEFAULT 0,
        updated_at    TEXT NOT NULL
      );

      CREATE TABLE notepad (
        id              INTEGER PRIMARY KEY CHECK (id = 1),
        content         TEXT NOT NULL DEFAULT '',
        published_hash  TEXT,
        updated_at      TEXT NOT NULL
      );
    `,
  },
  {
    // M9: the Scan (docs/marginalia/DESIGN.md). Importance is a user-set
    // 1-3 star rating (0 = unset); tags are freeform per-highlight labels.
    // `positionPercent` is deliberately NOT a column here — SPEC/TASKS calls
    // for it server-*computed* from prefix+exact+suffix char offsets in
    // resource_text (annotations/position.ts), not stored, so it never goes
    // stale if resource_text itself is ever re-extracted.
    version: 4,
    sql: `
      ALTER TABLE highlights ADD COLUMN importance INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE highlight_tags (
        highlight_id  TEXT NOT NULL REFERENCES highlights(id),
        tag           TEXT NOT NULL,
        PRIMARY KEY (highlight_id, tag)
      );
    `,
  },
  {
    // M13: a plain free-text note per highlight — the reader's own voice,
    // separate from the LLM thread (docs/marginalia/TASKS.md M13, settled
    // decision 7 in CLAUDE.md: distilled notes, not transcripts — the vault
    // compiler must keep reading only `threads`/`messages`, never this
    // column; see vault/compiler.ts, unchanged by this migration).
    version: 5,
    sql: `
      ALTER TABLE highlights ADD COLUMN note TEXT NOT NULL DEFAULT '';
    `,
  },
  {
    // M14: thread panels become draggable sticky notes (docs/decisions.md
    // 2026-07-27). Stored as an offset from the panel's anchor, not an
    // absolute stage coordinate — the anchor itself moves on every page
    // turn, resize, or margin-setting change, so an absolute coordinate
    // would rot the same way M8's shelf positions would have.
    version: 6,
    sql: `
      ALTER TABLE highlights ADD COLUMN panel_dx REAL NOT NULL DEFAULT 0;
      ALTER TABLE highlights ADD COLUMN panel_dy REAL NOT NULL DEFAULT 0;
    `,
  },
  {
    // M17 "send the reading position, and don't spoil" (docs/decisions.md
    // 2026-07-28 later). Nullable: spineIndex/percent are resolved
    // client-side from epub.js (the same computation the reader already
    // does for the margin rail and TOC), not re-derived server-side from
    // the CFI string, which would mean reimplementing epub.js's own
    // idref-dependent CFI parser — the SPEC-GAP is capturing it once, at
    // the point it's already known accurately, instead of guessing at it
    // from primitives on the server. A pre-M17 row (or a client that hasn't
    // reported these yet) simply has nulls, which context.ts treats as
    // "no known position" — the answer is unrestricted, not broken.
    version: 7,
    sql: `
      ALTER TABLE reading_state ADD COLUMN spine_index INTEGER;
      ALTER TABLE reading_state ADD COLUMN percent REAL;
    `,
  },
  {
    // M17 "surface silent windowing": a nullable per-message note, set only
    // on an assistant answer that was grounded in a window of the book
    // (later, a digest) rather than the whole text — the transparency
    // requirement decisions.md 2026-07-28 (later) calls non-negotiable.
    version: 8,
    sql: `
      ALTER TABLE messages ADD COLUMN context_note TEXT;
    `,
  },
  {
    // M17 usage ledger (docs/decisions.md 2026-07-28 later): one row per
    // LLM call, written from the single `withUsageLedger` seam wrapper
    // (llm/usage.ts) so no route or future call site can forget. Provenance
    // is always 'reported' or 'estimated' in practice today — see the
    // SPEC-GAP note on UsageProvenance in usage.ts.
    version: 9,
    sql: `
      CREATE TABLE llm_usage (
        id                TEXT PRIMARY KEY,
        provider          TEXT NOT NULL,
        model             TEXT NOT NULL,
        operation         TEXT NOT NULL,
        input_tokens      INTEGER NOT NULL,
        output_tokens     INTEGER NOT NULL,
        cache_read_tokens INTEGER,
        cost_usd          REAL,
        provenance        TEXT NOT NULL,
        duration_ms       INTEGER NOT NULL,
        created_at        TEXT NOT NULL
      );

      CREATE INDEX idx_llm_usage_created ON llm_usage(created_at);
    `,
  },
  {
    // M17 "the digest" (docs/decisions.md 2026-07-28 later): chapter is the
    // storage unit, so coverage (which chapters have rows) *is* the
    // resumability/gap-tracking mechanism — no separate cursor column.
    // Re-digesting a chapter is a plain REPLACE, making a re-scan
    // idempotent by construction. `digest_runs` is a single current-run row
    // per resource (same singleton pattern as `notepad`/`shelf_state`) that
    // exists only to drive the rate-limit pause/resume UX and pre-flight
    // messaging — it is not consulted for coverage.
    version: 10,
    sql: `
      CREATE TABLE chapter_digests (
        resource_id   TEXT NOT NULL REFERENCES resources(id),
        spine_index   INTEGER NOT NULL,
        summary       TEXT NOT NULL,
        themes        TEXT NOT NULL DEFAULT '[]',
        characters    TEXT NOT NULL DEFAULT '[]',
        source_hash   TEXT NOT NULL,
        generated_at  TEXT NOT NULL,
        PRIMARY KEY (resource_id, spine_index)
      );

      CREATE TABLE book_digests (
        resource_id   TEXT PRIMARY KEY REFERENCES resources(id),
        synopsis      TEXT NOT NULL,
        cast          TEXT NOT NULL DEFAULT '[]',
        themes        TEXT NOT NULL DEFAULT '[]',
        generated_at  TEXT NOT NULL
      );

      CREATE TABLE digest_runs (
        resource_id   TEXT PRIMARY KEY REFERENCES resources(id),
        spine_start   INTEGER NOT NULL,
        spine_end     INTEGER NOT NULL,
        status        TEXT NOT NULL,
        failed_spine_indices TEXT NOT NULL DEFAULT '[]',
        resumes_at    TEXT,
        last_error    TEXT,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL
      );
    `,
  },
  {
    // M17 "the context ladder": depth is remembered per book. Empty string
    // means "unset" — the route computes the actual default (Digest once
    // the book has one, Full otherwise) rather than baking that policy into
    // a stored value that would need a migration if the default ever
    // changes.
    version: 11,
    sql: `
      CREATE TABLE resource_ai_settings (
        resource_id           TEXT PRIMARY KEY REFERENCES resources(id),
        context_ladder_depth  TEXT NOT NULL DEFAULT '',
        updated_at            TEXT NOT NULL
      );
    `,
  },
  {
    // M17 "answer transparency": non-negotiable per decisions.md 2026-07-28
    // (later) — every answer records which ladder depth it used and, for
    // Digest, which chapters fed it, and that record must survive a reload
    // (unlike the live-only context_usage SSE field). Nullable: pre-M17
    // messages and the "off"/"full" depths (context_chapters stays '[]')
    // simply have nothing to show.
    version: 12,
    sql: `
      ALTER TABLE messages ADD COLUMN context_depth TEXT;
      ALTER TABLE messages ADD COLUMN context_chapters TEXT NOT NULL DEFAULT '[]';
    `,
  },
  {
    // M18 "chapter labels on the coverage tiles": the digest's map step
    // (build.ts) now also emits a short descriptive title per chapter —
    // no new pipeline, a field on the existing call. Nullable so existing
    // digested chapters (generated before this column existed) just show
    // the positional fallback until re-digested; there is no backfill.
    version: 13,
    sql: `
      ALTER TABLE chapter_digests ADD COLUMN title TEXT;
    `,
  },
  {
    // M19 "provider profiles and roles" (docs/decisions.md 2026-07-29 later):
    // the single global provider config becomes a *profile*, and two named
    // *roles* (query, digest) point at profiles rather than each call site
    // reading the settings table directly. Migration must be silent — the
    // INSERT below reads whatever is already in `settings` (falling back to
    // the same defaults settings/store.ts's DEFAULTS uses, in case a key was
    // never written) and both roles point at the resulting profile, so
    // nobody has to reconfigure anything. llm_usage gains `role` (nullable —
    // pre-M19 rows genuinely have none) and `resource_id` (nullable — the
    // desk notepad's extract calls aren't tied to one book) so the Usage
    // divider can answer "which model, for which book".
    version: 14,
    sql: `
      CREATE TABLE provider_profiles (
        id                     TEXT PRIMARY KEY,
        name                   TEXT NOT NULL,
        provider               TEXT NOT NULL,
        anthropic_model        TEXT NOT NULL DEFAULT '',
        anthropic_api_key      TEXT NOT NULL DEFAULT '',
        claude_agent_model     TEXT NOT NULL DEFAULT '',
        openai_base_url        TEXT NOT NULL DEFAULT '',
        openai_model           TEXT NOT NULL DEFAULT '',
        openai_api_key         TEXT NOT NULL DEFAULT '',
        openai_context_tokens  TEXT NOT NULL DEFAULT '32768',
        created_at             TEXT NOT NULL,
        updated_at             TEXT NOT NULL
      );

      CREATE TABLE provider_roles (
        role        TEXT PRIMARY KEY,
        profile_id  TEXT REFERENCES provider_profiles(id)
      );

      INSERT INTO provider_profiles
        (id, name, provider, anthropic_model, anthropic_api_key, claude_agent_model,
         openai_base_url, openai_model, openai_api_key, openai_context_tokens,
         created_at, updated_at)
      VALUES (
        'default',
        'Default',
        COALESCE((SELECT value FROM settings WHERE key = 'provider'), 'anthropic'),
        COALESCE((SELECT value FROM settings WHERE key = 'anthropic_model'), 'claude-opus-4-8'),
        COALESCE((SELECT value FROM settings WHERE key = 'anthropic_api_key'), ''),
        COALESCE((SELECT value FROM settings WHERE key = 'claude_agent_model'), 'claude-sonnet-5'),
        COALESCE((SELECT value FROM settings WHERE key = 'openai_base_url'), ''),
        COALESCE((SELECT value FROM settings WHERE key = 'openai_model'), ''),
        COALESCE((SELECT value FROM settings WHERE key = 'openai_api_key'), ''),
        COALESCE((SELECT value FROM settings WHERE key = 'openai_context_tokens'), '32768'),
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      );

      INSERT INTO provider_roles (role, profile_id) VALUES ('query', 'default');
      INSERT INTO provider_roles (role, profile_id) VALUES ('digest', 'default');

      ALTER TABLE llm_usage ADD COLUMN role TEXT;
      ALTER TABLE llm_usage ADD COLUMN resource_id TEXT REFERENCES resources(id);

      CREATE INDEX idx_llm_usage_resource ON llm_usage(resource_id);
    `,
  },
  {
    // M19.5 "the digest splits into a plot layer and a thematic layer"
    // (docs/decisions.md 2026-07-29 later): plot is `chapter_digests`/
    // `book_digests`, unchanged by this migration — the existing rows
    // simply *become* the plot layer, no re-digest required. Thematic is
    // new: per chapter *per brief*, cached by (resource, chapter, brief),
    // and expected to be cheap and re-run often, so it gets its own run-
    // tracking table rather than sharing `digest_runs` (a thematic run is
    // keyed by which brief it ran under; a plot run isn't).
    //
    // `resource_briefs` holds the reader's one standing angle per book —
    // editable in place, no history kept. `thematic_digests` snapshots the
    // brief's text and a hash of it alongside the analysis it produced, so
    // a later change to the live brief can be detected (hash mismatch =
    // stale) without losing the ability to show "the brief in force" for
    // analysis already on screen.
    version: 15,
    sql: `
      CREATE TABLE resource_briefs (
        resource_id   TEXT PRIMARY KEY REFERENCES resources(id),
        text          TEXT NOT NULL,
        updated_at    TEXT NOT NULL
      );

      CREATE TABLE thematic_digests (
        resource_id   TEXT NOT NULL REFERENCES resources(id),
        spine_index   INTEGER NOT NULL,
        brief_hash    TEXT NOT NULL,
        brief_text    TEXT NOT NULL,
        analysis      TEXT NOT NULL,
        themes        TEXT NOT NULL DEFAULT '[]',
        questions     TEXT NOT NULL DEFAULT '[]',
        generated_at  TEXT NOT NULL,
        PRIMARY KEY (resource_id, spine_index)
      );

      CREATE TABLE thematic_runs (
        resource_id           TEXT PRIMARY KEY REFERENCES resources(id),
        spine_start           INTEGER NOT NULL,
        spine_end             INTEGER NOT NULL,
        brief_hash            TEXT NOT NULL,
        status                TEXT NOT NULL,
        failed_spine_indices  TEXT NOT NULL DEFAULT '[]',
        resumes_at            TEXT,
        last_error            TEXT,
        created_at            TEXT NOT NULL,
        updated_at            TEXT NOT NULL
      );
    `,
  },
  {
    // M19.5 "spoiler-safe digest display" (docs/decisions.md 2026-07-29
    // later): the book-level synopsis/cast/themes are a reduce over every
    // digested chapter, so they inherently spoil past the reader's
    // bookmark. This caches the *second*, bookmark-bounded reduce — only
    // one snapshot per resource is kept (the most recent), regenerated
    // lazily (see api/digest.ts) rather than on every request.
    version: 16,
    sql: `
      CREATE TABLE book_digest_snapshots (
        resource_id      TEXT PRIMARY KEY REFERENCES resources(id),
        up_to_spine_index INTEGER NOT NULL,
        synopsis         TEXT NOT NULL,
        cast             TEXT NOT NULL,
        themes           TEXT NOT NULL,
        generated_at     TEXT NOT NULL
      );
    `,
  },
  {
    // M19.5 "the semantic scan: two layers" (docs/decisions.md 2026-07-29
    // later): the Mine layer's theme signal — themes tagged onto a highlight
    // (its quote + note + thread) by an extract pass against the thematic
    // layer's vocabulary (core/src/digest/themeTagging.ts). Same shape as
    // `highlight_tags` (M9) — a highlight's own reader-authored tags and its
    // model-tagged themes are deliberately separate tables, never merged,
    // since one is reader-authored and the other is a model proposal.
    version: 17,
    sql: `
      CREATE TABLE highlight_themes (
        highlight_id  TEXT NOT NULL REFERENCES highlights(id),
        theme         TEXT NOT NULL,
        PRIMARY KEY (highlight_id, theme)
      );
    `,
  },
  {
    // M19.6 "annotations are resizable": persisted per highlight exactly
    // like panel_dx/panel_dy already are, but nullable — NULL means "use
    // the panel's default size" (the existing `min(340px, ...)` CSS cap),
    // not zero, which would mean an invisible panel.
    version: 18,
    sql: `
      ALTER TABLE highlights ADD COLUMN panel_width REAL;
      ALTER TABLE highlights ADD COLUMN panel_height REAL;
    `,
  },
  {
    // M19.6 "page numbers, book-wide and stable" (decisions.md 2026-07-30):
    // a cache for epub.js's book.locations.save() blob. Not a column on
    // resources — resources are immutable-on-import (settled decision 5)
    // and this is a derived cache generated *after* import, not part of the
    // resource itself, same reasoning book_digest_snapshots already follows
    // as its own table. The server never parses `locations` — epub.js is a
    // web/-only dependency (SPEC: the server has no EPUB renderer) — so it
    // stays an opaque string all the way through.
    version: 19,
    sql: `
      CREATE TABLE resource_locations (
        resource_id   TEXT PRIMARY KEY REFERENCES resources(id),
        locations     TEXT NOT NULL,
        generated_at  TEXT NOT NULL
      );
    `,
  },
  {
    // M19.7 "response length is per role" (decisions.md 2026-07-30 "the
    // global overhaul"): `maxResponseTokens` moves off the flat `settings`
    // table onto `provider_roles`, since one profile can serve both roles
    // and a per-profile length couldn't express "same model, longer
    // digests" — decided pre-emptively in the 2026-07-28 entry, actually
    // built here. Backfilled from whatever the global setting already was
    // (not the bare column default) so existing values genuinely carry
    // over, the same COALESCE-from-settings trick migration 14 used for the
    // provider config itself.
    version: 20,
    sql: `
      ALTER TABLE provider_roles ADD COLUMN max_response_tokens INTEGER NOT NULL DEFAULT 8192;

      UPDATE provider_roles
        SET max_response_tokens = CAST(
          COALESCE((SELECT value FROM settings WHERE key = 'max_response_tokens'), '8192') AS INTEGER
        );
    `,
  },
  {
    // M21 (AUDIO.md "Data model"): per-resource listening state. `book_cast`
    // is not created here — it belongs to M22 (multi-voice), and this
    // migration only builds what M21's single-voice slice actually uses.
    version: 21,
    sql: `
      CREATE TABLE audio_state (
        resource_id     TEXT PRIMARY KEY REFERENCES resources(id),
        narrator_voice  TEXT NOT NULL DEFAULT '',
        voice_mode      TEXT NOT NULL DEFAULT 'single' CHECK (voice_mode IN ('single','multi')),
        speed           REAL NOT NULL DEFAULT 1.0,
        cast_scanned_at TEXT,
        updated_at      TEXT NOT NULL
      );
    `,
  },
  {
    // M22 (AUDIO.md "Data model" + "Casting"): `book_cast`, verbatim per the
    // spec's schema. `narrator_gender` lands on `book_digests` and
    // `book_digest_snapshots` too — the digest's book-level reduce is pass 1
    // of the cast scan (decisions.md 2026-07-28), and the reduce step now
    // also names the narrator's gender so voice assignment doesn't have to
    // guess it. Both `cast` columns already store a loosely-typed JSON blob
    // (no column change needed for the richer per-character shape).
    version: 22,
    sql: `
      CREATE TABLE book_cast (
        id            TEXT PRIMARY KEY,
        resource_id   TEXT NOT NULL REFERENCES resources(id),
        name          TEXT NOT NULL,
        aliases       TEXT NOT NULL DEFAULT '[]',
        gender        TEXT NOT NULL,
        age_hint      TEXT NOT NULL,
        description   TEXT NOT NULL DEFAULT '',
        voice_id      TEXT NOT NULL DEFAULT '',
        voice_locked  INTEGER NOT NULL DEFAULT 0,
        sort_order    INTEGER NOT NULL DEFAULT 0,
        UNIQUE (resource_id, name)
      );

      ALTER TABLE book_digests ADD COLUMN narrator_gender TEXT NOT NULL DEFAULT 'unknown';
      ALTER TABLE book_digest_snapshots ADD COLUMN narrator_gender TEXT NOT NULL DEFAULT 'unknown';
    `,
  },
  {
    // M22.5 H ("which model actually answered, and what it really cost",
    // decisions.md 2026-08-04): four columns, all additive.
    // `message_id`/`profile_id` are the actual size of the task — without
    // them there's no way to join a ledger row to the answer it produced,
    // or to tell a local Ollama profile apart from a hosted OpenRouter one
    // (both `provider = 'openai-compatible'`). `model_source` records
    // whether `model` is what the endpoint echoed or only what we asked
    // for. `cost_basis` is the fix for "the one cost the ledger reports is
    // the one you are not billed for": billed (keyed Anthropic API),
    // notional (the Agent SDK's subscription figure — never charged), or
    // none (local). Backfilled from `provider`, the only signal pre-
    // migration rows have — a claude-agent row's non-null cost_usd was
    // always notional; an anthropic row's null cost_usd was real, unpriced
    // spend (anthropic.ts never populated it), not "free", so it backfills
    // to 'unpriced' rather than 'none'.
    version: 23,
    sql: `
      ALTER TABLE llm_usage ADD COLUMN message_id TEXT REFERENCES messages(id);
      ALTER TABLE llm_usage ADD COLUMN profile_id TEXT REFERENCES provider_profiles(id);
      ALTER TABLE llm_usage ADD COLUMN model_source TEXT NOT NULL DEFAULT 'configured';
      ALTER TABLE llm_usage ADD COLUMN cost_basis TEXT NOT NULL DEFAULT 'none';

      UPDATE llm_usage SET cost_basis = CASE
        WHEN provider = 'claude-agent' THEN 'notional'
        WHEN provider = 'anthropic' THEN 'unpriced'
        ELSE 'none'
      END;

      CREATE INDEX idx_llm_usage_message ON llm_usage(message_id);
      CREATE INDEX idx_llm_usage_profile ON llm_usage(profile_id);
    `,
  },
  {
    // M24.5 "themes worth colouring" (decisions.md, split out of M24
    // 2026-08-14): a distillation pass folds a book's dozens of per-chapter
    // theme strings under ~6-8 book-level themes, keyed to a colour a reader
    // can actually hold in their head. `canonical_themes` is library-wide —
    // not scoped to a resource, unlike every other table here — because the
    // same book-level theme ("Isolation") is meant to be recognised as one
    // entry across every book that surfaces it (TASKS.md M24.5 §3), matched
    // by the same slug/alias/Levenshtein rule vault/concepts.ts already uses
    // for vault concepts (settled decision 6: canonical themes live in
    // SQLite, never the vault, so this stays independent of that table).
    // `color_index` is assigned once, at creation, and never recomputed —
    // TASKS.md's "rebuilding a digest does not reshuffle the colours" is
    // true *because* a rebuild re-matches by name onto the same row rather
    // than re-deriving a colour from scratch.
    version: 24,
    sql: `
      CREATE TABLE canonical_themes (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        slug          TEXT NOT NULL UNIQUE,
        color_index   INTEGER NOT NULL,
        created_at    TEXT NOT NULL
      );

      CREATE TABLE book_themes (
        resource_id         TEXT NOT NULL REFERENCES resources(id),
        canonical_theme_id  TEXT NOT NULL REFERENCES canonical_themes(id),
        generated_at        TEXT NOT NULL,
        PRIMARY KEY (resource_id, canonical_theme_id)
      );

      CREATE TABLE theme_parents (
        resource_id         TEXT NOT NULL REFERENCES resources(id),
        chapter_theme       TEXT NOT NULL,
        canonical_theme_id  TEXT NOT NULL REFERENCES canonical_themes(id),
        PRIMARY KEY (resource_id, chapter_theme)
      );

      CREATE INDEX idx_book_themes_resource ON book_themes(resource_id);
      CREATE INDEX idx_theme_parents_resource ON theme_parents(resource_id);
    `,
  },
  {
    // M26 "Codex CLI as a fourth provider" (decisions.md 2026-08-25): the
    // fourth provider needs its own model field on the profile, same shape
    // as `claude_agent_model` above — a subscription CLI provider names a
    // model but never a key, so there's no paired `_api_key` column here.
    version: 25,
    sql: `
      ALTER TABLE provider_profiles ADD COLUMN codex_model TEXT NOT NULL DEFAULT '';
    `,
  },
  {
    // M30 C "the Define button": a definition rides on the highlight it was
    // looked up for, as two columns rather than a table of its own.
    //
    // ⚠️ This is the shape M30 D's glossary depends on. The glossary is a
    // *filtered view* — "sage highlights in this book whose definition isn't
    // empty" — and a `definitions` (or `glossary`) table would be a second
    // source of truth that goes stale the moment a highlight is deleted.
    // Living on the row means deleteHighlight already cleans it up, with no
    // cascade to write and none to forget.
    //
    // `definition_source` records *which of Define's two paths answered* —
    // 'dictionary' (the bundled WordNet, offline) or 'digest' (the capped
    // M17 digest-rung call). It is shown to the reader, not just logged:
    // "what the dictionary says" and "what this book seems to mean by it"
    // are different claims and must not look alike. Empty string means no
    // definition, matching `definition`'s own default — never NULL, so the
    // glossary's filter is one predicate rather than two.
    version: 26,
    sql: `
      ALTER TABLE highlights ADD COLUMN definition TEXT NOT NULL DEFAULT '';
      ALTER TABLE highlights ADD COLUMN definition_source TEXT NOT NULL DEFAULT '';
    `,
  },
  {
    // M32 B "your own chapter-level questions" (decisions.md 2026-08-24,
    // TASKS.md M32): the one genuinely new storage shape the milestone needs
    // — a question about a chapter *as a whole*, with nothing to anchor to
    // (every highlight requires an anchor; see shared/anchorText.ts and
    // CLAUDE.md's engineering discipline). One row per chapter: `question` is
    // the reader's own prompt, `note` is the answer-space, reusing the
    // highlight note's plain-text/autosave shape (highlights.note, M13)
    // rather than inventing a second editing model.
    version: 27,
    sql: `
      CREATE TABLE chapter_questions (
        resource_id   TEXT NOT NULL REFERENCES resources(id),
        spine_index   INTEGER NOT NULL,
        question      TEXT NOT NULL,
        note          TEXT NOT NULL DEFAULT '',
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL,
        PRIMARY KEY (resource_id, spine_index)
      );
    `,
  },
  {
    // M34 §0a "measurements first" (decisions.md 2026-08-31, TASKS.md M34):
    // instrumentation, not a feature — nothing renders this column yet.
    //
    // `api/digest.ts`'s chapter-anchor route is a bare
    // `locateQuoteAnchor(...) ?? chapterStartAnchor(...)`, so a posed
    // question whose quote the model paraphrased silently anchors at the
    // chapter's opening line instead — indistinguishable, after the fact,
    // from one that located exactly. M35 §B is sized by how often that
    // happens, and that number is not knowable by argument. This column is
    // where it accrues while M34 §A–§D are built.
    //
    // 'quote' = the model's verbatim quote was found in the chapter text;
    // 'chapter_start' = it wasn't, and the anchor fell back to the opening.
    // '' is every reader-made highlight — never NULL, matching
    // `definition_source`'s shape (migration 26) so a future filter over
    // machine-made anchors stays one predicate.
    version: 28,
    sql: `
      ALTER TABLE highlights ADD COLUMN anchor_source TEXT NOT NULL DEFAULT '';
    `,
  },
  {
    // M34 §A7 ("surface the cache split in the usage ledger"): the ledger
    // already recorded cache *reads* (cache_read_tokens); a call that writes
    // a cache entry but is never read back — a book's first question at a
    // ladder rung — spent real tokens creating it, and until now that cost
    // was invisible rather than merely small. NULL (not 0), matching
    // cache_read_tokens' own shape: most providers never report this.
    version: 29,
    sql: `
      ALTER TABLE llm_usage ADD COLUMN cache_creation_tokens INTEGER;
    `,
  },
  {
    // M34 §B5 "a lookahead / spoilers toggle": independent of the
    // Off/Digest/Full depth (ContextLadderDepth already lives on this same
    // table) — someone rereading a finished book wants no mask at any rung,
    // someone mid-book wants one at every rung, and those are two different
    // settings. 0/1 rather than TEXT, matching the boolean it is; off by
    // default (0), same "unset reads as the conservative default" shape
    // context_ladder_depth's own '' uses.
    version: 30,
    sql: `
      ALTER TABLE resource_ai_settings ADD COLUMN lookahead INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    // M34 §D "transparency keeps up" (TASKS.md): §C made the Digest rung's
    // grounding narrower and variable (a ranked few thematic essays, not
    // every chapter) and §B added a mask that can silently withhold chapters
    // — decisions.md 2026-07-28 (later) already ruled that grounding on a
    // fraction of the book without saying so "just looks like the model got
    // worse". `context_chapters` (migration 12) only ever recorded
    // plot-digest chapters; this pairs it with the thematic selection.
    //
    // `context_thematic_chapters` mirrors `context_chapters`' own shape —
    // TEXT NOT NULL DEFAULT '[]', never NULL, since "no thematic chapters"
    // is itself meaningful (off/full rungs, or a digest answer with no
    // thematic layer yet).
    //
    // `masked` records whether §B5's lookahead toggle was OFF (i.e. the
    // mask was applied) at the moment *this* answer was generated — a
    // per-message fact, not the current value of the resource's own sticky
    // setting, which can change after the fact. NULL (not 0/1) for every
    // pre-M34-§D message, matching `context_depth`'s own "unrecorded" shape
    // — an old answer's mask state was never measured, so it reads as
    // unknown rather than a guessed "unmasked".
    version: 31,
    sql: `
      ALTER TABLE messages ADD COLUMN context_thematic_chapters TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE messages ADD COLUMN masked INTEGER;
    `,
  },
  {
    // M35 §A1 "offsets, stored" (TASKS.md, decisions.md 2026-08-31 amendment
    // to settled decision 11): a character offset into `resource_text`
    // cannot rot — the resource is immutable on import (decision 5), so only
    // the *rendered page* repaginates, never the source string.
    // `chapterAnchor.ts`'s `locateQuoteAnchor` and `sectionOffsets.ts`'s
    // `locateAnchor` already compute exactly this offset and used to throw
    // it away; this is where it's kept.
    //
    // Nullable, no default: NULL means "never located" (a legacy row from
    // before this migration, or a highlight whose text genuinely isn't
    // findable) — the same designed "unanchored" state the reader can
    // already see, not an error. §A2: this is stored *alongside*, never
    // instead of, `exact`/`prefix`/`suffix` — the client still paints the
    // mark from those, because the server's plain-text extraction and the
    // rendered DOM aren't the same string. Server-only for now, same as
    // `anchor_source` (migration 28): nothing renders it yet.
    version: 32,
    sql: `
      ALTER TABLE highlights ADD COLUMN "offset" INTEGER;
      ALTER TABLE highlights ADD COLUMN length INTEGER;
    `,
  },
  {
    // M35 §C4 "themes carry quotes": `thematic_digests.themes` changes shape
    // (string[] -> {name, quotes: string[]}[]) *and* its contents are
    // rewritten by §C3b's naming-prompt fix, so a migrated row would carry
    // the old prompt's theses in the new shape — the worst of both.
    // ⚠️ Decided 2026-08-31 by the operator: drop and re-run, do not
    // migrate. Only 3 thematic rows exist library-wide at the time this was
    // decided, so the cost is minutes of local inference, paid by the
    // operator re-running the thematic pass — not by this migration, which
    // only clears the stale rows.
    //
    // `book_themes` and `theme_parents` are cleared too: both are keyed on
    // the old theme-name strings distillation grouped, so leaving them would
    // point book-level themes at children that no longer exist once the
    // thematic pass re-runs under the new prompt. `canonical_themes` is
    // deliberately untouched — `canonicalThemes.ts`'s own comment on
    // `replaceBookThemes` is explicit that those rows are library-wide
    // memory (the colour assignments), not any one resource's to own, and
    // nothing about this migration invalidates that memory.
    version: 33,
    sql: `
      DELETE FROM thematic_digests;
      DELETE FROM book_themes;
      DELETE FROM theme_parents;
    `,
  },
  {
    // M35 §D1 "an annotation may have many anchors": the W3C Web Annotation
    // model has one body and one-or-more targets (CLAUDE.md's engineering
    // discipline already says so) — `thread_anchors` is that, added
    // *additively*. `threads.highlight_id` stays UNIQUE and stays the
    // primary anchor, so no existing read path changes; this is only ever
    // consulted by code that needs the *other* anchors (deleteHighlight's
    // promote-on-delete, the client's `< >` traversal, §C5's multi-quote
    // themes).
    //
    // Junction-table shape, matching `highlight_tags`/`highlight_themes` in
    // this file's own neighbourhood: composite primary key, plain
    // `REFERENCES`, no `ON DELETE` — every cascade in this codebase is
    // handled by hand in application code (`annotations/highlights.ts`'s
    // `deleteHighlight`), consistent with `foreign_keys = ON` (db.ts).
    // Indexed on `highlight_id`, not `thread_id`: the hot path is "which
    // thread (if any) does this highlight anchor", not "list a thread's
    // anchors" (which is rare — one thread, a handful of anchors, a table
    // scan of a few rows is free).
    //
    // Backfilled one row per existing thread (`ordinal` 0, the only anchor
    // it has) — every thread that exists before this migration keeps
    // exactly the anchor it already had, so `deleteHighlight`'s cascade
    // behaviour is provably unchanged for all pre-existing data.
    version: 34,
    sql: `
      CREATE TABLE thread_anchors (
        thread_id     TEXT NOT NULL REFERENCES threads(id),
        highlight_id  TEXT NOT NULL REFERENCES highlights(id),
        ordinal       INTEGER NOT NULL,
        PRIMARY KEY (thread_id, highlight_id)
      );
      CREATE INDEX idx_thread_anchors_highlight ON thread_anchors(highlight_id);

      INSERT INTO thread_anchors (thread_id, highlight_id, ordinal)
      SELECT id, highlight_id, 0 FROM threads;
    `,
  },
  {
    // M35 §C5 "themes carry quotes -> highlight rows": a machine-proposed
    // theme quote rides on a highlight row, same precedent as migration 26's
    // `definition` ("a definition rides on the highlight it was looked up
    // for, as two columns rather than a table of its own" — see that
    // migration's own comment). `origin` is the discriminator: 'reader' for
    // everything a highlight has ever meant until now, 'thematic' for a row
    // the thematic pass created with no reader action at all.
    //
    // Never NULL, defaulting to 'reader' — the overwhelmingly common case,
    // and every existing row genuinely *is* reader-made, so the backfill a
    // DEFAULT gives every pre-existing row for free is also the correct
    // value, not just a safe placeholder.
    //
    // ⚠️ Not `kind` (settled decision 16: "a highlight kind's identity is
    // its slot, not its presentation" — rose/sage/honey/slate are permanent
    // stored values with reader-facing labels, an orthogonal axis to who
    // proposed the row). §C6's single exported predicate (one per runtime —
    // server `annotations/highlightOrigin.ts`, client
    // `highlights/highlightOrigin.ts`) is what every consumer filters
    // through, exactly the shape `glossaryEntries` already set for
    // `definition`.
    version: 35,
    sql: `
      ALTER TABLE highlights ADD COLUMN origin TEXT NOT NULL DEFAULT 'reader';
    `,
  },
  {
    // M35 §C7 "a reader-facing show/hide toggle for thematic quotes,
    // defaulting to off": the exact mechanism M34 §B5's `lookahead` column
    // already established on this same table (migration 30) — a per-book
    // 0/1, off by default, independent of every other setting here. "Only my
    // own marks" is the reasonable expectation until the reader opts in.
    version: 36,
    sql: `
      ALTER TABLE resource_ai_settings ADD COLUMN show_thematic_quotes INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    // Found live 2026-09-01: on at least one machine, `pragma user_version`
    // reported 36 (so `runMigrations` never retried migration 36) while
    // `resource_ai_settings` genuinely had no `show_thematic_quotes` column
    // — every read of it (`thematicQuoteVisibility.ts`'s `getShowThematicQuotes`,
    // called from the reader's own `GET /:id/highlights`) threw
    // `no such column`, which `fetchHighlights` on the client swallows as
    // `if (!res.ok) return [];` — so every highlight a reader had ever made
    // silently vanished from the reader on the next load while the
    // resource-list highlight count (a separate query, unaffected) kept
    // reporting the true number. However migration 36 actually failed to
    // leave its column behind, a version-gated migration can't self-heal by
    // re-running it (the version guard is what skips it) — this checks
    // `resource_ai_settings`'s own columns at run time and only adds the
    // column if it's still missing, so it's a safe no-op on every database
    // where migration 36 genuinely did apply.
    version: 37,
    run: (database) => {
      const columns = database.prepare("PRAGMA table_info(resource_ai_settings)").all() as { name: string }[];
      if (columns.some((c) => c.name === "show_thematic_quotes")) return;
      database.exec("ALTER TABLE resource_ai_settings ADD COLUMN show_thematic_quotes INTEGER NOT NULL DEFAULT 0;");
    },
  },
  {
    // M37 §A "the thematic substrate": a brief-blind, one-time pass per
    // chapter — verbatim passages and the chapter's claims/tensions — kept
    // separate from `thematic_digests` on purpose. `thematic_digests` is
    // keyed on `brief_hash` because it *is* the brief's reading; this table
    // is keyed the way `chapter_digests` (migration 10) is keyed: on
    // `source_hash` alone, never on the brief, since re-running under a new
    // brief must not force this table to regenerate (that's the whole
    // problem M37 exists to fix). Row existence is coverage, same as
    // `chapter_digests` — resources are immutable on import (settled
    // decision 5), so a chapter's `source_hash` never has occasion to change
    // out from under an existing row.
    version: 38,
    sql: `
      CREATE TABLE chapter_substrate (
        resource_id   TEXT NOT NULL REFERENCES resources(id),
        spine_index   INTEGER NOT NULL,
        passages      TEXT NOT NULL DEFAULT '[]',
        claims        TEXT NOT NULL DEFAULT '[]',
        source_hash   TEXT NOT NULL,
        generated_at  TEXT NOT NULL,
        PRIMARY KEY (resource_id, spine_index)
      );
    `,
  },
  {
    // M39 §D1 (PDF.md §5/§6, settled decision 18): two independent axes on
    // `resources`, neither one a "scanned" kind value. `kind` is genre-only
    // (prose | document), selecting a digest prompt/schema pair in build.ts
    // and nothing else; `text_layer` is "does this resource have extracted
    // text at all", set to 0 only by a PDF that fails §6's >50%-of-pages
    // scan test. SQLite backfills every existing row to the column DEFAULT
    // on ADD COLUMN, so every pre-existing resource (all EPUBs) becomes
    // 'prose' / text_layer=1 for free — exactly the D1 backfill this asks
    // for, with no separate UPDATE needed.
    version: 39,
    sql: `
      ALTER TABLE resources ADD COLUMN kind TEXT NOT NULL DEFAULT 'prose';
      ALTER TABLE resources ADD COLUMN text_layer INTEGER NOT NULL DEFAULT 1;
    `,
  },
  {
    // M39 §D2 (PDF.md §5): a `document`-kind chapter/book digest produces
    // fields a `prose` one doesn't (contributions/methods/findings/
    // limitations; keyClaims/methods) — stored as one nullable JSON column
    // per table rather than four/two new columns each, since exactly one of
    // "prose digest" or "document digest" shape applies to a given row and
    // nothing here is ever queried by an individual field. NULL for every
    // `prose` digest (the overwhelming majority, and every row that
    // predates this column).
    version: 40,
    sql: `
      ALTER TABLE chapter_digests ADD COLUMN document_fields TEXT;
      ALTER TABLE book_digests ADD COLUMN document_fields TEXT;
    `,
  },
  {
    // M40 §B3 (PDF.md §7.3): a PDF highlight has no CFI, and SQLite can't
    // relax a NOT NULL constraint in place — this is the table-rebuild this
    // codebase has never needed before (all 40 prior migrations are
    // additive: CREATE TABLE, ALTER TABLE ADD COLUMN, or a targeted DELETE).
    // Every other column is copied through unchanged, in the exact order
    // the 9 additive migrations since v1 (kind, importance, note, panel_dx/
    // dy, panel_width/height, definition/definition_source, anchor_source,
    // "offset"/length, origin) left it.
    //
    // ⚠️ `requiresForeignKeysOff: true` below is load-bearing, confirmed
    // live rather than assumed: `DROP TABLE highlights` throws "FOREIGN KEY
    // constraint failed" under `foreign_keys = ON` while `threads`,
    // `thread_anchors`, `highlight_tags` and `highlight_themes` still hold
    // rows referencing it — SQLite really does enforce that, unlike the
    // first pass at this migration assumed. The toggle can't happen from
    // inside this `run:` function, though — `PRAGMA foreign_keys` is a
    // documented no-op while a transaction is open, and every migration
    // here runs inside one (migrate.ts's `applyOneMigration`) — so migrate.ts's
    // `runMigrations` handles it one layer up, outside that transaction,
    // for any migration carrying this flag. `PRAGMA foreign_key_check`
    // (also there) is the row-count check's sibling: confirms the rebuild
    // didn't quietly orphan a reference.
    version: 41,
    requiresForeignKeysOff: true,
    run: (database) => {
      const before = database.prepare("SELECT COUNT(*) AS n FROM highlights").get() as { n: number };
      database.exec(`
        CREATE TABLE highlights_new (
          id            TEXT PRIMARY KEY,
          resource_id   TEXT NOT NULL REFERENCES resources(id),
          exact         TEXT NOT NULL,
          prefix        TEXT NOT NULL,
          suffix        TEXT NOT NULL,
          cfi           TEXT,
          spine_index   INTEGER NOT NULL,
          created_at    TEXT NOT NULL,
          kind          TEXT NOT NULL DEFAULT 'rose',
          importance    INTEGER NOT NULL DEFAULT 0,
          note          TEXT NOT NULL DEFAULT '',
          panel_dx      REAL NOT NULL DEFAULT 0,
          panel_dy      REAL NOT NULL DEFAULT 0,
          panel_width   REAL,
          panel_height  REAL,
          definition    TEXT NOT NULL DEFAULT '',
          definition_source TEXT NOT NULL DEFAULT '',
          anchor_source TEXT NOT NULL DEFAULT '',
          "offset"      INTEGER,
          length        INTEGER,
          origin        TEXT NOT NULL DEFAULT 'reader'
        );
        INSERT INTO highlights_new SELECT * FROM highlights;
        DROP TABLE highlights;
        ALTER TABLE highlights_new RENAME TO highlights;
        CREATE INDEX idx_highlights_resource ON highlights(resource_id);
      `);
      const after = database.prepare("SELECT COUNT(*) AS n FROM highlights").get() as { n: number };
      if (after.n !== before.n) {
        throw new Error(`highlights rebuild lost rows: ${before.n} -> ${after.n}`);
      }
      // `foreign_key_check` (unlike the boolean pragma) works fine inside a
      // transaction — checked here, before this closes, so a violation
      // throws *inside* `applyOneMigration`'s transaction and the whole
      // rebuild rolls back atomically, rather than being discovered after
      // it's already committed. migrate.ts's `requiresForeignKeysOff` handling
      // runs the same check again after commit, as a second, independent
      // safety net covering every table, not just this migration's own.
      const violations = database.pragma("foreign_key_check(highlights)") as unknown[];
      if (violations.length > 0) {
        throw new Error(`highlights rebuild left dangling foreign keys: ${JSON.stringify(violations)}`);
      }
    },
  },
  {
    // M40 §C9: the reading mode ("paginated" | "scrolled") is a per-book
    // reader setting, so it lives on `reading_state` — the one table already
    // scoped by resourceId — rather than the global `settings` table. A
    // plain additive column with a default: unlike migration 41's NOT NULL
    // relax, SQLite allows `ADD COLUMN ... DEFAULT` without a table rebuild,
    // and every row written before this migration reads as "paginated",
    // which is what it already was.
    version: 42,
    run: (database) => {
      database.exec(`ALTER TABLE reading_state ADD COLUMN flow TEXT NOT NULL DEFAULT 'paginated';`);
    },
  },
  {
    // M41 §A1 (PDF.md §7.5): which pane a `format: 'pdf'` resource opens in —
    // "reflow" (the generated EPUB) or "native" (the raw PDF) — is a reader
    // setting remembered per book, same shape as migration 42's `flow`: a
    // plain additive column with a default, no table rebuild needed.
    // Meaningless for an EPUB resource (always "reflow"); the column still
    // defaults every row so a plain read never needs a format check.
    version: 43,
    run: (database) => {
      database.exec(`ALTER TABLE reading_state ADD COLUMN render_mode TEXT NOT NULL DEFAULT 'reflow';`);
    },
  },
  {
    // M41 §A2 (PDF.md §4/§7.5): "highlights are shared between reflow and
    // native" needs a persisted page->section table — nothing before this
    // milestone needed one (M40 §D's PdfRenderer was headless and treated
    // the whole document as section 0, see NOTES.md's M40 §D SPEC-GAP).
    // One row per PDF page, built once at import time from the same
    // boundary detection `buildSections` already runs (`importPdf.ts`), so
    // it agrees with `resource_text` by construction. A fresh table, not a
    // column on an existing one — there is no existing per-page row to hang
    // it off.
    version: 44,
    run: (database) => {
      database.exec(`
        CREATE TABLE pdf_page_sections (
          resource_id   TEXT NOT NULL REFERENCES resources(id),
          page_index    INTEGER NOT NULL,
          section_index INTEGER NOT NULL,
          PRIMARY KEY (resource_id, page_index)
        );
      `);
    },
  },
  {
    // M53 (IPAD.md §4): `chatgpt-signin` names a model and never a key, like
    // `codex_model` (migration 25). Its own column rather than reusing that
    // one: a Codex CLI model and a Responses API model slug are different
    // namespaces, and a profile switched between them should keep both.
    version: 45,
    run: (database) => {
      database.exec(`ALTER TABLE provider_profiles ADD COLUMN chatgpt_model TEXT NOT NULL DEFAULT '';`);
    },
  },
  {
    // M60 (SPEC "What to publish"): what a book publishes is remembered per
    // book, on the same per-book row the lookahead and thematic-quote
    // toggles live on. Empty string means "no choice yet", read as the
    // defaults, so the defaults can change without a data migration. The
    // ledger is the projections' own: `publishes` is keyed by thread and
    // can't hold a note that has none.
    version: 46,
    run: (database) => {
      database.exec(`
        ALTER TABLE resource_ai_settings ADD COLUMN publish_options TEXT NOT NULL DEFAULT '';
        CREATE TABLE vault_projections (
          resource_id   TEXT NOT NULL REFERENCES resources(id),
          note_path     TEXT NOT NULL,
          projection    TEXT NOT NULL,
          content_hash  TEXT NOT NULL,
          published_at  TEXT NOT NULL,
          PRIMARY KEY (resource_id, note_path)
        );
      `);
    },
  },
];

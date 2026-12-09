import { createRouter, json, readJson, queryParam } from "./http.js";
import type { Db } from "../platform/db.js";
import {
  CreateChapterAnchorBodySchema,
  DigestStatusSchema,
  StartDigestBodySchema,
  StartThematicDigestBodySchema,
  ThematicStatusSchema,
  UNRESOLVABLE_CHAPTER_ANCHOR_CFI,
  UpdateBriefBodySchema,
  UpdateContextLadderBodySchema,
  UpdateChapterQuestionNoteBodySchema,
  UpdateLookaheadBodySchema,
  UpdateShowThematicQuotesBodySchema,
  UpsertChapterQuestionBodySchema,
  type DigestStatus,
  type ThematicStatus,
} from "@marginalia/shared";
import { getReadingPosition, getResourceById, getResourceTextSections } from "../library/store.js";
import { getProvider, LLMError } from "../llm/provider.js";
import { sectionLabel, sectionRangeUiLabel } from "../llm/context.js";
import { getRawSettings } from "../settings/store.js";
import { estimateDigestRun, refreshBookDigestSnapshotInBackground, runDigest } from "../digest/build.js";
import { runThematicDigest } from "../digest/thematicBuild.js";
import { runThemeTagging } from "../digest/themeTagging.js";
import { runThemeDistillation } from "../digest/themeDistillation.js";
import { listBookThemes } from "../digest/canonicalThemes.js";
import { chapterStartAnchor, locateQuoteAnchor } from "../digest/chapterAnchor.js";
import { writeDigestMarkdown, renderDigestMarkdown } from "../digest/markdown.js";
import {
  getBookDigest,
  getBookDigestSnapshot,
  getDigestRun,
  listChapterDigests,
} from "../digest/store.js";
import {
  getBrief,
  getThematicRun,
  hashBrief,
  isThematicStale,
  listThematicDigests,
  putBrief,
} from "../digest/thematicStore.js";
import {
  getStoredContextLadderDepth,
  resolveContextLadderDepth,
  setContextLadderDepth,
} from "../digest/ladder.js";
import { getLookahead, setLookahead } from "../digest/lookahead.js";
import { getShowThematicQuotes, setShowThematicQuotes } from "../digest/thematicQuoteVisibility.js";
import { isChapterVisible } from "../digest/visibility.js";
import { createHighlight, findHighlightByExact, type AnchorSource } from "../annotations/highlights.js";
import {
  getChapterQuestion,
  listChapterQuestions,
  seedChapterQuestionIfAbsent,
  setChapterQuestionNote,
  upsertChapterQuestion,
} from "../digest/chapterQuestions.js";
import { startJob } from "../jobs/registry.js";

export const digestRouter = createRouter("/api/resources");

/** `?reveal=0,3,5` — spine indices the reader has explicitly revealed this
 * session (client-tracked; never persisted server-side — "revealing is
 * per-item and does not unlock the rest", decisions.md 2026-07-29 later). */
function parseRevealedIndices(raw: unknown): Set<number> {
  if (typeof raw !== "string" || raw.length === 0) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => Number(s))
      .filter((n) => Number.isInteger(n) && n >= 0),
  );
}

export function buildDigestStatus(
  db: Db,
  resourceId: string,
  revealedSpineIndices: Set<number>,
  revealBook: boolean,
): DigestStatus {
  const resource = getResourceById(db, resourceId);
  if (!resource) throw new Error("resource not found");

  const sections = getResourceTextSections(db, resourceId).sort(
    (a, b) => a.spineIndex - b.spineIndex,
  );
  const chapterDigests = listChapterDigests(db, resourceId);
  const byIndex = new Map(chapterDigests.map((c) => [c.spineIndex, c]));
  const fullBook = getBookDigest(db, resourceId);
  const snapshot = getBookDigestSnapshot(db, resourceId);
  const run = getDigestRun(db, resourceId);
  const totalLength = sections.reduce((sum, s) => sum + s.text.length, 0);
  // M18 "chapter labels are spoilers too" (decisions.md 2026-07-29 later):
  // gate by the reader's furthest saved position, same signal M17's
  // answer-time spoiler guard uses. No bookmark at all (never opened this
  // book) is treated as "nothing revealed yet" — the conservative default —
  // rather than showing every title up front.
  const bookmarkSpineIndex = getReadingPosition(db, resourceId)?.spineIndex ?? -1;
  // M34 §B5/§B1: the per-book lookahead toggle bypasses the mask everywhere,
  // routed through the same helper every other reader-facing consumer uses.
  const noMask = getLookahead(db, resourceId);

  let cursor = 0;
  const chapters = sections.map((s, index) => {
    const digest = byIndex.get(s.spineIndex);
    const startPercent = totalLength > 0 ? cursor / totalLength : 0;
    const lengthPercent = totalLength > 0 ? s.text.length / totalLength : 0;
    cursor += s.text.length;
    const pastBookmark = s.spineIndex > bookmarkSpineIndex;
    // M19.5 "chapter entries gate exactly": summary/themes/characters/title
    // are only ever included when not past the bookmark, or explicitly
    // revealed — redacted server-side, never just hidden client-side.
    const revealed = isChapterVisible(s.spineIndex, { bookmarkSpineIndex, revealedSpineIndices, noMask });
    const showContent = Boolean(digest) && revealed;
    return {
      spineIndex: s.spineIndex,
      label: sectionLabel(s.spineIndex, resource.metadata.chapterTitles),
      chapterNumber: index + 1,
      startPercent,
      lengthPercent,
      digested: Boolean(digest),
      summary: showContent ? (digest?.summary ?? null) : null,
      themes: showContent ? (digest?.themes ?? []) : [],
      characters: showContent ? (digest?.characters ?? []) : [],
      generatedAt: digest?.generatedAt ?? null,
      title: showContent ? (digest?.title ?? null) : null,
      // Not spoiler-gated, unlike `title` above — the EPUB's own NCX title
      // (same source `ScanChapter` already surfaces via the Scan's chapter
      // dial, digested or not), so a chapter without a digest yet still
      // shows a real name instead of a bare positional fallback.
      tocTitle: resource.metadata.chapterTitles?.[String(s.spineIndex)] ?? null,
      pastBookmark,
      revealed,
    };
  });

  const chaptersPastBookmarkDigested = chapterDigests.some((c) => c.spineIndex > bookmarkSpineIndex);

  return {
    totalChapters: sections.length,
    chapters,
    book:
      fullBook || snapshot
        ? {
            safe: snapshot
              ? {
                  synopsis: snapshot.synopsis,
                  cast: snapshot.cast,
                  narratorGender: snapshot.narratorGender,
                  themes: snapshot.themes,
                  generatedAt: snapshot.generatedAt,
                }
              : null,
            // M34 §B5: lookahead on reveals the full book-level digest the
            // same way an explicit `revealBook` click already does — the
            // toggle is "no mask at any rung", not "no mask except this one".
            full:
              (revealBook || noMask) && fullBook
                ? {
                    synopsis: fullBook.synopsis,
                    cast: fullBook.cast,
                    narratorGender: fullBook.narratorGender,
                    themes: fullBook.themes,
                    generatedAt: fullBook.generatedAt,
                  }
                : null,
            hasMoreToReveal: chaptersPastBookmarkDigested && !noMask,
          }
        : null,
    run: run
      ? {
          spineStart: run.spineStart,
          spineEnd: run.spineEnd,
          status: run.status,
          failedSpineIndices: run.failedSpineIndices,
          resumesAt: run.resumesAt,
          lastError: run.lastError,
          updatedAt: run.updatedAt,
        }
      : null,
  };
}

digestRouter.get("/:id/digest", (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const bookmarkSpineIndex = getReadingPosition(db, resource.id)?.spineIndex ?? -1;
  // M29 (decisions.md 2026-08-22): fire-and-forget, not awaited — see
  // refreshBookDigestSnapshotInBackground's own comment for why this used to
  // block (and sometimes fail) the whole digest-open response. The response
  // below always carries whatever snapshot already exists; a fresher one
  // lands on a later open/poll once the background refresh completes.
  const provider = getProvider(db, "digest", "digest", resource.id);
  refreshBookDigestSnapshotInBackground(db, provider, resource, bookmarkSpineIndex);

  const revealed = parseRevealedIndices(queryParam(request, "reveal"));
  const revealBook = queryParam(request, "revealBook") === "1" || queryParam(request, "revealBook") === "true";
  return json(DigestStatusSchema.parse(buildDigestStatus(db, resource.id, revealed, revealBook)));
});

digestRouter.get("/:id/digest/markdown", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  return json({ content: renderDigestMarkdown(db, resource) });
});

digestRouter.get("/:id/digest/preflight", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const spineStart = Number(queryParam(request, "start") ?? 0);
  const spineEnd = Number(queryParam(request, "end") ?? 0);
  if (!Number.isInteger(spineStart) || !Number.isInteger(spineEnd) || spineStart > spineEnd) {
    return json({ error: "invalid_range" }, 400);
  }

  const provider = getProvider(db, "digest", "digest", resource.id);
  if (!provider) {
    return json({ error: "provider_unconfigured" }, 400);
  }
  const sections = getResourceTextSections(db, resource.id);
  const preflight = estimateDigestRun(sections, spineStart, spineEnd, provider.capabilities().contextTokens);
  const { digestTokenBudget } = getRawSettings(db);
  const tokenBudgetExceeded = digestTokenBudget > 0 && preflight.estimatedInputTokens > digestTokenBudget;

  // Best-effort — planLimits() is opportunistic and provider-specific (only
  // claude-agent implements it); never block the preflight response on it.
  const planLimits = provider.planLimits ? await provider.planLimits().catch(() => null) : null;
  return json({
    ...preflight,
    tokenBudgetExceeded,
    planLimits,
  });
});

digestRouter.post("/:id/digest", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const parsed = StartDigestBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  const { spineStart, spineEnd } = parsed.data;
  if (spineStart > spineEnd) {
    return json({ error: "invalid_range" }, 400);
  }

  const provider = getProvider(db, "digest", "digest", resource.id);
  if (!provider) {
    return json({ error: "provider_unconfigured" }, 400);
  }

  const sections = getResourceTextSections(db, resource.id);
  const { digestTokenBudget } = getRawSettings(db);
  if (digestTokenBudget > 0) {
    const preflight = estimateDigestRun(sections, spineStart, spineEnd, provider.capabilities().contextTokens);
    if (preflight.estimatedInputTokens > digestTokenBudget) {
      return json({ error: "digest_token_budget_exceeded" }, 400);
    }
  }

  // M20.6 "the job registry": this used to await the whole run before
  // responding — one blocking request with no id, no progress and no real
  // cancellation. It now starts a job and returns immediately; the tasks
  // tray watches it via GET /api/jobs/:id/events and the client re-fetches
  // this same GET /:id/digest for the actual content once the job completes.
  const job = startJob(
    "digest",
    resource.id,
    resource.title,
    async (signal, reportProgress) => {
      try {
        await runDigest(db, provider, resource, sections, spineStart, spineEnd, signal, (current, total, message) =>
          reportProgress({ current, total, message }),
        );
        await writeDigestMarkdown(db, resource);
      } catch (err) {
        if (err instanceof LLMError) {
          // eslint-disable-next-line no-console
          console.error(`[digest] ${err.code}: ${err.message}`);
        } else {
          // eslint-disable-next-line no-console
          console.error("[digest]", err);
        }
        throw err;
      }
    },
    sectionRangeUiLabel(sections, spineStart, spineEnd, resource.metadata.chapterTitles),
  );
  return json({ jobId: job.id }, 202);
});

digestRouter.get("/:id/context-ladder", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const hasBookDigest = Boolean(getBookDigest(db, resource.id));
  return json({
    depth: resolveContextLadderDepth(db, resource.id, hasBookDigest),
    explicit: getStoredContextLadderDepth(db, resource.id) !== null,
  });
});

digestRouter.put("/:id/context-ladder", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const parsed = UpdateContextLadderBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setContextLadderDepth(db, resource.id, parsed.data.depth);
  return json({ depth: parsed.data.depth });
});

// M34 §B5/§B6: the lookahead/spoilers toggle — independent of the depth
// above (settled decision 8's amendment: "two questions", not folded into
// ContextLadderDepth).
digestRouter.get("/:id/lookahead", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  return json({ enabled: getLookahead(db, resource.id) });
});

digestRouter.put("/:id/lookahead", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const parsed = UpdateLookaheadBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setLookahead(db, resource.id, parsed.data.enabled);
  return json({ enabled: parsed.data.enabled });
});

// M35 §C7: the thematic-quotes show/hide toggle — same GET/PUT shape as
// lookahead above, independent of it and of everything else on this table.
digestRouter.get("/:id/show-thematic-quotes", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  return json({ enabled: getShowThematicQuotes(db, resource.id) });
});

digestRouter.put("/:id/show-thematic-quotes", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const parsed = UpdateShowThematicQuotesBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setShowThematicQuotes(db, resource.id, parsed.data.enabled);
  return json({ enabled: parsed.data.enabled });
});

// ---------------------------------------------------------------------------
// M19.5 — reader briefs & the thematic layer
// ---------------------------------------------------------------------------

digestRouter.get("/:id/brief", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const brief = getBrief(db, resource.id);
  return json({ text: brief.text, updatedAt: brief.updatedAt });
});

digestRouter.put("/:id/brief", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const parsed = UpdateBriefBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  const brief = putBrief(db, resource.id, parsed.data.text);
  return json({ text: brief.text, updatedAt: brief.updatedAt });
});

function buildThematicStatus(
  db: Db,
  resourceId: string,
  revealedSpineIndices: Set<number>,
): ThematicStatus {
  const brief = getBrief(db, resourceId);
  const currentBriefHash = hashBrief(brief.text);
  const thematic = listThematicDigests(db, resourceId);
  const byIndex = new Map(thematic.map((t) => [t.spineIndex, t]));
  const sections = getResourceTextSections(db, resourceId).sort((a, b) => a.spineIndex - b.spineIndex);
  const run = getThematicRun(db, resourceId);
  // Same spoiler signal as the plot layer's buildDigestStatus — a thematic
  // reading and the questions it poses are just as spoiler-bearing.
  const bookmarkSpineIndex = getReadingPosition(db, resourceId)?.spineIndex ?? -1;
  const noMask = getLookahead(db, resourceId);

  const chapters = sections.map((s) => {
    const t = byIndex.get(s.spineIndex);
    const pastBookmark = s.spineIndex > bookmarkSpineIndex;
    const revealed = isChapterVisible(s.spineIndex, { bookmarkSpineIndex, revealedSpineIndices, noMask });
    const showContent = Boolean(t) && revealed;
    // M35 §F2: normalize each theme's quotes to the *located* exact substring
    // of this chapter's own text before they ever reach the client — the
    // same reasoning as §E6's `startQuote` (decisions.md 2026-09-01 later):
    // the stored quote is the model's raw text, which can differ from the
    // book's own typography (curly quotes, an em dash) in exactly the cases
    // `locateQuoteAnchor`'s tiered fold already forgives. A quote reaching
    // here already passed §C3's evidence filter, so this always locates —
    // the `?? quote` fallback exists only so a schema change here can never
    // crash the route, not because it's expected to trigger.
    const themes = showContent
      ? (t?.themes ?? []).map((theme) => ({
          ...theme,
          quotes: theme.quotes.map((quote) => locateQuoteAnchor(s.text, quote)?.exact ?? quote),
        }))
      : [];
    return {
      spineIndex: s.spineIndex,
      analyzed: Boolean(t),
      analysis: showContent ? (t?.analysis ?? null) : null,
      themes,
      questions: showContent ? (t?.questions ?? []) : [],
      briefText: showContent ? (t?.briefText ?? null) : null,
      stale: t ? isThematicStale(t, currentBriefHash) : false,
      generatedAt: t?.generatedAt ?? null,
      pastBookmark,
      revealed,
    };
  });

  return {
    brief: { text: brief.text, updatedAt: brief.updatedAt },
    chapters,
    run: run
      ? {
          spineStart: run.spineStart,
          spineEnd: run.spineEnd,
          status: run.status,
          failedSpineIndices: run.failedSpineIndices,
          resumesAt: run.resumesAt,
          lastError: run.lastError,
          updatedAt: run.updatedAt,
        }
      : null,
  };
}

digestRouter.get("/:id/thematic", (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const revealed = parseRevealedIndices(queryParam(request, "reveal"));
  return json(ThematicStatusSchema.parse(buildThematicStatus(db, resource.id, revealed)));
});

digestRouter.post("/:id/thematic", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const parsed = StartThematicDigestBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  const { spineStart, spineEnd, mode } = parsed.data;
  if (spineStart > spineEnd) {
    return json({ error: "invalid_range" }, 400);
  }

  const provider = getProvider(db, "digest", "thematic", resource.id);
  if (!provider) {
    return json({ error: "provider_unconfigured" }, 400);
  }

  const sections = getResourceTextSections(db, resource.id);
  const job = startJob(
    "thematic",
    resource.id,
    resource.title,
    async (signal, reportProgress) => {
      try {
        await runThematicDigest(
          db,
          provider,
          resource,
          sections,
          spineStart,
          spineEnd,
          signal,
          (current, total, message) => reportProgress({ current, total, message }),
          mode,
        );
      } catch (err) {
        if (err instanceof LLMError) {
          // eslint-disable-next-line no-console
          console.error(`[thematic] ${err.code}: ${err.message}`);
        } else {
          // eslint-disable-next-line no-console
          console.error("[thematic]", err);
        }
        throw err;
      }
    },
    // M37 §D1: "re-read the book" is named as such in the tasks tray too —
    // the reader chose the expensive path deliberately, so the job label
    // should say so rather than looking identical to the cheap default.
    mode === "full"
      ? `${sectionRangeUiLabel(sections, spineStart, spineEnd, resource.metadata.chapterTitles)} (full re-read)`
      : sectionRangeUiLabel(sections, spineStart, spineEnd, resource.metadata.chapterTitles),
  );
  return json({ jobId: job.id }, 202);
});

/**
 * Turns a posed question's verbatim quote into a real, clickable highlight
 * (decision 11: the model returns text, code locates it) — the seam that
 * lets "click a question, open a thread" reuse the existing highlight/
 * thread machinery instead of inventing a parallel one. Re-clicking the
 * same question reuses its highlight (dedup by exact text) rather than
 * spawning a duplicate thread.
 *
 * M35 §B2: an unlocatable *posed* quote no longer falls back to a highlight
 * pinned to the chapter's first 120 characters — "a wrong anchor is worse
 * than no anchor." It becomes a chapter-level question instead (M32 B's
 * `chapter_questions`), which already has exactly this shape: "a question
 * about the chapter as a whole, with nothing to anchor to."
 * `seedChapterQuestionIfAbsent` never overwrites a question the reader
 * already wrote for that chapter — a posed question that can't be pinned to
 * a passage still shouldn't clobber the reader's own.
 *
 * ⚠️ This is scoped to a *real* quote that failed to locate — an **empty**
 * quote (the Scan's book-band click-through, ScanPage.tsx's
 * `handleOpenChapter`) never had a passage to anchor to in the first place,
 * so it keeps going straight to `chapterStartAnchor` exactly as before.
 * Conflating the two would break "click a band, land at the chapter start."
 */
digestRouter.post("/:id/chapter-anchor", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const parsed = CreateChapterAnchorBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  const { spineIndex, quote, text } = parsed.data;
  const section = getResourceTextSections(db, resource.id).find((s) => s.spineIndex === spineIndex);
  if (!section) {
    return json({ error: "chapter_not_found" }, 404);
  }

  const hasQuote = quote.trim().length > 0;
  const located = hasQuote ? locateQuoteAnchor(section.text, quote) : null;

  // M35 §B2: a real quote that didn't locate becomes a chapter question,
  // not a highlight.
  if (hasQuote && !located) {
    const chapterQuestion = seedChapterQuestionIfAbsent(db, resource.id, spineIndex, text);
    return json({ highlight: null, chapterQuestion }, 200);
  }

  // M34 §0a: which anchor a highlight got — 'quote' when a real quote
  // located, 'chapter_start' for the Scan's empty-quote case (never a posed
  // question anymore, now that §B2 routes those misses to a chapter
  // question instead).
  const anchor = located ?? chapterStartAnchor(section.text);
  const anchorSource: AnchorSource = located ? "quote" : "chapter_start";
  const existing = findHighlightByExact(db, resource.id, spineIndex, anchor.exact);
  if (existing) {
    return json({ highlight: existing, chapterQuestion: null });
  }

  const highlight = createHighlight(db, {
    resourceId: resource.id,
    exact: anchor.exact,
    prefix: anchor.prefix,
    suffix: anchor.suffix,
    // Deliberately unresolvable — this anchor was never rendered from a
    // live epub.js selection, so there's no real CFI to give it. The
    // reader's existing anchor-resolution fallback (SPEC: CFI fails ->
    // search prefix+exact+suffix) is what actually locates it on render;
    // see web/src/reader/anchorResolution.ts.
    cfi: UNRESOLVABLE_CHAPTER_ANCHOR_CFI,
    spineIndex,
    kind: "slate", // "a question about the text" — the existing kind Ask defaults to
    anchorSource,
    offset: anchor.offset,
    length: anchor.length,
  });
  return json({ highlight, chapterQuestion: null }, 201);
});

// ---------------------------------------------------------------------------
// M32 B — a chapter-level question of your own (no passage to anchor to)
// ---------------------------------------------------------------------------

digestRouter.get("/:id/chapter-questions", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  return json({ questions: listChapterQuestions(db, resource.id) });
});

digestRouter.put("/:id/chapter-questions/:spineIndex", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const spineIndex = Number(params.spineIndex);
  if (!Number.isInteger(spineIndex) || spineIndex < 0) {
    return json({ error: "invalid_spine_index" }, 400);
  }
  const parsed = UpsertChapterQuestionBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  // M36 C1, found reading M32's code: this row is one-per-chapter and its
  // `note` is keyed to whatever `question` currently sits in it — clobbering
  // the question on a second write orphans the note against text that no
  // longer exists. Refuse rather than silently destroy (same shape as
  // threads.ts's highlight_already_anchored 409); an identical resubmission
  // is not a conflict.
  const existing = getChapterQuestion(db, resource.id, spineIndex);
  if (existing && existing.question !== parsed.data.question) {
    return json({ error: "chapter_question_exists", existing }, 409);
  }
  return json(upsertChapterQuestion(db, resource.id, spineIndex, parsed.data.question));
});

digestRouter.put("/:id/chapter-questions/:spineIndex/note", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const spineIndex = Number(params.spineIndex);
  if (!Number.isInteger(spineIndex) || spineIndex < 0) {
    return json({ error: "invalid_spine_index" }, 400);
  }
  const parsed = UpdateChapterQuestionNoteBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  if (!getChapterQuestion(db, resource.id, spineIndex)) {
    return json({ error: "chapter_question_not_found" }, 404);
  }
  setChapterQuestionNote(db, resource.id, spineIndex, parsed.data.note);
  return json(getChapterQuestion(db, resource.id, spineIndex));
});

/**
 * Tags every not-yet-tagged highlight in this resource against the book's
 * theme vocabulary — the Mine layer's theme signal for the scan (decisions.md
 * 2026-07-29 later). A no-op (200, `{tagged: 0}`) if the book has no
 * thematic layer yet rather than an error — there's simply nothing to tag
 * against.
 */
digestRouter.post("/:id/theme-tagging", async (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }

  const provider = getProvider(db, "digest", "extract", resource.id);
  if (!provider) {
    return json({ error: "provider_unconfigured" }, 400);
  }

  const job = startJob("theme-tagging", resource.id, resource.title, async (signal, reportProgress) => {
    try {
      await runThemeTagging(db, provider, resource.id, signal, (current, total, message) =>
        reportProgress({ current, total, message }),
      );
    } catch (err) {
      if (err instanceof LLMError) {
        // eslint-disable-next-line no-console
        console.error(`[theme-tagging] ${err.code}: ${err.message}`);
      } else {
        // eslint-disable-next-line no-console
        console.error("[theme-tagging]", err);
      }
      throw err;
    }
  });
  return json({ jobId: job.id }, 202);
});

/**
 * M24.5 "themes worth colouring": this book's currently-distilled book-level
 * themes, each with the chapter-level themes underneath it — what the
 * Scan's colour-keyed filter renders (`ScanBookLayer.bookThemes`, computed
 * the same way via `annotations/scan.ts`). A thin read here too so the
 * digest page can show the result of a distillation run without pulling in
 * the whole scan payload.
 */
digestRouter.get("/:id/theme-distillation", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  return json({ bookThemes: listBookThemes(db, resource.id) });
});

/**
 * Distils this book's per-chapter theme vocabulary into ~6-8 book-level
 * themes (TASKS.md M24.5 §1) and resolves each against the library-wide
 * canonical vocabulary (§3). A no-op (200, `{bookThemes: []}`) if no chapter
 * has a thematic layer yet, same "nothing to do, not an error" shape as
 * theme-tagging above.
 */
digestRouter.post("/:id/theme-distillation", async (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }

  const provider = getProvider(db, "digest", "theme-distillation", resource.id);
  if (!provider) {
    return json({ error: "provider_unconfigured" }, 400);
  }

  const job = startJob(
    "theme-distillation",
    resource.id,
    resource.title,
    async (signal) => {
      try {
        await runThemeDistillation(db, provider, resource, signal);
      } catch (err) {
        if (err instanceof LLMError) {
          // eslint-disable-next-line no-console
          console.error(`[theme-distillation] ${err.code}: ${err.message}`);
        } else {
          // eslint-disable-next-line no-console
          console.error("[theme-distillation]", err);
        }
        throw err;
      }
    },
  );
  return json({ jobId: job.id }, 202);
});

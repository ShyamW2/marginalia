import { createRouter, json, empty, readJson, eventStream } from "./http.js";
import {
  CreateHighlightBodySchema,
  DefineDeepenBodySchema,
  HighlightTagsSchema,
  UpdateHighlightImportanceBodySchema,
  UpdateHighlightNoteBodySchema,
  UpdateHighlightPanelOffsetBodySchema,
  UpdateHighlightPanelSizeBodySchema,
  findAnchorInText,
} from "@marginalia/shared";
import {
  createHighlight,
  deleteHighlight,
  getHighlightById,
  setHighlightDefinition,
  setHighlightImportance,
  setHighlightNote,
  setHighlightPanelOffset,
  setHighlightPanelSize,
} from "../annotations/highlights.js";
import { getOrCreateThread, getThreadSummary } from "../annotations/threads.js";
import { defineHighlight, deepenDefinition } from "../dictionary/define.js";
import { listTagsForHighlight, setTagsForHighlight } from "../annotations/tags.js";
import { getResourceById, getResourceTextSection } from "../library/store.js";

export const highlightsRouter = createRouter("/api/highlights");

highlightsRouter.post("/", async (request, { db }) => {
  const parsed = CreateHighlightBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }

  const resource = getResourceById(db, parsed.data.resourceId);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }

  // M35 §A1: populate offset/length at creation from the section's own text
  // — the reader's selection already produced a real exact/prefix/suffix,
  // so this almost always locates; a miss just leaves it null, same as any
  // other unanchored highlight.
  const section = getResourceTextSection(db, parsed.data.resourceId, parsed.data.spineIndex);
  const match = section
    ? findAnchorInText(section.text, {
        exact: parsed.data.exact,
        prefix: parsed.data.prefix,
        suffix: parsed.data.suffix,
      })
    : null;

  const highlight = createHighlight(db, {
    ...parsed.data,
    offset: match ? match.start : null,
    length: match ? match.end - match.start : null,
  });
  return json(highlight, 201);
});

/**
 * M35 §G4: ensures a highlight has a real `threads` row *before* any
 * message exists, so the reader's "Link a quote" flow has a `threadId` it
 * can call `POST /api/threads/:id/anchors` against right away — the normal
 * `POST /api/threads` path (api/threads.ts) requires a non-empty
 * question and would otherwise be the only thing that ever creates one.
 * Idempotent: a highlight that already has a thread (with or without
 * messages) just gets that one back, same as `getOrCreateThread` everywhere
 * else in this file's neighbourhood.
 */
highlightsRouter.post("/:id/thread", (_request, { db, params }) => {
  const highlight = getHighlightById(db, params.id);
  if (!highlight) {
    return json({ error: "highlight_not_found" }, 404);
  }
  const thread = getOrCreateThread(db, highlight.id);
  return json(getThreadSummary(db, thread.id), 201);
});

highlightsRouter.delete("/:id", (_request, { db, params }) => {
  const highlight = getHighlightById(db, params.id);
  if (!highlight) {
    return json({ error: "not_found" }, 404);
  }
  deleteHighlight(db, params.id);
  return empty(204);
});

/**
 * M30 C: resolves the Define lookup for a highlight and attaches the answer
 * to it. The client creates the (sage) highlight through POST / above first,
 * so this route never creates one — Define marks the passage exactly like
 * any other kind dot, and then looks a word up about it.
 *
 * ⚠️ Always 200 on a miss. `defineHighlight` returns `source: ""` with a
 * `reason` for every failure it can have, and M30 C requires those to be
 * *designed states* in the reader ("no definition found"), which a 4xx would
 * turn into an error toast. The only non-200s here are the ones about the
 * request itself.
 */
highlightsRouter.post("/:id/definition", async (_request, { db, params }) => {
  const highlight = getHighlightById(db, params.id);
  if (!highlight) {
    return json({ error: "not_found" }, 404);
  }
  const resource = getResourceById(db, highlight.resourceId);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }

  const definition = await defineHighlight(db, resource, highlight);
  // Only a real answer is stored. A miss leaves the columns empty, which is
  // what keeps M30 D's glossary a list of definitions rather than a list of
  // attempts.
  if (definition.definition) {
    setHighlightDefinition(db, highlight.id, definition.definition, definition.source);
  }
  return json(definition);
});

/**
 * M30 E feedback: the reader's explicit "look deeper" — everything
 * `POST /:id/definition` used to do automatically on a dictionary miss, now
 * only on request, and streamed (SSE, same `data: {...}\n\n` convention as
 * `threadsRouter`'s `streamThreadReply`) so the reader watches the real
 * stages of work rather than a bare spinner: which occurrences of the term
 * turned up, then the model composing the definition live.
 *
 * Always 200 — `deepenDefinition` never throws, its worst case is a `done`
 * event carrying `reason: "not_found"`, the same designed empty state
 * `POST /:id/definition` already had.
 */
highlightsRouter.post("/:id/definition/deepen", async (request, { db, params }) => {
  const highlight = getHighlightById(db, params.id);
  if (!highlight) {
    return json({ error: "not_found" }, 404);
  }
  const resource = getResourceById(db, highlight.resourceId);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }
  const parsed = DefineDeepenBodySchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  const role = parsed.data.role ?? "query";

  return eventStream(async (sink) => {
    try {
      for await (const event of deepenDefinition(db, resource, highlight, role)) {
        if (sink.signal.aborted) break;
        if ("done" in event && event.definition.definition) {
          // Only a real answer is stored — same rule as the non-deepened
          // route above, for the same reason (M30 D's glossary).
          setHighlightDefinition(db, highlight.id, event.definition.definition, event.definition.source);
        }
        sink.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (err) {
      if (!sink.signal.aborted) {
        console.error("[define] deepen stream failed:", err);
        sink.write(`data: ${JSON.stringify({ error: "Something went wrong talking to the LLM provider." })}\n\n`);
      }
    } finally {
      sink.close();
    }
  });
});

highlightsRouter.put("/:id/importance", async (request, { db, params }) => {
  const highlight = getHighlightById(db, params.id);
  if (!highlight) {
    return json({ error: "not_found" }, 404);
  }
  const parsed = UpdateHighlightImportanceBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setHighlightImportance(db, params.id, parsed.data.importance);
  return json({ ...highlight, importance: parsed.data.importance });
});

highlightsRouter.put("/:id/note", async (request, { db, params }) => {
  const highlight = getHighlightById(db, params.id);
  if (!highlight) {
    return json({ error: "not_found" }, 404);
  }
  const parsed = UpdateHighlightNoteBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setHighlightNote(db, params.id, parsed.data.note);
  return json({ ...highlight, note: parsed.data.note });
});

highlightsRouter.put("/:id/panel-offset", async (request, { db, params }) => {
  const highlight = getHighlightById(db, params.id);
  if (!highlight) {
    return json({ error: "not_found" }, 404);
  }
  const parsed = UpdateHighlightPanelOffsetBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setHighlightPanelOffset(db, params.id, parsed.data.panelDx, parsed.data.panelDy);
  return json({ ...highlight, panelDx: parsed.data.panelDx, panelDy: parsed.data.panelDy });
});

highlightsRouter.put("/:id/panel-size", async (request, { db, params }) => {
  const highlight = getHighlightById(db, params.id);
  if (!highlight) {
    return json({ error: "not_found" }, 404);
  }
  const parsed = UpdateHighlightPanelSizeBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setHighlightPanelSize(db, params.id, parsed.data.panelWidth, parsed.data.panelHeight);
  return json({ ...highlight, panelWidth: parsed.data.panelWidth, panelHeight: parsed.data.panelHeight });
});

highlightsRouter.get("/:id/tags", (_request, { db, params }) => {
  const highlight = getHighlightById(db, params.id);
  if (!highlight) {
    return json({ error: "not_found" }, 404);
  }
  return json({ tags: listTagsForHighlight(db, params.id) });
});

highlightsRouter.put("/:id/tags", async (request, { db, params }) => {
  const highlight = getHighlightById(db, params.id);
  if (!highlight) {
    return json({ error: "not_found" }, 404);
  }
  const parsed = HighlightTagsSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "invalid_body" }, 400);
  }
  setTagsForHighlight(db, params.id, parsed.data.tags);
  return json({ tags: listTagsForHighlight(db, params.id) });
});

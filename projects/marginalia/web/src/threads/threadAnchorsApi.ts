import type { ThreadAnchor, ThreadSummary } from "@marginalia/shared";

/** M35 §D4: fetched once per opened panel on a thread that has one (not
 * bundled onto every highlight in the resource's list) — see the server
 * route's own comment (api/threads.ts). */
export async function fetchThreadAnchors(threadId: string): Promise<ThreadAnchor[] | null> {
  try {
    const res = await fetch(`/api/threads/${threadId}/anchors`);
    if (!res.ok) return null;
    const body = (await res.json()) as { anchors: ThreadAnchor[] };
    return body.anchors;
  } catch {
    return null;
  }
}

export type AddThreadAnchorResult =
  | { ok: true }
  | { ok: false; error: "already_anchored" | "cross_resource" | "not_found" | "unknown" };

/** M35 §G3: links `highlightId` to `threadId` as an additional anchor. A
 * highlight already anchoring a *different* thread comes back as
 * `"already_anchored"`: joining two annotations is a merge
 * (`mergeThreadInto`, M56), never a side effect of linking one quote. Linking a highlight that already anchors
 * *this* thread is treated as success (the server itself no-ops it). */
export async function addThreadAnchor(threadId: string, highlightId: string): Promise<AddThreadAnchorResult> {
  try {
    const res = await fetch(`/api/threads/${threadId}/anchors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ highlightId }),
    });
    if (res.ok) return { ok: true };
    if (res.status === 409) return { ok: false, error: "already_anchored" };
    if (res.status === 400) return { ok: false, error: "cross_resource" };
    if (res.status === 404) return { ok: false, error: "not_found" };
    return { ok: false, error: "unknown" };
  } catch {
    return { ok: false, error: "unknown" };
  }
}

/** M56: merges the annotation `fromThreadId` into `intoThreadId`. The `into`
 * thread survives with its primary, note and conversation, and gains every
 * anchor, message and note of `from` (core's `mergeThreads`). Null on any
 * failure. */
export async function mergeThreadInto(
  intoThreadId: string,
  fromThreadId: string,
): Promise<{ threadId: string; primaryHighlightId: string; summary: ThreadSummary } | null> {
  try {
    const res = await fetch(`/api/threads/${intoThreadId}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fromThreadId }),
    });
    if (!res.ok) return null;
    return (await res.json()) as { threadId: string; primaryHighlightId: string; summary: ThreadSummary };
  } catch {
    return null;
  }
}

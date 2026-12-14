import type { HighlightWithThread } from "@marginalia/shared";

/**
 * M56: what a highlight click does while "select/add highlight" mode is
 * building annotation T (`mode`).
 *
 * The 2026-09-01 rule ("a highlight can join a thread, a thread can never join
 * a thread") is overturned at the operator's request (decisions.md
 * 2026-12-14). Clicking a quote that belongs to another annotation Y now
 * offers to **merge T into Y**: Y keeps its note and conversation and gains
 * T's quotes. If Y says something already (a note or a conversation), the
 * reader is asked first. Otherwise the merge just happens.
 *
 * A bare highlight (no thread, no note) is not an annotation yet, so it joins
 * T as before, through the existing "Add … to this annotation?" step.
 */
export type LinkQuoteClick =
  | { type: "ignore" }
  | { type: "error"; message: string }
  /** A bare highlight joins T as one more anchor (confirmed first). */
  | { type: "add"; highlightId: string; exact: string }
  /** T merges into Y, whose primary is `primaryHighlightId`. `confirm` names
   *  what Y already has, when the reader must be asked first. */
  | {
      type: "merge";
      primaryHighlightId: string;
      threadId: string | null;
      exact: string;
      confirm: "note" | "conversation" | "note and conversation" | null;
    };

export interface LinkQuoteModeTarget {
  threadId: string;
  primaryHighlightId: string;
}

export function decideLinkQuoteClick(
  highlights: HighlightWithThread[],
  mode: LinkQuoteModeTarget,
  clickedId: string,
): LinkQuoteClick {
  const clicked = highlights.find((h) => h.id === clickedId);
  if (!clicked || clicked.id === mode.primaryHighlightId) return { type: "ignore" };

  // The clicked quote's annotation: itself when it's a primary (or bare), its
  // primary when it's a linked anchor of something else.
  const primary = clicked.primaryHighlightId
    ? highlights.find((h) => h.id === clicked.primaryHighlightId)
    : clicked;
  if (!primary) return { type: "error", message: "That quote's annotation couldn't be found." };

  if (primary.id === mode.primaryHighlightId || primary.thread?.id === mode.threadId) {
    return { type: "error", message: "This quote is already part of this annotation." };
  }

  const hasNote = primary.note.trim().length > 0;
  const hasConversation = (primary.thread?.messageCount ?? 0) > 0;
  if (!primary.thread && !hasNote) {
    return { type: "add", highlightId: primary.id, exact: primary.exact };
  }

  return {
    type: "merge",
    primaryHighlightId: primary.id,
    threadId: primary.thread?.id ?? null,
    exact: primary.exact,
    confirm:
      hasNote && hasConversation ? "note and conversation" : hasNote ? "note" : hasConversation ? "conversation" : null,
  };
}

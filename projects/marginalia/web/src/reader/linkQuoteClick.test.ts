import { describe, expect, it } from "vitest";
import type { HighlightWithThread } from "@marginalia/shared";
import { decideLinkQuoteClick } from "./linkQuoteClick.js";

function highlight(id: string, overrides: Partial<HighlightWithThread> = {}): HighlightWithThread {
  return {
    id,
    resourceId: "res-1",
    exact: `quote ${id}`,
    prefix: "",
    suffix: "",
    cfi: "epubcfi(/6/4!/4/2)",
    spineIndex: 0,
    kind: "slate",
    origin: "reader",
    importance: 0,
    note: "",
    panelDx: 0,
    panelDy: 0,
    panelWidth: null,
    panelHeight: null,
    offset: null,
    length: null,
    definition: "",
    definitionSource: "",
    createdAt: "2026-12-14T00:00:00.000Z",
    thread: null,
    primaryHighlightId: null,
    ...overrides,
  };
}

const thread = (id: string, messageCount = 0) => ({ id, hasAnswer: messageCount > 1, messageCount });
const mode = { threadId: "tA", primaryHighlightId: "a" };

describe("decideLinkQuoteClick (M56)", () => {
  const base = [highlight("a", { thread: thread("tA") }), highlight("a2", { primaryHighlightId: "a" })];

  it("ignores the mode's own primary, and names a quote already in this annotation", () => {
    expect(decideLinkQuoteClick(base, mode, "a")).toEqual({ type: "ignore" });
    expect(decideLinkQuoteClick(base, mode, "a2")).toMatchObject({ type: "error" });
  });

  it("adds a bare highlight as one more anchor, as before", () => {
    const hs = [...base, highlight("b")];
    expect(decideLinkQuoteClick(hs, mode, "b")).toEqual({ type: "add", highlightId: "b", exact: "quote b" });
  });

  it("merges into an annotation with nothing written, without asking", () => {
    const hs = [...base, highlight("y", { thread: thread("tY") })];
    expect(decideLinkQuoteClick(hs, mode, "y")).toEqual({
      type: "merge",
      primaryHighlightId: "y",
      threadId: "tY",
      exact: "quote y",
      confirm: null,
    });
  });

  it("asks first when the other annotation has a note, even with no thread", () => {
    const hs = [...base, highlight("y", { note: "mine" })];
    expect(decideLinkQuoteClick(hs, mode, "y")).toMatchObject({ type: "merge", threadId: null, confirm: "note" });
  });

  it("asks first when it has a conversation, and resolves a linked anchor to its primary", () => {
    const hs = [
      ...base,
      highlight("y", { thread: thread("tY", 2), note: "mine" }),
      highlight("y2", { primaryHighlightId: "y" }),
    ];
    expect(decideLinkQuoteClick(hs, mode, "y2")).toMatchObject({
      type: "merge",
      primaryHighlightId: "y",
      confirm: "note and conversation",
    });
  });
});

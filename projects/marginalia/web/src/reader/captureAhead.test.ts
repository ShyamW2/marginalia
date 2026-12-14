import { afterEach, describe, expect, it, vi } from "vitest";
import { sameCaptureKey, watchPageChanges, type CaptureKey } from "./captureAhead.js";

const KEY: CaptureKey = {
  location: "3:120:epubcfi(/6/8!/4/2/1:0)",
  cardWidth: 1180,
  cardHeight: 820,
  contentWidth: 1100,
  contentHeight: 740,
  scrollX: 2200,
  scrollY: 0,
  dpr: 2,
  paper: "rgb(250, 247, 240)",
};

describe("sameCaptureKey", () => {
  it("matches only an identical page", () => {
    expect(sameCaptureKey(KEY, { ...KEY })).toBe(true);
    expect(sameCaptureKey(KEY, null)).toBe(false);
    expect(sameCaptureKey(null, null)).toBe(false);
  });

  // Each of these is a way the page can look different with no DOM mutation
  // at all, so the key is the only thing that can catch it.
  it.each<[string, Partial<CaptureKey>]>([
    ["a page turn inside the section (scroll only)", { scrollX: 3300 }],
    ["a different location", { location: "3:900:epubcfi(/6/8!/4/40/1:0)" }],
    ["a resized card", { cardHeight: 700 }],
    ["a different margin", { contentWidth: 1040 }],
    ["a different screen density", { dpr: 3 }],
    ["a different theme's paper", { paper: "rgb(28, 27, 25)" }],
  ])("tells %s apart", (_label, change) => {
    expect(sameCaptureKey(KEY, { ...KEY, ...change })).toBe(false);
  });
});

describe("watchPageChanges", () => {
  let stop: (() => void) | null = null;
  afterEach(() => {
    stop?.();
    stop = null;
    document.body.innerHTML = "";
  });

  async function flush() {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it("reports a change to the overlays in the container (a highlight added)", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const onChange = vi.fn();
    stop = watchPageChanges(container, onChange);
    container.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "rect"));
    await flush();
    expect(onChange).toHaveBeenCalled();
  });

  it("reports a change inside the section document (a theme applied)", async () => {
    const container = document.createElement("div");
    const frame = document.createElement("iframe");
    container.appendChild(frame);
    document.body.appendChild(container);
    const doc = frame.contentDocument!;
    const onChange = vi.fn();
    stop = watchPageChanges(container, onChange);
    doc.body.setAttribute("style", "color: red");
    await flush();
    expect(onChange).toHaveBeenCalled();
  });

  it("stops reporting once torn down", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const onChange = vi.fn();
    watchPageChanges(container, onChange)();
    container.appendChild(document.createElement("span"));
    await flush();
    expect(onChange).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";
import { SECTION_CSP, hardenSectionDocument } from "./sectionSandbox.js";

function parseXhtml(markup: string): Document {
  return new DOMParser().parseFromString(markup, "application/xhtml+xml");
}

const XHTML = (head: string, body: string, beforeHead = "") =>
  `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml">${beforeHead}<head>${head}</head><body>${body}</body></html>`;

describe("hardenSectionDocument (M50.5 B1)", () => {
  it("puts the CSP meta first in <head>, ahead of epub.js's <base>", () => {
    const doc = parseXhtml(XHTML('<base href="https://example.test/"/><title>t</title>', "<p>x</p>"));
    hardenSectionDocument(doc);
    const first = doc.getElementsByTagName("head")[0].firstElementChild!;
    expect(first.localName).toBe("meta");
    expect(first.namespaceURI).toBe("http://www.w3.org/1999/xhtml");
    expect(first.getAttribute("http-equiv")).toBe("Content-Security-Policy");
    expect(first.getAttribute("content")).toBe(SECTION_CSP);
  });

  it("the policy blocks scripts, plugins and nested frames", () => {
    expect(SECTION_CSP).toContain("script-src 'none'");
    expect(SECTION_CSP).toContain("object-src 'none'");
    expect(SECTION_CSP).toContain("frame-src 'none'");
  });

  it("removes every <script>, including SVG ones and one placed before <head>", () => {
    const doc = parseXhtml(
      XHTML(
        "<script>alert(1)</script>",
        '<p>x</p><script src="a.js"></script><svg xmlns="http://www.w3.org/2000/svg"><script>alert(2)</script></svg>',
        "<script>alert(0)</script>",
      ),
    );
    hardenSectionDocument(doc);
    expect(doc.getElementsByTagNameNS("*", "script")).toHaveLength(0);
    expect(doc.getElementsByTagName("p")[0].textContent).toBe("x");
  });

  it("removes a meta refresh and keeps other metas", () => {
    const doc = parseXhtml(
      XHTML('<meta http-equiv=" Refresh " content="0;url=https://evil.test/"/><meta name="dc.identifier" content="id"/>', ""),
    );
    hardenSectionDocument(doc);
    const metas = Array.from(doc.getElementsByTagName("meta")).map((m) => m.getAttribute("http-equiv") ?? m.getAttribute("name"));
    expect(metas).toEqual(["Content-Security-Policy", "dc.identifier"]);
  });

  it("creates a <head> when the section has none", () => {
    const doc = parseXhtml('<html xmlns="http://www.w3.org/1999/xhtml"><body><p>x</p></body></html>');
    hardenSectionDocument(doc);
    const head = doc.documentElement.firstElementChild!;
    expect(head.localName).toBe("head");
    expect(head.firstElementChild!.getAttribute("content")).toBe(SECTION_CSP);
  });

  it("ignores a missing document", () => {
    expect(() => hardenSectionDocument(null)).not.toThrow();
  });
});

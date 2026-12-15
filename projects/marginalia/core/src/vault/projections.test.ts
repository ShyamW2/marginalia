import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PublishOptions } from "@marginalia/shared";
import { createDb } from "../../testing/db.js";
import { publishResource } from "./compiler.js";
import { blockquote } from "./projections.js";
import { putBookDigest, putBookDigestSnapshot, putChapterDigest } from "../digest/store.js";
import { putThematicDigest } from "../digest/thematicStore.js";
import { setReadingPosition } from "../library/store.js";
import { setLookahead } from "../digest/lookahead.js";
import { getPublishOptions, setPublishOptions } from "./publishOptions.js";

type Db = ReturnType<typeof createDb>;

const BOOK = "Readings/Middlemarch";

function seedBook(db: Db) {
  db.prepare(
    `INSERT INTO resources (id, title, author, format, file_path, metadata, imported_at)
     VALUES ('r1', 'Middlemarch', 'George Eliot', 'epub', '/tmp/x.epub', @metadata, '2026-01-01T00:00:00Z')`,
  ).run({ metadata: JSON.stringify({ chapterTitles: { "2": "Prelude", "3": "Miss Brooke", "4": "Old and Young" } }) });
  for (const spine of [2, 3, 4]) {
    db.prepare(
      `INSERT INTO resource_text (resource_id, spine_index, href, text) VALUES ('r1', @spine, @href, 'text')`,
    ).run({ spine, href: `c${spine}.xhtml` });
  }
}

function seedHighlight(
  db: Db,
  id: string,
  spineIndex: number,
  exact: string,
  kind: "rose" | "sage" | "honey" | "slate",
  origin: "reader" | "thematic" = "reader",
  offset: number | null = null,
) {
  db.prepare(
    `INSERT INTO highlights (id, resource_id, exact, prefix, suffix, cfi, spine_index, created_at, kind, origin, "offset", length)
     VALUES (@id, 'r1', @exact, '', '', 'epubcfi(/6/2!/4/2)', @spineIndex, '2026-01-02T00:00:00Z', @kind, @origin, @offset, @length)`,
  ).run({ id, exact, spineIndex, kind, origin, offset, length: offset === null ? null : exact.length });
}

function seedDigest(db: Db) {
  for (const spine of [2, 3, 4]) {
    putChapterDigest(db, {
      resourceId: "r1",
      spineIndex: spine,
      summary: `Summary of ${spine}.`,
      themes: ["Vocation"],
      characters: spine === 2 ? [] : ["Dorothea"],
      title: `Spoiler title ${spine}`,
      sourceHash: "h",
    });
  }
  putBookDigest(db, {
    resourceId: "r1",
    synopsis: "The whole book, ending included.",
    cast: [
      { name: "Dorothea", aliases: [], gender: "female", ageHint: "young", description: "An idealist.", lineCountHint: "many" },
    ],
    narratorGender: "female",
    themes: ["Vocation", "Marriage"],
  });
  for (const spine of [2, 3, 4]) {
    putThematicDigest(db, {
      resourceId: "r1",
      spineIndex: spine,
      briefHash: "b",
      briefText: "",
      analysis: `Analysis of ${spine}.`,
      themes: [{ name: "Vocation", quotes: ["a quoted line"] }],
      questions: [],
    });
  }
}

/** Every file under the vault, path → content: the "diff the vault" the
 * acceptance asks for, done by comparing two of these. */
function snapshotVault(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out[path.relative(root, full)] = fs.readFileSync(full, "utf8");
    }
  };
  walk(root);
  return out;
}

const OFF: PublishOptions = {
  annotations: false,
  quotes: false,
  quoteKinds: ["rose", "sage", "honey", "slate"],
  digest: false,
  thematic: false,
};

describe("M60 projections", () => {
  let db: Db;
  let vault: string;

  beforeEach(() => {
    db = createDb(":memory:");
    vault = fs.mkdtempSync(path.join(os.tmpdir(), "marginalia-proj-"));
    seedBook(db);
    seedDigest(db);
    seedHighlight(db, "aaaaaaaa-1", 3, "Miss Brooke had that kind of beauty", "rose", "reader", 40);
    seedHighlight(db, "bbbbbbbb-2", 3, "an earlier line\n\nwith a second paragraph", "honey", "reader", 10);
    seedHighlight(db, "cccccccc-3", 2, "a thematic quote", "sage", "thematic");
    seedHighlight(db, "dddddddd-4", 4, "a slate line", "slate");
    setLookahead(db, "r1", true);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(vault, { recursive: true, force: true });
  });

  it("quotes alone: reader-origin only, chosen kinds, reading order, no model", async () => {
    const result = await publishResource(db, null, "r1", vault, {
      options: { ...OFF, quotes: true, quoteKinds: ["rose", "honey"] },
    });
    expect(result.notes).toBe(1);
    const files = snapshotVault(vault);
    expect(Object.keys(files).sort()).toEqual([`${BOOK}/Quotes.md`, `${BOOK}/_Book.md`]);
    expect(files[`${BOOK}/Quotes.md`]).toBe(`---
book: "Middlemarch"
author: "George Eliot"
kinds: ["rose", "honey"]
---

# Quotes

## Miss Brooke

> an earlier line
>
> with a second paragraph
> — *Key quote* ^q-bbbbbbbb

> Miss Brooke had that kind of beauty
> — *Regular annotation* ^q-aaaaaaaa
`);
    expect(files[`${BOOK}/_Book.md`]).toContain("## Also published\n\n- [[Readings/Middlemarch/Quotes|Quotes]]");
  });

  it("digest alone: a book note and one note per chapter, TOC titles not digest titles", async () => {
    await publishResource(db, null, "r1", vault, { options: { ...OFF, digest: true } });
    const files = snapshotVault(vault);
    expect(Object.keys(files).sort()).toEqual([
      `${BOOK}/Chapters/01 - Prelude.md`,
      `${BOOK}/Chapters/02 - Miss Brooke.md`,
      `${BOOK}/Chapters/03 - Old and Young.md`,
      `${BOOK}/Digest.md`,
      `${BOOK}/_Book.md`,
    ]);
    const digest = files[`${BOOK}/Digest.md`];
    expect(digest).toContain("## Synopsis\n\nThe whole book, ending included.");
    expect(digest).toContain("- **Dorothea** — An idealist.");
    expect(digest).toContain("- [[Readings/Middlemarch/Chapters/02 - Miss Brooke|Miss Brooke]]");
    const chapter = files[`${BOOK}/Chapters/02 - Miss Brooke.md`];
    expect(chapter).toContain("# Miss Brooke\n\nSummary of 3.\n\n*Characters: Dorothea · Themes: Vocation*");
    expect(chapter).not.toContain("Spoiler title");
  });

  it("thematic alone: one Themes note with analyses and evidence", async () => {
    await publishResource(db, null, "r1", vault, { options: { ...OFF, thematic: true } });
    const themes = snapshotVault(vault)[`${BOOK}/Themes.md`];
    expect(themes).toContain("## Miss Brooke\n\nAnalysis of 3.\n\n### Vocation\n\n> a quoted line");
  });

  it("all options together, then again: the second publish changes nothing", async () => {
    const all: PublishOptions = { ...OFF, quotes: true, digest: true, thematic: true };
    const first = await publishResource(db, null, "r1", vault, { options: all });
    expect(first.notes).toBe(6);
    const before = snapshotVault(vault);
    const mtimes = Object.keys(before).map((f) => fs.statSync(path.join(vault, f)).mtimeMs);

    const second = await publishResource(db, null, "r1", vault, { options: all });
    expect(second).toEqual({ notes: 0, conceptsCreated: 0, conceptsLinked: 0 });
    expect(snapshotVault(vault)).toEqual(before);
    expect(Object.keys(before).map((f) => fs.statSync(path.join(vault, f)).mtimeMs)).toEqual(mtimes);
  });

  it("reports its stage and a count out of the total", async () => {
    const seen: string[] = [];
    await publishResource(db, null, "r1", vault, {
      options: { ...OFF, quotes: true, thematic: true },
      onProgress: (p) => seen.push(`${p.current}/${p.total} ${p.message}`),
    });
    expect(seen).toEqual(["0/2 Writing notes · 0 of 2", "1/2 Writing notes · 1 of 2", "2/2 Writing notes · 2 of 2"]);
  });

  it("leaves a note edited in the vault alone, and says so", async () => {
    await publishResource(db, null, "r1", vault, { options: { ...OFF, quotes: true } });
    const quotes = path.join(vault, BOOK, "Quotes.md");
    fs.writeFileSync(quotes, "my own edits\n");
    seedHighlight(db, "eeeeeeee-5", 4, "a new rose line", "rose");

    const result = await publishResource(db, null, "r1", vault, { options: { ...OFF, quotes: true } });
    expect(result).toMatchObject({ notes: 0, skipped: 1 });
    expect(fs.readFileSync(quotes, "utf8")).toBe("my own edits\n");
  });

  it("never overwrites a file it didn't write", async () => {
    fs.mkdirSync(path.join(vault, BOOK), { recursive: true });
    fs.writeFileSync(path.join(vault, BOOK, "Themes.md"), "the reader's own Themes note\n");
    const result = await publishResource(db, null, "r1", vault, { options: { ...OFF, thematic: true } });
    expect(result.skipped).toBe(1);
    expect(fs.readFileSync(path.join(vault, BOOK, "Themes.md"), "utf8")).toBe("the reader's own Themes note\n");
  });

  it("takes the spoiler mask: no unread chapter, and the safe snapshot for the book", async () => {
    setLookahead(db, "r1", false);
    setReadingPosition(db, "r1", "epubcfi(/6/6!/4)", 3);
    putBookDigestSnapshot(db, {
      resourceId: "r1",
      upToSpineIndex: 3,
      synopsis: "Only as far as Miss Brooke.",
      cast: [],
      narratorGender: "female",
      themes: [],
    });
    await publishResource(db, null, "r1", vault, { options: { ...OFF, digest: true, thematic: true } });
    const files = snapshotVault(vault);
    expect(files[`${BOOK}/Chapters/03 - Old and Young.md`]).toBeUndefined();
    expect(files[`${BOOK}/Digest.md`]).toContain("Only as far as Miss Brooke.");
    expect(files[`${BOOK}/Digest.md`]).not.toContain("ending included");
    expect(files[`${BOOK}/Themes.md`]).not.toContain("Analysis of 4.");
  });

  it("annotations on with a thread to distill and no provider: a reason, not a crash", async () => {
    const now = "2026-01-03T00:00:00Z";
    db.prepare(`INSERT INTO threads (id, highlight_id, created_at) VALUES ('t1', 'aaaaaaaa-1', @now)`).run({ now });
    db.prepare(
      `INSERT INTO messages (id, thread_id, role, content, created_at) VALUES ('m1', 't1', 'user', 'q', @now), ('m2', 't1', 'assistant', 'a', @now)`,
    ).run({ now });
    await expect(publishResource(db, null, "r1", vault, { options: { ...OFF, annotations: true } })).rejects.toThrow(
      /Configure an LLM provider/,
    );
  });

  it("options round-trip per book, with defaults for a book with none", () => {
    expect(getPublishOptions(db, "r1")).toEqual({ ...OFF, annotations: true });
    setPublishOptions(db, "r1", { ...OFF, quotes: true, quoteKinds: ["slate"] });
    expect(getPublishOptions(db, "r1")).toEqual({ ...OFF, quotes: true, quoteKinds: ["slate"] });
  });

  it("blockquote keeps every line of a passage inside the quote", () => {
    expect(blockquote("one\n\ntwo  \n")).toBe("> one\n>\n> two");
  });
});

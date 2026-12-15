import type { Highlight, HighlightKind, PublishOptions, Resource } from "@marginalia/shared";
import type { Db } from "../platform/db.js";
import { getHost } from "../platform/host.js";
import { sha256Hex } from "../platform/hash.js";
import { join } from "../platform/posixPath.js";
import { listHighlightsForResource } from "../annotations/highlights.js";
import { isReaderOrigin } from "../annotations/highlightOrigin.js";
import { getReadingPosition } from "../library/store.js";
import { getLookahead } from "../digest/lookahead.js";
import { isChapterVisible } from "../digest/visibility.js";
import {
  getBookDigest,
  getBookDigestSnapshot,
  listChapterDigests,
  type BookDigestCastMember,
  type BookDocumentFields,
} from "../digest/store.js";
import { listThematicDigests } from "../digest/thematicStore.js";
import { listBookThemes } from "../digest/canonicalThemes.js";
import { sanitizeFilename } from "./concepts.js";
import { writeVaultFile } from "./writeVaultFile.js";

/**
 * M60 (SPEC "What to publish"): the deterministic projections — quotes, the
 * digest, the thematic layer. Each note is a pure function of stored rows: no
 * model call (decision 2) and no wall-clock read, so the same rows always give
 * the same bytes, which is what makes "publish twice, change nothing" hold
 * without a staleness column.
 */

export type ProjectionKind = "quotes" | "digest-book" | "digest-chapter" | "thematic";

export interface ProjectionNote {
  relPath: string;
  projection: ProjectionKind;
  content: string;
}

export type KindLabels = Record<HighlightKind, string>;

function yamlString(value: string): string {
  return JSON.stringify(value);
}

/** Every line quoted, blank ones included, so a multi-paragraph passage stays
 * one blockquote instead of falling out of it after its first line. */
export function blockquote(text: string): string {
  return text
    .trim()
    .split(/\r?\n/)
    .map((line) => (line.trim() === "" ? ">" : `> ${line.trimEnd()}`))
    .join("\n");
}

function finish(lines: string[]): string {
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

export interface SectionIndex {
  ordinalOf(spineIndex: number): number;
  labelOf(spineIndex: number): string;
  padded(spineIndex: number): string;
}

function sectionIndex(db: Db, resource: Resource): SectionIndex {
  const rows = db
    .prepare("SELECT spine_index FROM resource_text WHERE resource_id = ? ORDER BY spine_index")
    .all(resource.id) as { spine_index: number }[];
  const ordinals = new Map(rows.map((r, i) => [r.spine_index, i + 1]));
  const width = rows.length > 99 ? 3 : 2;
  const ordinalOf = (spineIndex: number) => ordinals.get(spineIndex) ?? spineIndex + 1;
  return {
    ordinalOf,
    // The EPUB's own TOC title, never the digest's spoiler-gated `title`: a
    // filename that changed with every re-digest would orphan the old note.
    labelOf: (spineIndex) => {
      const title = resource.metadata.chapterTitles?.[String(spineIndex)]?.trim();
      return title ? title : `Section ${ordinalOf(spineIndex)}`;
    },
    padded: (spineIndex) => String(ordinalOf(spineIndex)).padStart(width, "0"),
  };
}

function bookFolder(resource: Resource): string {
  return join("Readings", sanitizeFilename(resource.title));
}

function frontmatter(fields: Record<string, string>): string[] {
  return ["---", ...Object.entries(fields).map(([k, v]) => `${k}: ${v}`), "---", ""];
}

// ---------------------------------------------------------------------------
// Quotes
// ---------------------------------------------------------------------------

function quoteOrder(a: Highlight, b: Highlight): number {
  if (a.spineIndex !== b.spineIndex) return a.spineIndex - b.spineIndex;
  const ao = a.offset ?? Number.MAX_SAFE_INTEGER;
  const bo = b.offset ?? Number.MAX_SAFE_INTEGER;
  if (ao !== bo) return ao - bo;
  return a.createdAt.localeCompare(b.createdAt);
}

export function renderQuotesNote(
  resource: Resource,
  highlights: Highlight[],
  kinds: HighlightKind[],
  kindLabels: KindLabels,
  sections: SectionIndex,
): string | null {
  const chosen = new Set(kinds);
  // M35 §C6: a thematic-origin highlight never reaches the vault.
  const quotes = highlights.filter((h) => isReaderOrigin(h) && chosen.has(h.kind)).sort(quoteOrder);
  if (quotes.length === 0) return null;

  const lines = frontmatter({
    book: yamlString(resource.title),
    author: yamlString(resource.author ?? "Unknown"),
    // In slot order, not the order the reader ticked them: the same choice
    // must give the same bytes.
    kinds: `[${(["rose", "sage", "honey", "slate"] as const).filter((k) => chosen.has(k)).map(yamlString).join(", ")}]`,
  });
  lines.push("# Quotes", "");
  let currentSpine: number | null = null;
  for (const quote of quotes) {
    if (quote.spineIndex !== currentSpine) {
      currentSpine = quote.spineIndex;
      lines.push(`## ${sections.labelOf(quote.spineIndex)}`, "");
    }
    lines.push(blockquote(quote.exact), `> — *${kindLabels[quote.kind]}* ^q-${quote.id.slice(0, 8)}`, "");
  }
  return finish(lines);
}

// ---------------------------------------------------------------------------
// Mask
// ---------------------------------------------------------------------------

export interface Mask {
  bookmarkSpineIndex: number;
  noMask: boolean;
  visible(spineIndex: number): boolean;
  /** The book-level layer is safe only when nothing it summarises is hidden. */
  allVisible(spineIndices: number[]): boolean;
}

function readMask(db: Db, resourceId: string): Mask {
  const bookmarkSpineIndex = getReadingPosition(db, resourceId)?.spineIndex ?? -1;
  const noMask = getLookahead(db, resourceId);
  const visible = (spineIndex: number) => isChapterVisible(spineIndex, { bookmarkSpineIndex, noMask });
  return { bookmarkSpineIndex, noMask, visible, allVisible: (indices) => noMask || indices.every(visible) };
}

// ---------------------------------------------------------------------------
// Digest
// ---------------------------------------------------------------------------

interface BookLevel {
  synopsis: string;
  cast: BookDigestCastMember[];
  themes: string[];
  documentFields?: BookDocumentFields | null;
}

function chapterNotePath(resource: Resource, sections: SectionIndex, spineIndex: number): string {
  return join(
    bookFolder(resource),
    "Chapters",
    `${sections.padded(spineIndex)} - ${sanitizeFilename(sections.labelOf(spineIndex))}.md`,
  );
}

function wikilink(relPath: string, alias: string): string {
  return `[[${relPath.replace(/\.md$/, "")}|${alias}]]`;
}

export function renderDigestNotes(db: Db, resource: Resource, sections: SectionIndex, mask: Mask): ProjectionNote[] {
  const allChapters = listChapterDigests(db, resource.id);
  const chapters = allChapters.filter((c) => mask.visible(c.spineIndex));

  let book: BookLevel | null = null;
  if (mask.allVisible(allChapters.map((c) => c.spineIndex))) {
    book = getBookDigest(db, resource.id) ?? null;
  }
  if (!book) {
    const snapshot = getBookDigestSnapshot(db, resource.id);
    if (snapshot && (mask.noMask || snapshot.upToSpineIndex <= mask.bookmarkSpineIndex)) book = snapshot;
  }
  if (!book && chapters.length === 0) return [];

  const folder = bookFolder(resource);
  const digestPath = join(folder, "Digest.md");
  const notes: ProjectionNote[] = [];

  const lines = frontmatter({ book: yamlString(resource.title), author: yamlString(resource.author ?? "Unknown") });
  lines.push("# Digest", "");
  if (book) {
    lines.push("## Synopsis", "", book.synopsis.trim(), "");
    if (book.cast.length > 0) {
      lines.push("## Cast", "", ...book.cast.map((m) => `- **${m.name}** — ${m.description}`), "");
    }
    if (book.themes.length > 0) lines.push("## Themes", "", book.themes.join(", "), "");
    if (book.documentFields) {
      if (book.documentFields.keyClaims.length > 0) {
        lines.push("## Key claims", "", ...book.documentFields.keyClaims.map((c) => `- ${c}`), "");
      }
      if (book.documentFields.methods.trim()) lines.push("## Methods", "", book.documentFields.methods.trim(), "");
    }
  }
  if (chapters.length > 0) {
    lines.push(
      "## Chapters",
      "",
      ...chapters.map((c) =>
        `- ${wikilink(chapterNotePath(resource, sections, c.spineIndex), sections.labelOf(c.spineIndex))}`,
      ),
      "",
    );
  }
  notes.push({ relPath: digestPath, projection: "digest-book", content: finish(lines) });

  for (const chapter of chapters) {
    const label = sections.labelOf(chapter.spineIndex);
    const ch = frontmatter({ book: yamlString(resource.title), chapter: yamlString(label) });
    ch.push(`# ${label}`, "", chapter.summary.trim(), "");
    const meta: string[] = [];
    if (chapter.characters.length > 0) meta.push(`Characters: ${chapter.characters.join(", ")}`);
    if (chapter.themes.length > 0) meta.push(`Themes: ${chapter.themes.join(", ")}`);
    if (meta.length > 0) ch.push(`*${meta.join(" · ")}*`, "");
    const doc = chapter.documentFields;
    if (doc) {
      if (doc.contributions.length > 0) ch.push("## Contributions", "", ...doc.contributions.map((c) => `- ${c}`), "");
      if (doc.findings.length > 0) ch.push("## Findings", "", ...doc.findings.map((f) => `- ${f}`), "");
      if (doc.methods.trim()) ch.push("## Methods", "", doc.methods.trim(), "");
      if (doc.limitations.trim()) ch.push("## Limitations", "", doc.limitations.trim(), "");
    }
    ch.push(wikilink(digestPath, "Digest"));
    notes.push({
      relPath: chapterNotePath(resource, sections, chapter.spineIndex),
      projection: "digest-chapter",
      content: finish(ch),
    });
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Thematic
// ---------------------------------------------------------------------------

export function renderThemesNote(db: Db, resource: Resource, sections: SectionIndex, mask: Mask): ProjectionNote | null {
  const all = listThematicDigests(db, resource.id);
  const visible = all.filter((t) => mask.visible(t.spineIndex));
  const bookThemes = mask.allVisible(all.map((t) => t.spineIndex)) ? listBookThemes(db, resource.id) : [];
  if (visible.length === 0 && bookThemes.length === 0) return null;

  const lines = frontmatter({ book: yamlString(resource.title), author: yamlString(resource.author ?? "Unknown") });
  lines.push("# Themes", "");
  if (bookThemes.length > 0) {
    lines.push("## Book themes", "");
    for (const theme of bookThemes) {
      const children = [...theme.children].sort((a, b) => a.localeCompare(b));
      lines.push(children.length > 0 ? `- **${theme.name}** — ${children.join(", ")}` : `- **${theme.name}**`);
    }
    lines.push("");
  }
  for (const chapter of visible) {
    lines.push(`## ${sections.labelOf(chapter.spineIndex)}`, "");
    if (chapter.analysis.trim()) lines.push(chapter.analysis.trim(), "");
    for (const theme of chapter.themes) {
      lines.push(`### ${theme.name}`, "");
      for (const quote of theme.quotes) lines.push(blockquote(quote), "");
    }
  }
  return { relPath: join(bookFolder(resource), "Themes.md"), projection: "thematic", content: finish(lines) };
}

// ---------------------------------------------------------------------------
// All of them
// ---------------------------------------------------------------------------

export function buildProjections(
  db: Db,
  resource: Resource,
  options: PublishOptions,
  kindLabels: KindLabels,
): ProjectionNote[] {
  if (!options.quotes && !options.digest && !options.thematic) return [];
  const sections = sectionIndex(db, resource);
  const mask = readMask(db, resource.id);
  const notes: ProjectionNote[] = [];
  if (options.quotes && options.quoteKinds.length > 0) {
    const content = renderQuotesNote(
      resource,
      listHighlightsForResource(db, resource.id),
      options.quoteKinds,
      kindLabels,
      sections,
    );
    if (content) notes.push({ relPath: join(bookFolder(resource), "Quotes.md"), projection: "quotes", content });
  }
  if (options.digest) notes.push(...renderDigestNotes(db, resource, sections, mask));
  if (options.thematic) {
    const themes = renderThemesNote(db, resource, sections, mask);
    if (themes) notes.push(themes);
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Writing, under the ownership rule
// ---------------------------------------------------------------------------

export type ProjectionOutcome = "written" | "unchanged" | "skipped";

async function readVaultText(vaultPath: string, relPath: string): Promise<string | null> {
  const { files } = getHost();
  const target = files.resolveWithin(vaultPath, relPath);
  if (target === null) throw new Error(`refusing to read outside the vault: ${relPath}`);
  if (!(await files.exists(target))) return null;
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(await files.read(target));
}

/** Writes `content` only if the file's bytes differ — an unchanged note keeps
 * its mtime, so a vault synced elsewhere sees no change at all. */
export async function writeVaultFileIfChanged(vaultPath: string, relPath: string, content: string): Promise<boolean> {
  if ((await readVaultText(vaultPath, relPath)) === content) return false;
  await writeVaultFile(vaultPath, relPath, content);
  return true;
}

/**
 * SPEC "Ownership": a file is ours only if the ledger has a row for it. One
 * that was there before us, or that someone has edited since we wrote it, is
 * left alone. Never deletes.
 */
export async function writeProjection(
  db: Db,
  vaultPath: string,
  resourceId: string,
  note: ProjectionNote,
): Promise<ProjectionOutcome> {
  const onDisk = await readVaultText(vaultPath, note.relPath);
  const row = db
    .prepare("SELECT content_hash FROM vault_projections WHERE resource_id = ? AND note_path = ?")
    .get(resourceId, note.relPath) as { content_hash: string } | undefined;
  const contentHash = sha256Hex(note.content);
  const record = () =>
    db.prepare(
      `INSERT INTO vault_projections (resource_id, note_path, projection, content_hash, published_at)
       VALUES (@resourceId, @notePath, @projection, @contentHash, @publishedAt)
       ON CONFLICT(resource_id, note_path) DO UPDATE SET
         projection = @projection, content_hash = @contentHash, published_at = @publishedAt`,
    ).run({
      resourceId,
      notePath: note.relPath,
      projection: note.projection,
      contentHash,
      publishedAt: new Date().toISOString(),
    });

  if (onDisk === note.content) {
    // Already what we'd write. Adopt it if the ledger lost track (same bytes
    // can't be someone else's edit of ours).
    if (!row || row.content_hash !== contentHash) record();
    return "unchanged";
  }
  if (onDisk !== null && (!row || sha256Hex(onDisk) !== row.content_hash)) return "skipped";
  await writeVaultFile(vaultPath, note.relPath, note.content);
  record();
  return "written";
}

/** The projections `_Book.md` links under "Also published": the book-level
 * ones the ledger has, in a fixed order, and only if they're on disk. */
export async function listPublishedProjections(
  db: Db,
  vaultPath: string,
  resourceId: string,
): Promise<{ relPath: string; label: string }[]> {
  const { files } = getHost();
  const rows = db
    .prepare(
      `SELECT note_path, projection FROM vault_projections
       WHERE resource_id = ? AND projection IN ('quotes', 'digest-book', 'thematic')`,
    )
    .all(resourceId) as { note_path: string; projection: ProjectionKind }[];
  const order: Record<string, [number, string]> = {
    quotes: [0, "Quotes"],
    "digest-book": [1, "Digest"],
    thematic: [2, "Themes"],
  };
  const out: { relPath: string; label: string; rank: number }[] = [];
  for (const row of rows) {
    if (await files.exists(files.join(vaultPath, row.note_path))) {
      const [rank, label] = order[row.projection];
      out.push({ relPath: row.note_path, label, rank });
    }
  }
  return out.sort((a, b) => a.rank - b.rank).map(({ relPath, label }) => ({ relPath, label }));
}

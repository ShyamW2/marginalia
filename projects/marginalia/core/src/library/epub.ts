import { openZip, type ZipReader } from "../platform/zip.js";
import { Parser } from "htmlparser2";
import * as posix from "../platform/posixPath.js";
import type { ResourceMetadata } from "@marginalia/shared";

export interface ExtractedSpineItem {
  spineIndex: number;
  href: string;
  text: string;
}

export interface ExtractedEpub {
  title: string;
  author: string | null;
  metadata: ResourceMetadata;
  spine: ExtractedSpineItem[];
}

interface OpfManifestItem {
  href: string; // resolved to a path inside the zip
  mediaType?: string;
}

interface OpfResult {
  title: string;
  author: string | null;
  language?: string;
  publisher?: string;
  coverHref?: string;
  manifest: Map<string, OpfManifestItem>;
  spineIdRefs: string[];
}

const BOM = /^\uFEFF/;

/** Extracts title/author/spine text from an EPUB file's raw bytes. */
export function extractEpub(buffer: Uint8Array): ExtractedEpub {
  const zip = openZip(buffer);

  const containerXml = readZipText(zip, "META-INF/container.xml");
  const opfPath = findRootfilePath(containerXml);
  const opfDir = posix.dirname(opfPath);

  const opfXml = readZipText(zip, opfPath);
  const opf = parseOpf(opfXml, opfDir);

  const spine: ExtractedSpineItem[] = [];
  opf.spineIdRefs.forEach((idref, index) => {
    const item = opf.manifest.get(idref);
    // A spine itemref pointing at an id absent from the manifest is
    // malformed EPUB; skip it rather than fail the whole import.
    if (!item) return;
    const html = readZipText(zip, item.href);
    spine.push({ spineIndex: index, href: item.href, text: htmlToText(html) });
  });

  const metadata: ResourceMetadata = {};
  if (opf.language) metadata.language = opf.language;
  if (opf.publisher) metadata.publisher = opf.publisher;
  if (opf.coverHref) metadata.coverHref = opf.coverHref;

  const chapterTitles = extractChapterTitles(zip, opf.manifest, spine);
  if (Object.keys(chapterTitles).length > 0) metadata.chapterTitles = chapterTitles;

  return {
    title: opf.title,
    author: opf.author,
    metadata,
    spine,
  };
}

/**
 * M15 "real chapter axis" (TASKS.md): the scan needs actual chapter names,
 * not the raw spine filename it showed before. Titles come from the EPUB's
 * own table of contents (NCX `navMap` — every fixture and every Gutenberg
 * book so far uses this) mapped onto spine indices by href, first title
 * per href wins (a navPoint list can have several entries pointing at the
 * same file via different #fragments, e.g. a title page and its subtitle).
 * SPEC-GAP: EPUB3 `nav.xhtml` (`properties="nav"`) isn't parsed — no fixture
 * or real book imported so far uses it; a book without a parseable NCX
 * simply gets numbers with no names, which is exactly the toggle's
 * documented fallback, not a crash. See NOTES.md.
 *
 * M42 §C4: a `<navPoint>` can genuinely *nest* another (a subheading's own
 * navPoint inside its chapter's) — found live generating one for the first
 * time, from a PDF's inline subheadings. That breaks an assumption this
 * walk used to make: one flat pending label/href pair, reset on every
 * `<navPoint>` open, loses the *parent's* own in-progress label the moment
 * a nested child's navPoint opens and resets it out from under it — fixed
 * with a real stack, one frame per open navPoint, since nesting is
 * genuinely a stack. That alone isn't enough, though: a nested child's own
 * `content src` (a same-file `#fragment` anchor) resolves to the identical
 * stripped href as its enclosing parent's (`resolveZipPath` strips
 * `#...`), and a child's `</navPoint>` always closes before its parent's —
 * so "first write wins" would let the *subheading* claim the chapter's own
 * href. Fixed by never letting a navPoint register an href one of its
 * still-open ancestors already owns (`shadowedByAncestor` below); the
 * *enclosing* one, closing later, is the one that wins it. ⚠️ Do not
 * "simplify" this to skip every fragment-bearing `content` outright — a
 * real book's own top-level entries routinely use one too (the Jekyll and
 * Hyde fixture's title page is `titlepage.xhtml#pgepubid00000`; skipping
 * all fragments blanked its chapter titles entirely when tried).
 */
function extractChapterTitles(
  zip: ZipReader,
  manifest: Map<string, OpfManifestItem>,
  spine: ExtractedSpineItem[],
): Record<string, string> {
  const ncxItem = [...manifest.values()].find(
    (item) => item.mediaType === "application/x-dtbncx+xml",
  );
  if (!ncxItem) return {};

  let ncxXml: string;
  try {
    ncxXml = readZipText(zip, ncxItem.href);
  } catch {
    return {};
  }

  const ncxDir = posix.dirname(ncxItem.href);
  const titlesByHref = new Map<string, string>();

  interface NavPointFrame {
    href: string | null;
    label: string;
    capturingLabel: boolean;
  }
  const stack: NavPointFrame[] = [];

  const parser = new Parser(
    {
      onopentag(name, attribs) {
        const local = localName(name).toLowerCase();
        if (local === "navpoint") {
          stack.push({ href: null, label: "", capturingLabel: false });
        } else if (local === "text") {
          const frame = stack[stack.length - 1];
          if (frame) frame.capturingLabel = true;
        } else if (local === "content" && attribs.src) {
          const frame = stack[stack.length - 1];
          if (frame && !frame.href) frame.href = resolveZipPath(ncxDir, attribs.src);
        }
      },
      ontext(text) {
        const frame = stack[stack.length - 1];
        if (frame?.capturingLabel) frame.label += text;
      },
      onclosetag(name) {
        const local = localName(name).toLowerCase();
        if (local === "text") {
          const frame = stack[stack.length - 1];
          if (frame) frame.capturingLabel = false;
        } else if (local === "navpoint") {
          const frame = stack.pop();
          if (!frame) return;
          const title = frame.label.trim();
          const shadowedByAncestor = frame.href !== null && stack.some((ancestor) => ancestor.href === frame.href);
          if (frame.href && title && !shadowedByAncestor && !titlesByHref.has(frame.href)) {
            titlesByHref.set(frame.href, title);
          }
        }
      },
    },
    { xmlMode: true },
  );
  parser.write(ncxXml);
  parser.end();

  const chapterTitles: Record<string, string> = {};
  for (const item of spine) {
    const title = titlesByHref.get(item.href);
    if (title) chapterTitles[String(item.spineIndex)] = title;
  }
  return chapterTitles;
}

function readZipText(zip: ZipReader, entryName: string): string {
  const entry = zip.read(entryName);
  if (!entry) {
    throw new Error(`epub is missing expected entry: ${entryName}`);
  }
  // `ignoreBOM` keeps the mark in the string, for the replace below to take.
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(entry).replace(BOM, "");
}

const IMAGE_MIME_BY_EXTENSION: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

/** Guesses an image content-type from a cover entry's file extension. */
export function guessImageMimeType(href: string): string {
  return IMAGE_MIME_BY_EXTENSION[posix.extname(href).toLowerCase()] ?? "application/octet-stream";
}

/**
 * Reads the resource's cover image bytes straight out of its stored EPUB
 * archive (immutable-on-import, so this is always the same bytes for a
 * given resource id — no derived file to cache separately). Returns
 * `undefined` if the EPUB has no declared cover or the entry is missing.
 */
export function extractCoverImage(
  epub: Uint8Array,
  coverHref: string,
): Uint8Array | undefined {
  return openZip(epub).read(coverHref);
}

function findRootfilePath(containerXml: string): string {
  let rootfilePath: string | undefined;

  const parser = new Parser(
    {
      onopentag(name, attribs) {
        if (name === "rootfile" && attribs["full-path"] && !rootfilePath) {
          rootfilePath = attribs["full-path"];
        }
      },
    },
    { xmlMode: true },
  );
  parser.write(containerXml);
  parser.end();

  if (!rootfilePath) {
    throw new Error(
      "could not find an OPF rootfile in META-INF/container.xml",
    );
  }
  return rootfilePath;
}

function resolveZipPath(baseDir: string, href: string): string {
  const withoutFragment = href.split("#")[0] ?? href;
  const decoded = decodeURIComponent(withoutFragment);
  return posix.normalize(posix.join(baseDir, decoded));
}

const localName = (name: string): string =>
  name.includes(":") ? name.slice(name.indexOf(":") + 1) : name;

function parseOpf(xml: string, opfDir: string): OpfResult {
  const manifest = new Map<string, OpfManifestItem>();
  const spineIdRefs: string[] = [];

  let title = "";
  let author = "";
  let language = "";
  let publisher = "";
  let coverManifestId: string | undefined;

  let capturing: "title" | "creator" | "language" | "publisher" | null = null;
  let titleCaptured = false;
  let creatorCaptured = false;
  let languageCaptured = false;
  let publisherCaptured = false;

  const parser = new Parser(
    {
      onopentag(name, attribs) {
        const local = localName(name);
        if (local === "title" && !titleCaptured) {
          capturing = "title";
        } else if (local === "creator" && !creatorCaptured) {
          capturing = "creator";
        } else if (local === "language" && !languageCaptured) {
          capturing = "language";
        } else if (local === "publisher" && !publisherCaptured) {
          capturing = "publisher";
        } else if (
          local === "meta" &&
          attribs.name === "cover" &&
          attribs.content
        ) {
          coverManifestId = attribs.content;
        } else if (local === "item" && attribs.id && attribs.href) {
          manifest.set(attribs.id, {
            href: resolveZipPath(opfDir, attribs.href),
            mediaType: attribs["media-type"],
          });
        } else if (local === "itemref" && attribs.idref) {
          spineIdRefs.push(attribs.idref);
        }
      },
      ontext(text) {
        if (capturing === "title") title += text;
        else if (capturing === "creator") author += text;
        else if (capturing === "language") language += text;
        else if (capturing === "publisher") publisher += text;
      },
      onclosetag(name) {
        const local = localName(name);
        if (local === "title" && capturing === "title") {
          capturing = null;
          titleCaptured = true;
        } else if (local === "creator" && capturing === "creator") {
          capturing = null;
          creatorCaptured = true;
        } else if (local === "language" && capturing === "language") {
          capturing = null;
          languageCaptured = true;
        } else if (local === "publisher" && capturing === "publisher") {
          capturing = null;
          publisherCaptured = true;
        }
      },
    },
    { xmlMode: true },
  );
  parser.write(xml);
  parser.end();

  const coverHref = coverManifestId
    ? manifest.get(coverManifestId)?.href
    : undefined;

  return {
    title: title.trim() || "Untitled",
    author: author.trim() || null,
    language: language.trim() || undefined,
    publisher: publisher.trim() || undefined,
    coverHref,
    manifest,
    spineIdRefs,
  };
}

const SKIP_TAGS = new Set(["script", "style", "head"]);
const BLOCK_TAGS = new Set([
  "p",
  "div",
  "br",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "li",
  "section",
  "article",
  "blockquote",
  "tr",
  "table",
  "ul",
  "ol",
  "hr",
  "header",
  "footer",
  "figure",
  "figcaption",
]);

/** Strips tags from an (X)HTML document, keeping rough paragraph breaks. */
export function htmlToText(html: string): string {
  let text = "";
  let skipDepth = 0;

  const parser = new Parser({
    onopentag(name) {
      if (SKIP_TAGS.has(name)) {
        skipDepth++;
      } else if (BLOCK_TAGS.has(name) && skipDepth === 0) {
        text += "\n";
      }
    },
    ontext(chunk) {
      if (skipDepth === 0) text += chunk;
    },
    onclosetag(name) {
      if (SKIP_TAGS.has(name)) skipDepth = Math.max(0, skipDepth - 1);
    },
  });
  parser.write(html);
  parser.end();

  return text
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

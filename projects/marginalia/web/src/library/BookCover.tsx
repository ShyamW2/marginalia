import { useState } from "react";
import styles from "./BookCover.module.css";
import { useCoverUrl } from "./coverImage.js";

interface BookCoverProps {
  resourceId: string;
  title: string;
}

/**
 * The book's cover art, extracted from its EPUB (GET /api/resources/:id/cover
 * — 404 if the EPUB declared none). Falls back to a plain tile with the title
 * lettered near the head (M56 device feedback), so the grid never shows a
 * broken-image icon and a coverless book is still recognisable. The 3D board
 * letters the same title the same way (`scene3d/titleCoverTexture.ts`).
 *
 * The bytes come through `fetch` (`coverImage.ts`), never a bare
 * `<img src="/api/…">`, which the iOS host can't answer (M56).
 */
export function BookCover({ resourceId, title }: BookCoverProps) {
  const url = useCoverUrl(resourceId);
  // Keyed to the URL, so a new book (a new URL) gets a fresh chance to decode.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  // Loading: the cover's own box, empty — no letter that would flash and then
  // be replaced, and no `<img>` without a source to show a broken icon.
  if (url === undefined) {
    return <div className={styles.cover} aria-hidden="true" />;
  }

  if (url === null || failedUrl === url) {
    return (
      <div className={styles.fallback} aria-hidden="true">
        <span className={styles.title}>{title.trim() || "Untitled"}</span>
        <span className={styles.rule} />
        {/* A thumbnail too small for a title (the reader strip's) shows the
            initial instead; the tile picks by its own width (the CSS). */}
        <span className={styles.initial}>{title.trim().charAt(0).toUpperCase() || "?"}</span>
      </div>
    );
  }

  return (
    <img
      className={styles.cover}
      src={url}
      alt=""
      draggable={false}
      onError={() => setFailedUrl(url)}
    />
  );
}

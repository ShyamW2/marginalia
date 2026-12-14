import { useEffect, useState } from "react";
import { LruCache } from "../scene3d/lruCache.js";

/**
 * A book's cover art, loaded with `fetch` and handed out as an object URL —
 * the one loader both cover consumers share (`BookCover` for the list/grid and
 * the Desk's DOM faces, `scene3d/useCoverTexture` for the 3D books).
 *
 * ⚠️ **Why not `<img src="/api/resources/:id/cover">`** (M56, found on the
 * iPad): the iOS host answers `/api/` in-process by intercepting `fetch` and
 * XHR (`ios/src/main/transport.ts`). An `<img>` — and three's `ImageLoader`,
 * which *is* an `<img>` — goes to the real network, misses, and the book shows
 * its lettered tile. A `fetch` already works on every host, so `web/` doesn't
 * bend to this one. Don't "fix" it the other way by patching
 * `HTMLImageElement.src` in the host: that would also catch every image
 * epub.js's iframes load.
 *
 * The *bytes* are cached, keyed by resource id: they cannot change (settled
 * decision 5), and on the iPad each request re-reads the EPUB and unzips the
 * cover, so a Desk that remounts every book on a view change would otherwise
 * repeat that for every book. Each consumer makes its own object URL from the
 * shared `Blob` (no copy) and revokes it when it's done with it.
 *
 * Bounded at 120 — the same cap as `useCoverTexture`'s and `spineTexture.ts`'s
 * caches, which are looked at together on the same shelf. A `Blob` is plain
 * memory, so no `onEvict` (DESKTOP.md §4.1).
 */
const MAX_CACHED_COVERS = 120;
const cache = new LruCache<string, Promise<Blob | null>>(MAX_CACHED_COVERS);

/** `GET /api/resources/:id/cover` as bytes, or `null` for a book with no cover
 * (a 404) or a request that failed — both are the lettered-tile case, not an
 * error worth surfacing. Never rejects. */
export function fetchCover(resourceId: string): Promise<Blob | null> {
  const cached = cache.get(resourceId);
  if (cached) return cached;
  const pending = fetch(`/api/resources/${encodeURIComponent(resourceId)}/cover`)
    .then(async (res) => {
      if (!res.ok) return null;
      const blob = await res.blob();
      return blob.size > 0 ? blob : null;
    })
    .catch(() => null)
    .then((blob) => {
      // A failure isn't cached — a later mount may succeed (a transient
      // network error on the desktop). A real 404 costs one request per mount,
      // which is what `<img>` cost before.
      if (!blob && cache.get(resourceId) === pending) cache.delete(resourceId);
      return blob;
    });
  cache.set(resourceId, pending);
  return pending;
}

/**
 * The cover as an object URL for `<img src>`: `undefined` while loading,
 * `null` when the book has none. The URL is revoked on unmount or when the
 * resource changes.
 */
export function useCoverUrl(resourceId: string): string | null | undefined {
  const [url, setUrl] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    setUrl(undefined);
    void fetchCover(resourceId).then((blob) => {
      if (cancelled) return;
      created = blob ? URL.createObjectURL(blob) : null;
      setUrl(created);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [resourceId]);

  return url;
}

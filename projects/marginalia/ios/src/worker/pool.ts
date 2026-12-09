/**
 * Opening the OPFS SAH pool, with the retry decisions.md 2026-12-08 (latest)
 * requires. The pool's files are exclusive locks, and a page that is going
 * away (a WebContent reload, a memory kill, the previous launch) can still hold
 * them: M50 saw `InvalidStateError` on 3 of 6 returns. So a lock error is
 * retried with backoff, forever, and after `BUSY_AFTER_MS` the page is told,
 * so it can show the designed "library is busy" state. **The library is never
 * presented empty**: requests wait for the pool rather than meet a fresh database.
 */
import type { SAHPoolUtil, Sqlite3Static } from "@sqlite.org/sqlite-wasm";

export const POOL_NAME = "marginalia";
export const POOL_DB = "/marginalia.sqlite";

/** "A bounded wait (a few seconds)" before the page shows it is waiting. */
export const BUSY_AFTER_MS = 3000;
const FIRST_DELAY_MS = 100;
const MAX_DELAY_MS = 2000;

/** The errors a held lock produces. Anything else is a real failure. */
function isLockError(err: unknown): boolean {
  const name = (err as { name?: string })?.name ?? "";
  const message = String((err as { message?: string })?.message ?? err);
  return (
    name === "InvalidStateError" ||
    name === "NoModificationAllowedError" ||
    /InvalidStateError|NoModificationAllowed|access handle|locked/i.test(message)
  );
}

export async function openPool(
  sqlite3: Sqlite3Static,
  onBusy: (attempt: number, error: string) => void,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => number = () => performance.now(),
): Promise<{ value: SAHPoolUtil } | { error: string }> {
  const started = now();
  let delay = FIRST_DELAY_MS;
  for (let attempt = 1; ; attempt++) {
    try {
      const value = await sqlite3.installOpfsSAHPoolVfs({ name: POOL_NAME, initialCapacity: 6 });
      return { value };
    } catch (err) {
      const error = `${(err as Error)?.name ?? "Error"}: ${(err as Error)?.message ?? err}`;
      if (!isLockError(err)) return { error: `The library's storage is unavailable (${error})` };
      if (now() - started >= BUSY_AFTER_MS) onBusy(attempt, error);
      await sleep(delay);
      delay = Math.min(delay * 2, MAX_DELAY_MS);
    }
  }
}

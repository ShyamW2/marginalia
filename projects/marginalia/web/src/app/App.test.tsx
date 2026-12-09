import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, type Location } from "react-router-dom";
import { App, findOverlayPathname } from "./App.js";
import { SHORTCUT_KEYS } from "../shortcuts/keys.js";

// This suite doesn't use vitest's `globals: true`, so RTL's automatic
// afterEach cleanup never registers — without this, each `render()` below
// piles onto the previous test's DOM instead of replacing it, and two tests
// both landing on /settings collide on "found multiple Settings headings".
afterEach(cleanup);

// `App` mounts several hooks that fetch on mount (useLibrary, appearanceSync,
// useServerHealth, and M45's capabilities.ts) against a server that doesn't
// exist in this test process — every one of them already treats a failed
// fetch as "use the sensible default" (an empty library, unset appearance,
// no software-rendering degrade), which is exactly what's under test here.
// Left unmocked, that's a real OS-level connection attempt per call instead
// of an immediate, deterministic rejection — fine alone, but under this
// workspace's full concurrent `pnpm -r test` run the real round-trips were
// occasionally slow enough to blow `findByText`'s default 1s timeout
// (found live, M45). Mocking the rejection keeps the same behavior these
// hooks were already written to handle, just without depending on real
// socket timing.
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Builds just enough of a `Location` for `findOverlayPathname` — it only
 * ever reads `.pathname` and `.state.background`. */
function loc(pathname: string, background?: Location): Location {
  return { pathname, search: "", hash: "", state: background ? { background } : null, key: "test" } as Location;
}

describe("App", () => {
  it("renders the library route by default", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );
    // Routes are code-split (React.lazy) — chunk resolution is async even
    // when instant, so the route's content can't be asserted synchronously.
    // The floating nav cluster (M19.7) is App-level, not code-split, so it's
    // there immediately.
    expect(screen.getByRole("link", { name: "Library" })).toBeTruthy();
    expect(await screen.findByText("Your library is empty")).toBeTruthy();
  });

  it("renders the settings route", async () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeTruthy();
  });

  it("`s` closes settings when it's already open, instead of stacking a second /settings entry", async () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeTruthy();

    fireEvent.keyDown(window, { key: "s" });

    await waitFor(() => expect(screen.queryByRole("heading", { name: "Settings" })).toBeNull());
    expect(await screen.findByText("Your library is empty")).toBeTruthy();
  });

  it.each([SHORTCUT_KEYS.desk, SHORTCUT_KEYS.list])(
    "%s closes an open Settings and lands on the desk (M22.5)",
    async (key) => {
      render(
        <MemoryRouter initialEntries={["/settings"]}>
          <App />
        </MemoryRouter>,
      );
      expect(await screen.findByRole("heading", { name: "Settings" })).toBeTruthy();

      fireEvent.keyDown(window, { key });

      await waitFor(() => expect(screen.queryByRole("heading", { name: "Settings" })).toBeNull());
      expect(await screen.findByText("Your library is empty")).toBeTruthy();
    },
  );

  // M22.6 "`q` closes the Scan it opened, and the Digest gets `g`": before
  // this fix, a bare `q`/`g` press fell through the Scan/Digest overlay's
  // Escape-only scope to ReaderPage's still-mounted binding, which always
  // navigated forward — pushing scan-over-scan instead of closing. Each case
  // below is opened exactly as `openScanFrom`/`openDigestFrom` open it: a
  // real `background` location so `App.tsx`'s `closeScan`/`closeDigest` has
  // something to `navigate(-1)` back to.
  it.each([
    { key: SHORTCUT_KEYS.scan, prefix: "scan", dialogName: "Scan" },
    { key: SHORTCUT_KEYS.digest, prefix: "digest", dialogName: "Digest" },
  ])("`$key` closes the $dialogName it opened, back to the reader underneath (M22.6)", async ({ key, prefix, dialogName }) => {
    render(
      <MemoryRouter
        initialEntries={[
          { pathname: "/read/book-1" },
          { pathname: `/${prefix}/book-1`, state: { background: { pathname: "/read/book-1" } } },
        ]}
        initialIndex={1}
      >
        <App />
      </MemoryRouter>,
    );
    // The first test to open the Scan pays for its chunk's cold import, which
    // under the full concurrent `pnpm -r test` run outlasted findBy's default
    // 1s (still on the route's Suspense fallback; seen twice, 2026-12-10).
    expect(await screen.findByRole("dialog", { name: dialogName }, { timeout: 5000 })).toBeTruthy();
    // `ReaderPage` (the room underneath) and the overlay are separate
    // code-split chunks — waiting for the dialog alone doesn't guarantee the
    // reader has also finished mounting (and registering its own shortcut
    // scope) by the time the key is pressed. "Back to library" only ever
    // comes from `ReaderPage`'s own not-found branch, so it's the signal
    // that the room underneath is really there too.
    await screen.findByText("Back to library", undefined, { timeout: 5000 });

    fireEvent.keyDown(window, { key });

    await waitFor(() => expect(screen.queryByRole("dialog", { name: dialogName })).toBeNull());
    // Proves the reader room, not the Desk: still there once the overlay closes.
    expect(screen.getByText("Back to library")).toBeTruthy();
  });
});

describe("findOverlayPathname", () => {
  it("finds a prefix at the current location", () => {
    expect(findOverlayPathname(loc("/scan/book-1"), "/scan/")).toBe("/scan/book-1");
  });

  it("finds a prefix one level back, behind an open Settings", () => {
    const scan = loc("/scan/book-1");
    expect(findOverlayPathname(loc("/settings", scan), "/scan/")).toBe("/scan/book-1");
  });

  it("walks the whole chain — a Settings stacked on a Settings stacked on a Scan (M22.5)", () => {
    const scan = loc("/scan/book-1");
    const settingsOverScan = loc("/settings", scan);
    const settingsOverSettings = loc("/settings", settingsOverScan);
    expect(findOverlayPathname(settingsOverSettings, "/scan/")).toBe("/scan/book-1");
  });

  it("returns null when the prefix isn't anywhere in the chain", () => {
    expect(findOverlayPathname(loc("/settings", loc("/")), "/scan/")).toBeNull();
  });
});

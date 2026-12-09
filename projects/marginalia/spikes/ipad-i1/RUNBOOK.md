# M50 spike: running it on the iPad

Throwaway. TASKS.md M50 / IPAD.md I1. Not part of the pnpm workspace. Delete it once M50's
answers are in NOTES.md.

**What it is:** a Capacitor 9 shell (`ios/`) hosting one probes page (`src/`). Probes 1 and 2 run
in a Worker with WASM SQLite on OPFS (the SAH-pool VFS). Probe 3 runs epub.js, pdf.js and the
real `web/src/reader/pageSnapshot.ts`. Probe 4 navigates the same WebView to the real app on the
Mac. All the native code is in `ios/App/App/CapacitorView.swift`.

## 0. Once, on the Mac

**Stay on Node 24.** Don't switch your shell to Node 20: the Capacitor CLI requires Node 24 or
later, so `sync` and `open` need it. `bench:mac` is the one exception, and it picks up Node 20
(`/opt/homebrew/opt/node@20`) by itself, for that command only.

```sh
cd projects/marginalia/spikes/ipad-i1
npm install
npm run bench:mac   # copies + scrubs data/marginalia.sqlite, records the SQL trace, times the Mac
npm run sync        # builds the page and copies it into ios/
npm run sim         # optional: a simulator dry run (checks the shell, answers nothing)
npm run open        # opens Xcode
```

The bench copy in `public/bench/` is your real library, with API keys and the vault path
blanked. It's gitignored. It was last generated on 2026-12-08, so skip `bench:mac` unless the
library has changed since.

**Why the bench uses Node 20:** as of 2026-12-08, the project's `better-sqlite3` on this Mac is
compiled for Node 20, and the bench loads that copy. Probe 4 needs it rebuilt for Node 24.
After that rebuild, `bench:mac` fails with a `NODE_MODULE_VERSION` error. To re-run it, first
delete the `PATH=/opt/homebrew/opt/node@20/bin:$PATH` prefix from the script in
`package.json` (not yet tried on Node 24). The Mac timings will then come from Node 24, while
the ones in NOTES.md "M50" are from Node 20.

## 1. Xcode → the iPad

1. Select the **App** target → *Signing & Capabilities*. Set **Team** to your Apple ID (a free
   account is fine). If the bundle id `dev.marginalia.spike.i1` is refused, change it to
   anything unique.
2. On the iPad: *Settings → Privacy & Security → Developer Mode* must be on.
3. In Xcode's run-destination menu, pick the iPad (it shows as **sw ipad**). Press Run.
4. First launch only: *Settings → General → VPN & Device Management* → trust your developer
   certificate. Then launch again.

A free-account install expires after 7 days. That's enough for this spike.

## 2. The probes, in order

Each button records its result to localStorage, so results survive force-quits and reboots.
When you're done, **Copy results (markdown)** at the top and paste it into NOTES.md "M50".

### Probe 1: OPFS durability (the gate)
1. **Request persistence**, then **Write 50 MB**, then **Verify** with the note set to `baseline`.
2. Force-quit (swipe up in the app switcher). Relaunch. **Verify** with `after force-quit`.
3. Reboot the iPad. Relaunch. **Verify** with `after reboot`.
4. **Fill disk** (leaves 500 MB free by default; it asks first). Use the iPad for a few
   minutes: open Photos and Safari, which nudges iOS to purge. Optionally reboot. **Verify**
   with `after pressure`. Then **Release** (deleting the app also frees it).

A **no** here is `present: false`, `bad > 0`, or `integrity` not `ok`. That stops the arc
until IPAD.md §1 is amended (TASKS.md M50).

### Probe 2: WASM SQLite speed
**Run bench.** The table shows iPad OPFS, iPad memory, Mac better-sqlite3 and Mac WASM-in-Node
for the same trace (East of Eden: scan, search, and the context ladder's three rungs).
`rows differ` in red means the replay is not doing the same work, so don't trust that row.

### Probe 3: epub.js, pdf.js, the snapshot
1. **Run transports (fixture).** This records which way of handing epub.js a book works under
   `capacitor://`. Optionally pick a real EPUB from Files, which re-runs it on a heavy book.
2. **Highlight test**, **Page snapshot**, **Render PDF**.
3. Select text in the book yourself, then answer the yes/no rows. Compare the snapshot with the
   live page above it. *The simulator already shows the content magnified about 1.25× and cropped
   on the right* (NOTES.md "M50"). On the iPad, record whether it's the same, worse (≈2×,
   banded), or right.

### Probe 4: memory, the real app
1. On the Mac, from `projects/marginalia`, rebuild `better-sqlite3` for Node 24, then start
   the app:
   ```sh
   pnpm rebuild --recursive better-sqlite3
   pnpm dev
   ```
   Without the rebuild, `pnpm dev` should fail on Node 24 (see §0). The installed
   Marginalia.app carries its own copy and isn't affected. Make the dev app reachable from
   the iPad the way iPad Safari reaches it today (Tailscale).
2. In the spike: enter that URL → **Open the real app**. A small badge bottom-left leads back.
3. Open the Desk (3D), switch to the shelf, open a book, and turn pages for a while (curl on).
   Then open a second book.
4. Back in the spike: **Show load log**. Every load is listed with its navigation `type`. A
   `reload` you didn't trigger is a WebContent memory kill: that's a **no** for this probe.
   Answer the yes/no rows.
5. Numbers: on the Mac, Safari → *Develop → sw ipad → (the page)* → *Timelines* → enable
   *Memory*, then repeat step 3 and note the peak. Or use Instruments → *Activity Monitor* on
   the iPad and watch the `com.apple.WebKit.WebContent` process. **Memory + disk** shows only
   the app process, which is not where the page's memory lives.

## 3. What this spike already knows (simulator, 2026-12-08)

These are not gate answers. See NOTES.md "M50" for the numbers.
- The OPFS SAH pool installs under `capacitor://`, and no COOP/COEP headers are needed.
- epub.js loads books with XHR, so **a fetch-only `/api` interceptor gets 0 hits and the book
  never opens**. ArrayBuffer, blob URL and an XHR shim all work.

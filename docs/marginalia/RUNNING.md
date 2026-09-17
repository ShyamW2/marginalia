# Running Marginalia

There are three ways to have Marginalia open in front of you. They share the same
server code and the same `data/` — they are not three different apps — but they differ
in what runs where, and each has a different quirk worth knowing before you hit it
cold. This doc is the plain map; DESKTOP.md is the spec behind it.

| | Command | What you get | Hot reload |
|---|---|---|---|
| **1. Web** | `scripts/run-web.sh` (`pnpm dev`) | API server + Vite dev server, open in your own browser | Yes |
| **2. Electron (dev)** | `scripts/run-electron.sh` (`pnpm electron`) | Same server, opened in an Electron window instead of a browser tab | No — rebuild and re-run |
| **3. Packaged `.dmg`** | `scripts/build-dmg.sh` (macOS only) | A real, double-clickable `Marginalia.app`, no repo checkout needed to run it | No — this is a release artifact |

All three read and write the same `projects/marginalia/data/` on this machine (library,
highlights, settings) — see the README's "Where your data lives" section. Switching
between them mid-session is safe; they aren't running at the same time.

## 1. Web — `scripts/run-web.sh`

```bash
scripts/run-web.sh
```

This is `pnpm dev`: two processes side by side (`concurrently`), the API server
(`tsx watch`, restarts itself on a file change) and the Vite dev server (HMR — a UI
change shows up without a reload). Open the URL Vite prints, normally
**http://localhost:5173** — that's the one with hot reload, not the API's own port
(5175, direct-only, no UI there).

This is what you want for anything you're actively editing. It's also the only one of
the three where a code change shows up without you doing anything.

## 2. Electron (dev) — `scripts/run-electron.sh`

```bash
scripts/run-electron.sh
```

This is `pnpm electron`: a real, non-watching build of `shared`/`server`/`web`/
`electron`, then an Electron window loads the built UI from the server, same as
production. The server itself runs inside Electron's own bundled Node runtime
(`utilityProcess.fork`, in `electron/src/serverProcess.ts`) — **not** whatever `node`
is on this shell's `PATH`. That's a real, useful difference from Way 1: this is the
path to use if you're checking Electron-specific behavior (window state, the GPU
detector, the native-module bindings) rather than the reader itself.

No hot reload. A code change needs the script re-run to be picked up.

⚠️ **If you see a `better-sqlite3` ABI error here but not in Way 1**, that's expected
and not a bug — Electron's Node ABI differs from your system Node's, so the module
needs its own rebuild. `pnpm rebuild -r better-sqlite3` from the repo, matching the
README's install-trap section, is the general fix; the packaging scripts in Way 3 do
this automatically for a released build.

## 3. Packaged `.dmg` — `scripts/build-dmg.sh`

```bash
scripts/build-dmg.sh          # arch autodetected from this Mac
scripts/build-dmg.sh arm64
scripts/build-dmg.sh x64
```

macOS only. Builds a real `Marginalia.app` inside a `.dmg`, in `release/` — the same
artifact form you'd get from GitHub Actions or hand to someone else. Under the hood
this chains `tsc -b` → `stage.mjs` (stages and platform-prunes the server, its full
dependency closure, and the web build for the target arch) → `rebuild-native.mjs`
(rebuilds `better-sqlite3` against Electron's ABI) → `electron-builder`. Skipping
straight to `electron-builder` ships a DMG with native modules built for the wrong
Node ABI — that's the actual bug the M47 fix ([TASKS.md](TASKS.md) M47, the
"rebuild electron/dist before packaging" fix) was about. Use the script, not the raw
`electron-builder` command, for that reason.

This is genuinely standalone: nobody who opens the resulting `Marginalia.app` needs
Node, pnpm, or a repo checkout — Electron carries its own Node runtime (currently
Node 24, well past what any of the app's dependencies need), and every native
dependency is already built for it inside the bundle.

⚠️ **Not signed or notarized yet** (M48, unscheduled — see DESKTOP.md). Two different
things follow from that, and they matter for different reasons:

- **Opening the `.dmg` this script just built, on this same Mac, is fine.** A file a
  local build just wrote has no `com.apple.quarantine` attribute, and Gatekeeper's
  "is damaged and can't be opened" dialog is triggered by that attribute, not by the
  absence of a signature on its own. If you still see it, right-click the `.app` →
  Open → Open once, or `xattr -cr /Applications/Marginalia.app` after copying it
  there.
- **The moment this `.dmg` travels — downloaded from a GitHub Release, AirDropped,
  sent over Slack — macOS sets that quarantine flag**, and it *will* show the
  "damaged" dialog on a machine that's never seen this repo. That's expected until
  M48 ships signing and notarization, not a build defect — don't chase it as one.

## Which one should I actually run?

- Editing the reader, the server, or anything UI-facing → **Way 1**.
- Checking something Electron-specific (window state, GPU detection, the packaged
  server path) without a full package → **Way 2**.
- Producing something to test end to end or hand to someone → **Way 3**, and read the
  quarantine note above before you're surprised by it.

There's a fourth, closely related mode not covered here because it isn't Electron at
all: `pnpm build && pnpm start` serves the production build directly over HTTP, no
Electron involved — that's what `scripts/serve-private.sh` wraps for the Private
rung (SHIPPING.md), for reaching Marginalia from another device on your network.

# iPad — Marginalia as an installable iPadOS app

*The iPad rung of `docs/SHIPPING.md`, specified. That document ranks the rungs. This one is
the arc that takes this rung, and it is **binding for I1–I6** (TASKS.md M50–M55).*

**Status: decided, specified and scheduled 2026-12-08.** The entry and the
alternatives that were rejected are in `docs/decisions.md` 2026-12-08. **This is the only
document about running Marginalia on an iPad.** SHIPPING.md, DESKTOP.md and PRODUCT.md point
here and no longer restate any of it. Touch *behaviour* (gestures, the selection callout,
`100dvh`) is not covered here. That was settled and built in M31 (TASKS_DONE.md, decisions.md
2026-08-27), and it carries over unchanged.

**The desktop app does not change** because of anything in this arc, except where §3 moves
code without changing what it does. The operator ruled this explicitly on 2026-12-08.

---

## 1. What is being shipped, decided

| Question | Ruling |
|---|---|
| Shell | **Capacitor.** A native iPadOS app hosting `web/` in `WKWebView`, with small Swift plugins for what the browser engine can't do. It is the closest iOS equivalent of Electron, with one difference that shapes the whole arc: **there is no Node.** §3 covers the consequences. |
| Where the server runs | **On the device**, in a Web Worker inside the app. No second machine is needed. The Tailscale route the iPad uses today (decisions.md 2026-08-27) stays as a dev convenience. It is not the product. |
| Database | **WASM SQLite in that Worker, persisted to OPFS**, using synchronous access handles so the server's synchronous `better-sqlite3` style carries over. **I1 passed (2026-12-08):** the database survived a force-quit, a reboot, and a disk filled until iOS had nothing left to purge, and `persist()` is refused, so nothing depends on it. *Residual risk, accepted untested:* eviction while backgrounded, when another app needs space, and the 7-day-idle case. Backstops: sync (§5), and Capacitor's native SQLite plugin (§8) if eviction is ever seen. |
| Targets | **iPadOS only.** The app may run on an iPhone, but no layout is designed or verified for one. |
| LLM providers | **`chatgpt-signin`** (new: OpenAI's official "Sign in with ChatGPT", drawing on the plan's allowance) and **`openai-compatible`** (existing: Gemini through AI Studio, OpenRouter, a remote Ollama, and so on). **No Claude on iOS** (§4). |
| Audio | **Shelved on iOS.** Kokoro, the ONNX runtime and its 200+ MB of weights stay desktop-only. The UI hides audio through a capability flag (§3.4). |
| Vault | **Publishing is supported** to a folder the reader picks in the Files app (typically their iCloud Obsidian vault), held through a security-scoped bookmark. Until that plugin exists, publish is hidden by capability. It is never faked by writing somewhere the reader can't see. |
| Library | **Separate per device until I6.** I6 adds sync through iCloud (§5). |
| Linux | **Out of sync.** There is no iCloud Drive client for Linux. The Linux box keeps its own library. |
| Distribution | **Xcode run-to-device** while developing, on a free Apple ID; the app has to be reinstalled every 7 days. **The paid $99 Developer account is required for I6** (the iCloud capability is not available to free provisioning) and for TestFlight. App Store publication is the Stores rung and is not part of this arc. |

---

## 2. The ground truth (measured 2026-12-08)

What the server is, so that "port the server" means something specific:

| Area | Lines (non-test TS) | On iOS |
|---|---|---|
| `digest/` | 3,718 | Ports as is. Runs already resume (`digest_runs.resumes_at`), which matters because iOS suspends a backgrounded app. |
| `library/` (EPUB unzip, `htmlparser2`, pdf.js, import) | 3,345 | Ports. `adm-zip` → `fflate`. `@napi-rs/canvas` (`library/pdf/rasterize.ts`) → `OffscreenCanvas`. |
| `routes/` (Express) | 3,215 | Becomes framework-free handlers (§3.3). |
| `llm/` | 3,040 | `anthropic.ts`, `claudeAgent.ts` and `codexCli.ts` stay on desktop. The context ladder, caching and usage accounting port. |
| `annotations/` | 1,370 | Ports. |
| `audio/` | 1,254 | Stays on desktop. |
| `dictionary/` | 804 | Ports; `wordnet-db`'s data is bundled. |
| `vault/` | 648 | Ports, behind the file seam. |
| `settings/`, `jobs/`, `notepad/` | 692 | Port. |

Facts the plan depends on:
- **45 server files import `better-sqlite3`**, and every one of them uses it synchronously.
  An async database (Capacitor's SQLite plugin, for example) would mean rewriting each call
  site. Synchronous WASM SQLite in a Worker would not.
- **15 server files touch `node:fs`**. They go behind the file seam (§3.2).
- **33 web files call `fetch("/api/…")` directly**, three of them reading streamed bodies
  (`threads/streamThread.ts`, `reader/streamDefine.ts`, `jobs/jobsApi.ts`). The UI has no
  central client, so the iOS transport has to be a `fetch` interceptor (§3.3). Changing 33
  call sites is not an option.
- **Primary keys for annotations are text ids** (`highlights`, `threads`, `messages`), so two
  devices can create rows offline without colliding. **Resources are content-addressed**, so
  one book has one id everywhere.
- **Deletes are hard** (`annotations/highlights.ts:432-445`), and not every mutable table
  has `updated_at`. I6 changes both.
- **The touch layer is not done** *(corrected 2026-12-08 by I1; this line said it was)*.
  M31's §0 layout work (the manifest, `100dvh`, safe areas) was verified on the iPad. Its
  touch section C was not: its own record says nothing in it was driven on a finger. On the
  device, in Safari as well as in the app, the selection pill never appears, and the curl
  does not follow the finger. **M50.5 finishes that work in Safari, before I4.** I5 then
  stays what it was meant to be: what changes when the same UI runs in `WKWebView`
  instead of Safari, not a touch redesign.
- **The reader's frame rate on the iPad is unmeasured on a production build.** I1 saw ~5 fps
  on the dev server, with Timelines recording. M50.5 §A1 measures it properly, and I4 waits
  for the number.

---

## 3. The architecture

### 3.1 Package layout

```
shared/    unchanged
core/      NEW: the server's logic, moved out of server/. Compiled without @types/node.
server/    Node host: Express, better-sqlite3, node:fs, Kokoro, the CLI providers.
web/       the UI, unchanged structure.
electron/  the Mac shell, unchanged.
ios/       NEW: the Capacitor project, the Worker host, the /api interceptor, Swift plugins.
```

⚠️ **`core/` must not see Node's types.** Its tsconfig omits `@types/node`, so any Node API
used in shared logic fails to compile. That is the whole mechanism that stops the two hosts
drifting apart. Do not add `@types/node` to fix a build error. The error is the seam doing
its job.

### 3.2 The seams `core/` takes

Each one is a narrow interface with exactly two implementations. This is the same discipline
as `LLMProvider` (CLAUDE.md "One narrow seam per subsystem").

| Seam | Desktop (`server/`) | iOS (`ios/`) |
|---|---|---|
| `Db`: prepare/run/get/all/transaction, **synchronous** | `better-sqlite3` | WASM SQLite + OPFS sync access handle. **The pool install retries with backoff**: the handles are exclusive locks, and I1 saw `InvalidStateError` while a departing page still held them, which a WebContent reload reproduces. After a bounded wait, show a designed "busy" state, never an empty library. |
| `Files`: read, write, list and remove under named roots (library, digests, models, dictionary) and the picked vault folder, **asynchronous** | `node:fs` under `paths.ts` | OPFS for library and cache; the bookmark plugin for the vault |
| `Zip`, `Canvas` | `fflate` (both hosts), `@napi-rs/canvas` | `fflate`, `OffscreenCanvas` |
| `Hash`: SHA-256, synchronous *(added in M51)* | `node:crypto` | a JavaScript digest |
| `Secrets` (synchronous reads) | the existing settings store | Keychain plugin, loaded at boot and written through |
| `Platform.capabilities()` | everything on | `audio: false`, `cliProviders: false`, `vault` set by the plugin |

**One migrations file runs on both.** No platform ever gets its own schema.

### 3.3 Transport: the same `/api` on both hosts

The route modules become plain handlers: `(request) => Response | Promise<Response>`, using
the web-standard `Request`/`Response` types. Streams are `ReadableStream` bodies.
- **Desktop:** a thin Express adapter mounts the handler table, so the HTTP API is
  byte-identical to today's.
- **iOS:** the main thread installs a `fetch` interceptor **and an `XMLHttpRequest` shim**.
  Any request whose path starts with `/api/` is posted to the Worker, and the Worker's
  `Response` (streamed body included) is handed back. Everything else goes to the real
  `fetch` / XHR. *Why both (I1, 2026-12-08):* epub.js loads books with `XMLHttpRequest`
  (`epubjs/src/utils/request.js`). On the device, a fetch-only interceptor got 0 hits and
  `book.ready` never resolved, while the XHR shim opened the book in 13–25 ms. Changing
  `EpubRenderer` to fetch bytes itself was rejected, because it bends desktop code to one host
  (§3.4).
- **Asset URLs** (book files that epub.js and pdf.js load, page images) go through the same
  interceptor and shim, answered from OPFS. The UI keeps asking for the same paths. pdf.js
  and its module worker load from `capacitor://localhost/assets/` without help (I1: page 1
  rendered in 34 ms).

### 3.4 Capabilities, never platform checks

The UI asks `capabilities`, never `isIOS`. This is settled decision 17c applied to
platforms: an `if (platform === "ios")` in a component means the seam has been bypassed. A
feature a host lacks is **hidden**. It is never shown and then failed.

---

## 4. Providers on iOS

- **`chatgpt-signin` (new, iOS first).** OpenAI's official "Sign in with ChatGPT" for
  third-party apps (launched 2026-09-29). Requests draw on the plan's Codex allowance, and
  OpenAI lets the user cap usage per app. It is an OAuth flow plus HTTPS, so no CLI is
  involved. At launch it covered "personal local projects", and paid or hosted apps apply
  separately. ⚠️ **Re-read the current terms and eligibility when I4 starts.** Sources
  disagreed on which plans qualify and whether the app must register; this was checked in
  2026-12 and could change. It is a new `LLMProvider` implementation and adds no new call
  sites. Using it on desktop as well is left open (§8).
  *Re-read 2026-12-09 (M53):* a personal local app fits the self-serve wording, but the only
  documented native flow is a **pre-registered public client** with a **Universal Link**
  redirect (an `apple-app-site-association` file on a domain the operator controls), signed
  in through `ASWebAuthenticationSession`, never the `WKWebView`. Inference is the Responses
  API, so this is new provider code, not an `openai-compatible` preset. Blocked on the
  operator; details in NOTES.md "M53".
  *Built 2026-12-09 (later), without either:* the docs' **local-app** flow registers the
  install itself (`client_id=dynamic_agent_client`) and requires a loopback redirect, which
  the app answers by listening on 127.0.0.1 while the system sign-in sheet is open. The
  refresh token stays in native code. Design and probes: decisions.md 2026-12-09 "M53, later".
- **`openai-compatible` (existing).** Unchanged. A Gemini AI Studio key works through
  Google's OpenAI-compatible endpoint, and AI Studio has a free tier. ⚠️ Free-tier data may
  be used to improve Google's models. The provider settings must say so beside that preset,
  because the context ladder sends whole books.
- **No Claude on iOS.** Anthropic's terms restrict Free, Pro and Max login tokens to Claude
  Code and claude.ai, and name the Agent SDK as not permitted, so a subscription route can't
  exist on iOS. An API key would work, and the operator declined it for iOS (2026-12-08).
  The `anthropic` provider is simply not registered on the iOS host.
- **Not built, and not to be proposed again:** extracting or impersonating any CLI's
  subscription login, or relaying iPad requests to a Mac running `claude`/`codex`. The first
  breaks the providers' terms and risks the account. The second is the same Agent SDK use
  one hop further away, and it also needs the Mac to be on.

---

## 5. Sync (I6)

Push a book's changes when it closes, and pull when it opens, through iCloud Drive.

**Each device writes only its own file, one per book:**

```
<iCloud container>/Marginalia/sync/v<schema>/<resource-id>/<device-id>.json
                                     /blobs/<resource-id>.<ext>
```

A device rewrites only its own log file. It reads every other device's file and merges them
into its own database. Two devices never write the same file, so iCloud never produces a
"conflicted copy". ⚠️ This is the rule that keeps the design simple. A shared file per book
is the obvious design and the wrong one.

**Merge is row by row, and idempotent:**
- **Append-only rows** (`messages`): union by id. This is always correct.
- **Mutable rows** (highlight kind and note, tags, reading position, `resource_ai_settings`):
  the row with the newest `updated_at` wins. Add `updated_at` to every synced table that
  lacks it.
- **Deletes write a tombstone** (`deleted_at`) instead of removing the row. A tombstone beats
  any edit older than it. Without tombstones, the other device would push the deleted
  highlight back.
- **Derived but expensive rows** (digests, thematic runs, substrate): newest run wins. They
  sync because they cost real tokens to build.
- **Never synced:** the audio cache, `settings`, `provider_profiles`/`provider_roles` and
  secrets, `shelf_state`, the desk layout, `llm_usage`.

**Book files** upload once to `blobs/`, keyed by their content address. They never change
(settled decision 5), so they can never conflict.

**Schema-version guard (a hard rule).** The Mac and the iPad will update at different times.
A device that finds sync data under a newer `v<schema>` **refuses to merge it** and asks the
reader to update. It never guesses. This is the one place where updating each app separately
can lose data.

**Triggers:** pull when a book opens; push when it closes; also push when the app goes to the
background, because iOS kills apps without the book ever being "closed". iCloud uploads on
its own schedule, so a pull can be stale. That is acceptable because the merge is
idempotent: a late change arrives on the next pull and is never lost.

**Hosts:** the Mac reads and writes the container under `~/Library/Mobile Documents/` with
plain `fs`, since the Desktop app is not sandboxed. iOS reaches its ubiquity container
through a small Swift plugin. **Linux is excluded.** The sync root is a setting, so a
Syncthing or rclone folder could be used later without changing the design.

**The vault needs nothing extra.** It is a one-way projection of the database (settled
decision 6), so two devices with the same synced rows publish the same notes.

**Settled decision 10:** iCloud is a cloud dependency, so it is a named exception, **off by
default**, recorded in decisions.md 2026-12-08 (SHIPPING.md rule 5).

---

## 6. The milestones

Scheduled 2026-12-08. The checklists and acceptance criteria are in `TASKS.md`. In order:
I2 and I3 improve the desktop codebase on their own, so stopping after them is not wasted
work.

| Here | TASKS.md | What |
|---|---|---|
| I1 | M50 | Gate: a spike on a real iPad. **Passed 2026-12-08** |
| — | M50.5 | M31's touch work finished, and the frame rate measured, in iPad Safari (inserted after I1; runs alongside I2–I3) |
| I2 | M51 | `core/` extracted |
| I3 | M52 | Handlers, not Express |
| I4 | M53 | The iOS host |
| I5 | M54 | The `WKWebView` pass |
| I6 | M55 | Sync |

---

## 7. Keeping two variants maintained

- **One repo, one branch, one version number.** A feature lands once in `core/` or `web/`
  and both apps get it on their next build. There is no long-lived iOS branch.
- **Each seam is tested twice.** `core/`'s suite runs against `better-sqlite3` and against
  WASM SQLite. The WASM build runs in Node, so vitest covers both and a disagreement shows
  up in CI rather than on the iPad.
- **Platform differences live in host code and capability flags only.** Every milestone
  after this arc adds one line to its acceptance criteria: *"on iOS: works / hidden by
  capability"*.
- **Releases:** Mac through electron-builder, as now. iOS through Xcode run-to-device, and
  TestFlight once the paid account exists. One release script bumps the version and builds
  both. The sync schema guard (§5) is what makes uneven updates safe.

---

## 8. Considered and rejected

- **The iPad as a thin client of the Mac over Tailscale.** It works today and stays the dev
  loop. As the product it is rejected because it needs the Mac on and reachable.
- **`nodejs-mobile`.** It embeds Node in an iOS app and Apple permits it, but it is thinly
  maintained, every native module has to be cross-compiled for iOS, and ONNX almost certainly
  will not build. Building on it would trade a port we control for a runtime we don't.
- **Capacitor's native SQLite plugin as the first choice.** It is async, so all 45 call sites
  would need rewriting. It stays the fallback if I1's OPFS check fails.
- **React Native, Flutter or a native Swift rewrite.** Each throws away a UI that is built,
  verified on the device and DOM-dependent (epub.js, pdf.js, the CFI anchoring). Swift would
  give the best Pencil support, and is the right question only if the iPad becomes the
  primary platform.
- **Tauri mobile.** It needs a Rust backend, which makes it a rewrite (DESKTOP.md §7.1).
- **Sync by overwriting a shared per-book file.** It loses the other device's work and
  produces iCloud conflict copies (§5).

## 9. Deliberately left open

- **Claude on desktop.** `claude-agent` uses the Agent SDK on a Pro/Max login, which
  Anthropic's terms name as not permitted. The operator chose on 2026-12-08 to leave desktop
  unchanged for now. This is recorded so it is decided on purpose later, and it matters most
  before anyone outside the operator installs the Desktop app.
- **`chatgpt-signin` on desktop**, possibly replacing `codex-cli` and its CLI dependency.
- **Drawing with Apple Pencil.** Pointer Events deliver `pointerType: "pen"` with pressure
  and tilt in `WKWebView`, so this no longer needs a native shell or Swift. The design is
  still the one in TASKS.md "Future arcs".
- **iPhone layout.**
- **App Store publication** (the Stores rung), and the bundle id, which should share the
  Desktop app's prefix once M48 fixes the name.

# The iPad app: building, installing, and the M53 device run

`ios/` is the iPad host (IPAD.md §3): core/ in a Web Worker over WASM SQLite on OPFS, the
`/api` transport, and the Capacitor shell in `native/`. This file is the operator's part.

## Once, on the Mac

Node 24 (the Capacitor CLI needs it). From `projects/marginalia`:

```sh
pnpm install
cd ios
pnpm sync      # builds the page (web/ through src/main/boot.ts) and copies it into native/
pnpm open      # opens native/App/App.xcodeproj in Xcode
```

In Xcode: the **App** target → *Signing & Capabilities* → **Team**: your Apple ID (a free one is
fine). If the bundle id `com.marginalia.reader.dev` is refused, change it to anything unique.
Pick the iPad as the run destination and press **Run**. On the iPad, the first time only:
*Settings → Privacy & Security → Developer Mode* on, and *Settings → General → VPN & Device
Management* → trust the certificate. A free-account install expires after 7 days.

## The development loop (hot reload on the device)

```sh
cd ios && pnpm dev                                   # Vite on port 5174, reachable on the LAN/tailnet
MARGINALIA_DEV_URL=http://<mac>.<tailnet>.ts.net:5174 pnpm exec cap sync ios
```

Then Run from Xcode. The app loads the page from the Mac, but **the server still runs on the
iPad**, in the Worker: the Mac serves code, never the library. ⚠️ OPFS belongs to the page's
origin, so the dev-loop library (`http://<mac>…`) is a **separate library** from the installed
build's (`capacitor://localhost`). `pnpm sync` with no variable puts the bundled page back.

Debugging: Safari on the Mac → *Develop → (the iPad) → Marginalia*. The Worker appears as
`marginalia-core`.

## The M53 acceptance run

TASKS.md M53: *on the iPad, with the Mac switched off*. Use a `pnpm sync` build (not the dev
loop), and record each line as yes/no in NOTES.md "M53 Verify".

1. **Import an EPUB** with *Import book* (the Files picker). **Import a PDF** from the Files app:
   long-press it → *Share* → **Marginalia** (or *Open in…*). The app comes to the Desk, and the
   book arrives there.
2. **Read**: open each. A book never opened before opens at its start.
3. **Highlight** a passage from the pill. It paints.
4. **Ask with `chatgpt-signin`**: *Settings → LLM → Edit* (or *+ New profile…*) →
   *Prepaid subscription* → **OpenAI — ChatGPT** → **Sign in with ChatGPT**. A system sheet
   ("Marginalia wants to use openai.com to sign in") opens on ChatGPT's login. Sign in and
   approve. The sheet should briefly show "Signed in. Returning to Marginalia…" at a
   `127.0.0.1` address and close by itself. The account line then reads "Signed in as …", and
   the Model field becomes a list. Pick one, Save, assign the profile to Query, and Ask about
   a highlight. Record: whether the sheet closed on its own (if it stays open on the
   127.0.0.1 page, close it and record what the account line says), the models offered, and
   the answer. Then force-quit and Ask again: the sign-in must survive.
5. **Ask with a Gemini key**: *Settings → LLM → Edit* (the Query role) → *Pay-per-use API* →
   **Google Gemini**. The free-tier notice appears under the tiles. Paste an AI Studio key and
   a model (e.g. `gemini-2.5-flash`), Save, then Ask about a highlight.
6. **Digest a book** (Summarise) with the same profile assigned to the Digest role.
7. **Publish to a picked vault folder**: *Settings → Desk → Choose folder…* → pick your Obsidian
   vault (or any folder in iCloud Drive) → Save. Then Publish from the book's card. Check the
   notes in Obsidian or the Files app.
8. **Force-quit** (swipe the app away), reopen: books, highlights, the digest, the thread and the
   vault folder are all still there.
9. Also note: no Listen / Play from here / turntable, no Audio divider, no Claude or CLI tiles,
   and no "Sign in once per machine" section. All of these are hidden by capability.

**The busy state** (decisions.md 2026-12-08 latest) shows only if the library's lock is still
held from a moment ago, for example right after the app is killed while something is being written.
If you ever see "Your library is busy", record how long it lasted. It must open by itself, and
it must never show an empty Desk instead.

## The M54 run: the installed app, not Safari

Build with `pnpm sync` and run from Xcode as for M53. Each step names what it re-runs. Record
the answers in NOTES.md "M54".

1. **The edit menu (new in M54).** Long-press a word in an EPUB. Only the pill appears: no
   Copy / Look Up / Translate bar. The selection handles are still there and drag. Repeat on
   the first line and on the last line of a page: the pill sits **above** the selection,
   and below only when the selection is at the very top. Then repeat in a PDF's native view.
2. **The menu survives where it belongs.** In *Settings → LLM*, long-press inside the API key
   field: the menu with **Paste** appears. Do the same in a note's text box. Then select book
   text again: the menu is gone again. With a hardware keyboard, ⌘C on a selection still
   copies. The iPad's menu bar (hold ⌘, or swipe down from the top with a keyboard attached)
   still lists its items.
3. **M31's touch list, in the app:** a one-finger horizontal drag turns exactly one page, even
   across a paragraph. A tap never turns. Dragging a selection handle never turns. A pinch
   resizes the text and never scales the page.
4. **The page snapshot (M50's 4.62%).** With a book open, attach Safari's Web Inspector to the
   app and run `await __marginaliaSnapshotProbe()` in the console. Record the JSON. If
   `transparentPct` is 0 (or ~0), that M54 item closes. Do it once in single-page mode and
   once in a spread. By eye: a curl, a slide and a book opening show no band, gap or black.
5. **Safe areas.** In portrait and landscape, and with Stage Manager or Split View if you use
   them: the reader's foot (the strip) and the nav pebble clear the home indicator and the
   status bar. Nothing hides under the camera edge. A downward swipe never reloads.
6. **The keyboard.** Open Ask and type a question: the composer stays above the on-screen
   keyboard, and the page doesn't jump or stay shifted after the keyboard closes. Same for the
   annotation editor and Settings fields. Then attach a hardware keyboard and repeat.
7. **The floors.** *Settings → Accessibility → Motion → Reduce Motion* on: page turns become
   the slide or dip, the Desk is still, and the book opening doesn't fly. Turn it off again.
   For lost WebGL, run `document.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()`
   in the Web Inspector console on the Desk: the Desk falls back to its designed state, and
   the list view (Tab) still works.
8. **WebGL memory over a long session.** Web Inspector → Timelines → Memory, ~10 minutes:
   Desk ↔ book a dozen times, curls, the shelf, a second and third book. Record the peak and
   whether it plateaus. M50 saw 751 MB peak over 80 s, still creeping. A WebContent reload
   (the inspector detaches, the app flashes) is a failure.
9. **Hidden states look designed.** Settings' LLM tab without Claude or CLI tiles, the Desk
   without a turntable, a book card without Listen, the reader strip without audio. Record any
   gap, orphaned divider or empty row where a hidden control used to be.
10. **Carried from M53:** step 7 of the M53 run (publish to a picked vault folder), then
    force-quit and publish again without re-picking.

## The M56 run: device defects

Build with `pnpm sync` and run from Xcode. Record the answers in NOTES.md "M56".

1. **Covers.** The Desk, the shelf and the list each show every book's real cover, not the
   lettered tile. (They load through `fetch` now, `web/src/library/coverImage.ts`.)
2. **Keycaps.** With no keyboard attached, no keycap shows anywhere: the reader strip, the
   Desk, Settings. Attach a hardware keyboard and press one key outside a text field (an arrow
   in a book will do): the keycaps appear and stay for the session. Typing into a note with
   the on-screen keyboard never brings them in.
3. **An open highlight.** *Not reproduced off the device; this step is the diagnostic.* Open
   a highlight (its panel open). Is its text readable through the colour? If it is hidden:
   attach Safari's Web Inspector to the app and run
   `getComputedStyle(document.querySelector(".marginalia-highlight")).mixBlendMode`, record it,
   then run
   `document.querySelectorAll(".marginalia-highlight").forEach(g => g.style.mixBlendMode = "normal")`.
   If the page looks **the same** as before, the blend isn't compositing in the app and M56's
   planned fix (paint the active mark behind the glyphs) applies. If the text *disappears only
   now*, the blend was working and the cause is somewhere else: record which theme, which page
   mode, and whether it was in fullscreen.
4. **The margin sweep.** Narrow margins, smallest then largest text, single page then spread,
   portrait then landscape: page through a whole chapter. Every page ends on a whole line, and
   the next page starts with the line after it. Then repeat a few pages after entering and
   leaving fullscreen, and after rotating. A cut line at the foot is a failure: note what you
   did just before it appeared.
5. **A linked quote.** *Not reproduced off the device.* Link three or four passages to one
   annotation, by both routes ("Link a quote" on a selection, and "Add additional quotes" in an
   open annotation), one of them in another chapter. After each **Add**, read the panel's count
   ("1 of 3"). The panel always shows the first quote; a new one appears in the count and
   behind ‹ ›. When one seems missing, close the panel and open it again: **if the count goes up
   now**, the row was written and the panel didn't refetch. **If it doesn't**, it was never
   written. Record which, and whether the banner still read "Add … to this annotation?" when
   you tapped Add.

_Re-check after the 2026-12-14 fixes (steps 1, 3 and 5 changed):_
- **1b. A book with no cover** shows its title near the head of the board on the Desk, the
  shelf and the list. A book whose cover is still loading never flashes the lettered board.
- **3b.** Open a highlight: its colour sits *behind* the text, which reads as plainly as
  unmarked text **at once**, without moving the panel. Close the panel: the strong colour
  goes. Repeat in Ink.
- **5c.** In select/add mode, the banner sits where the reader strip was (the strip's
  controls slide away and come back on ×). Turn a page: the banner stays whole. In
  fullscreen, it floats at the top and stays whole through a turn.
- **5b.** Open a bare highlight (no note, no question): "Add additional quotes" is there. In
  the mode, tap a quote that belongs to another annotation:
  - if that annotation has a note or a conversation, the banner asks "… has a note. Add these
    N quotes to it?". Confirm, and the panel moves to that annotation, with its note kept and
    the count grown by N;
  - if it has neither, it merges without asking.

  Tapping a bare highlight still asks "Add … to this annotation?".

## The M57 run: the page turn

Build with `pnpm sync` and run from Xcode, with Safari's Web Inspector attached to the app.
Screen-record at 60 fps for steps 1, 2 and 4, and step through the recording frame by
frame. Record the answers in NOTES.md "M57". The console lines quoted below come from dev
builds only.

1. **No flash.** In curl mode, read normally and turn 20 pages by dragging, then 20 in slide
   mode. No turn shows a black frame, a soft frame or the next page before the sheet lifts.
   In the console, count `turn capture: ahead` against `turn capture: fresh` at the grab. The
   back of the sheet no longer logs a line (since the first run). If grabs during
   steady reading are mostly `fresh`, record how long you were on each page.
2. **After a change.** Add a highlight, change the theme, change the font size, rotate. Each
   time, turn at once: the departing page must show the change. A stale page here is a
   correctness bug. Record which change it followed.
3. **Sharp text.** Run `await __marginaliaSnapshotProbe()` and record the JSON (the capture is
   now at 2×). Mid-slide, the departing page's text is as sharp as at rest.
4. **Flick.** In both modes, a quick 2 cm flick turns the page, and a slow 2 cm drag falls
   back. Each release logs `turn release: <mode> v=… progress=… → commit|back`. If a flick
   you meant falls back, or a drag you didn't mean commits, record the line. The numbers
   (0.65 px/ms, 4.4% since the first run) are tuned from those lines, and the final values go
   into TASKS.md M57. Also: a quick flick that stops and holds for a beat before lifting must
   fall back (`v=0.00`), and during a quick curl flick the sheet must stay under the finger
   from the first frame.
5. **Frame rate.** In Timelines (JavaScript & Events, Layout & Rendering, Rendering Frames),
   record one curl and one slide drag. For frames over 16.7 ms, record where the time goes:
   script, React renders, layout, or texture upload. Note whether the first curl of a session
   is slower than later ones (the shader compiles once). *Second run:* tick **Rendering
   Frames** before recording (the first export had none), and compare the curl grab's first
   320 ms against NOTES "M57 — the first iPad run". The back-of-sheet `load` should be about
   half of its 45–63 ms, and the second `load` should drop out.
6. **Memory under rapid turns.** Record a Timelines run with **Memory** while flicking 15
   curl turns as fast as you can. Before the first-run fixes, "other" climbed ~55 MB per curl
   turn until a full GC. Record the climb per turn now. Any black frame in this step is the
   finding: note the turn number and the theme.


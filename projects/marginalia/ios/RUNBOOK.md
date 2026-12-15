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


## The M58 + M59 run: the annotation panel, fullscreen, the desk

Build the `m58-m59-surfaces` branch with `pnpm sync` and run from Xcode. Record the answers in
NOTES.md "M58 + M59".

1. **The panel opens inside the page** (M58). Open 20 highlights at different heights (the top,
   the middle, the last line of a page), in single and spread, portrait and landscape. Every
   panel opens wholly inside, its header can be dragged, and it shows the quote's first two
   lines and the composer. Rotate with one open: it stays inside. If one still opens across an
   edge, screenshot it with the Web Inspector attached and run
   `document.querySelector('[role=dialog]').getBoundingClientRect()`.
2. **The keyboard** (M58). In an open panel, tap the question field: the panel fits above the
   keyboard, the quote's first lines still show at the top, and the meta row, the note and the
   conversation scroll as one piece between them. Repeat with a long conversation and with the
   note field. Tap the quote: it expands (nine lines at most, scrolling); tap again: two lines.
3. **Fullscreen is focus mode** (M58). The strip's fullscreen button reads "Hide notes". Tap it:
   the marks and the margin rail's dots go, and **the page does not reflow** (the same words
   stay on the same lines). Tap again: they come back. With a hardware keyboard, `f` does the
   same, in the page and outside it.
4. **The fullscreen crash, diagnosed** (M58, open). On `main` (or an older build), with the
   Xcode console attached, enter fullscreen until it crashes. Record whether the console says
   "WebContent process terminated" (the system killed it for memory) or shows a native
   exception. If it is memory, the immersive chrome the operator plans will relayout the same
   way, so it gets fixed anyway (TASKS M58).
5. **No duplicate book** (M59). Screen-record at 60fps: open and close a book from the Desk 15
   times and from the shelf 15 times, by tap, Escape and the swipe. Step through the recording
   around each start and end: no frame shows the book both flying and lying in its place, and
   none shows it in neither place. Note also whether the desk keeps drawing after a put-down
   (headless Chromium stops drawing it ~1.6s in, on `main` too).
6. **The opening, timed** (M59). With Web Inspector's Timelines recording, open one book from the
   Desk. Find the marks `marginalia:opening`, `marginalia:book3d:first-frame` and
   `marginalia:spread-upload`, and list the frames over 16.7ms with what they spent their time
   on (script, layout, rendering). On the Mac the largest left is the first frame (~34ms, React
   mounting the reader). Shader compiles and the spread upload should no longer show.
7. **Swipe down to close** (M59). From the middle of a page, drag down slowly: the page follows
   the finger, shrinking, and the strip fades. Drag back up: it comes back. Lift near the top: it
   springs open. Drag past about a third of the page and lift: the book closes from where the
   page was, onto its place on the Desk, with no jump at release. A short quick flick down
   closes too; stopping still before lifting does not. With Reduce Motion on, nothing moves
   under the finger, and a long swipe closes with a crossfade on release.
8. **Desk and shelf titles** (M59). Switch Desk ↔ Shelf: "The Desk" and "The Shelf" sit in the
   same place.

## The M60 + M61 run: publish, and Settings

Same build as the M58 + M59 run, and the same session if convenient. Record the answers in
NOTES.md "M60 + M61". Needs a vault folder picked in Settings → Desk, and a book with highlights
in at least two colours and a digest.

1. **Publish shows its progress and its result** (M60). From the reader's strip, tap Publish. The
   sheet opens with Annotations ticked. Tick Quotes, untick one colour, tick Digest, and tap
   Publish. The toast and the tray (`t`, or the tray icon) show "Writing notes · n of N", then a
   summary. In the Files app, the vault folder has `Readings/<book>/Quotes.md`, `Digest.md` and
   `Chapters/`. Open the sheet again: your choice is still there. Publish again: "Already up to
   date". Then edit `Digest.md` in another app and publish: the summary says one note was left
   alone, and your edit is still there.
2. **A failure says why** (M60). Turn off Wi-Fi, leave Annotations ticked on a book with an
   answered, unpublished conversation, and publish. The tray row says why it failed (a network
   sentence, not "Failed" alone) and keeps saying it until you tap ×.
3. **Settings fits, and applies as you go** (M61). In landscape, open Settings over a book. The
   sheet is wide, and Reading and Highlights show everything without scrolling. On Reading, tap
   Generous: the book behind re-lays out at once, with no Save anywhere. On LLM, scroll to the
   bottom: the dividers stay where they were.
4. **Rename a highlight colour by holding it** (M61). On Highlights, press and hold a tile for
   half a second: it becomes a name field, with no copy/paste callout. Type a name and press
   Return; the reader's colour pill shows the new name. Starting a scroll on a tile must not open
   the rename. There is no colour picker anywhere.
5. **A wrong key is caught before it's used** (M61). Edit the query profile, change one character
   of the key, and tap "Check & save". It says why it failed and keeps the old key, and "Save
   anyway" appears. Put the key back and "Check & save": it says Connected and closes.
6. **The tray on the Desk** (NOTES "M60 + M61"). Open the tray on the Desk with five or more
   rows. Is there a beige slab under it, the width of the tray? Headless Chromium draws one.

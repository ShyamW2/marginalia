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

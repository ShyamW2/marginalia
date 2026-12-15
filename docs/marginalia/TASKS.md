# Marginalia — Task List

Work strictly in order. Check items off (`[x]`) as you complete them and commit after
each task (small, focused commits). Each milestone ends with a **Verify** step — do it
for real (run the app, click the thing) before moving on; if verification fails, fix
before proceeding. Rules of engagement: docs/marginalia/SONNET_PROMPT.md.

### M25 — Web search (parked 2026-08-24)

**Parked by the operator on 2026-08-24**, behind M29's live Verify — same treatment as
M27 below: nothing here is undecided, nothing here blocks anything else, kept in one
place so it can be picked up cold when it's next. Settled decision 10 is unaffected: it
is still permitted, still per-provider, still off by default and never silently on,
whenever it's picked back up.

Scoped out of M17 deliberately (decisions.md 2026-07-28 later): it needs its own seam,
not a flag, and it is a **second cloud dependency** — which amends CLAUDE.md's
"local-first: no cloud dependencies except the LLM endpoint itself". Permitted,
per-provider, **off by default, never silently on**.

- [ ] **The seam.** One narrow `WebSearch` interface (`search(query) → results`,
      `fetch(url) → text`), with implementations chosen by provider capability: the
      Anthropic API's server-side web tool; the Agent SDK's built-in WebSearch (which
      means relaxing `tools: []` on that path — a deliberate, documented exception, still
      read-only, still no file access); and a direct implementation (Brave/Tavily API key,
      or a local SearXNG instance) for endpoints with nothing of their own, so local
      models are not permanently excluded.
      _Acceptance: the same question with web enabled works on all three provider paths;
      disabling it removes the capability entirely, not just the UI._
- [ ] **Wire the M17 toggle.** The inert web control in the thread composer becomes live,
      per-thread, off by default and never remembered as on across books.
      _Acceptance: enabling it visibly changes the answer and the ledger's token count;
      results are cited in the answer with their source URLs._
- [ ] **Cost and trust.** Web results are context: they go through the ledger like
      everything else, and cited sources are shown so an answer's grounding is inspectable.
      _Acceptance: a web-enabled answer records its extra tokens; every claim drawn from
      the web is attributable to a listed source._
- [ ] **Verify:** ask a question needing outside knowledge on each provider path, with
      web off and on; confirm off costs nothing extra and on is fully attributed.

### M26 — Other (Incorporating other LLMs)
- [x] **Codex CLI as a fourth provider.** `server/src/llm/codexCli.ts` behind the existing
      seam — no new call sites — spawning `codex exec --json` with `--output-schema` for
      `extract()`. **Caged, and the cage is part of the provider:** `--sandbox read-only`,
      `--ephemeral`, `--skip-git-repo-check`, `-C <dedicated non-hidden scratch dir under
      home>`, and a scrubbed environment. `-a/--ask-for-approval` ("approvals never") was
      dropped — that flag doesn't exist on `codex exec`, confirmed live; see the
      2026-08-25 decisions entry for that and the scratch-dir corrections (`os.tmpdir()`
      and any dot-directory under `$HOME` both fail live on this machine's snap-packaged
      `codex` — two different errors, two different causes, both worked around).
      Landed 2026-08-25 — event shape read live and written to NOTES.md ("M26") before
      implementation, per the warnings below.
      _Acceptance, verified live against the real dev server and real data (decisions.md
      2026-08-25): a thread answered end to end on Codex from a real highlight, SSE and
      all; `extract()` returned schema-valid JSON via `--output-schema`; a mid-stream
      `AbortSignal` killed the child cleanly (`LLMError`, not a crash, no orphaned
      process); `--sandbox read-only` was proven by asking it to write a file inside its
      own `-C` root and confirming it couldn't; usage landed in the ledger with honest
      provenance (`reported` tokens, `costBasis: "notional"` — this CLI never reports a
      dollar figure, same treatment as `claude-agent`)._

- [x] **Two connection failures, and the setup guide they earned** (2026-08-26, from the
      operator's M26 sign-off report on two machines — decisions.md 2026-08-26, NOTES.md
      "the sign-in was never lost"). Neither was a credential problem.
      1. `codex login status` prints its answer on **stderr** under piped stdio;
         `checkAuthStatus` read stdout only and its `text.length > 0` guard turned the
         resulting silence into `loggedIn: false`. Settings therefore said "Not signed
         in" on every load of a machine that had never been logged out, and the operator
         re-ran device auth each time. Both streams are now read, silence is no longer a
         negative, and `interpretCodexStatus` is pure with the live shapes as fixtures.
         **A credential store was considered and rejected** — the CLI's own persistence
         was working the whole time; copying credentials here would have added a second
         secret store *and* made sign-ins more frequent.
      2. `spawn` searches the server's `PATH`, which on macOS is not the shell's — hence
         ``spawn codex ENOENT`` from a Mac where `codex` runs fine by hand. New
         `llm/cliPath.ts` resolves via override env var → `PATH` + installer-directory
         table → the login shell, cached per process, used by every CLI spawn in the app.
         A Desktop-rung prerequisite (SHIPPING.md) found early: a GUI launch *is* the
         bare-PATH case.
      3. Each Accounts row gained a "How to connect, and what to check if it won't"
         disclosure over a new read-only `GET /api/provider-auth/:provider/diagnostics`,
         because a subscription provider has three invisible preconditions and cannot be
         fixed by correcting a field. Static half mirrored in README.md's "Subscription
         providers" — the two must stay in step.
      _Acceptance, verified live against the running dev server: `/status` returned
      `loggedIn: false` before and `loggedIn: true` after, with no re-authentication in
      between; the ENOENT case was reproduced verbatim under a forced bare `PATH` and
      recovered by the resolver on the installer table alone (login-shell fallback not
      needed); `/diagnostics` returns the real resolved path and `--version` for both
      CLIs on this machine._

### M27 — The paper fold, finished (unparked 2026-08-25, in progress)

**Parked by the operator on 2026-08-03**, immediately after signing off the shipped curl —
"happy to park the remaining M20 refinements for a later stage". Nothing here is undecided
and nothing here blocks anything else; it is the fold's remaining ambition, kept in one place
so it can be picked up cold.

**Unparked 2026-08-25.** The two items that needed neither WebGL nor the operator's machine
are done — the back of the sheet, and the p90 guard. The two measurements are blocked on
real hardware (NOTES.md Blockers). "Over the spine" is what remains.

Renumbered to M27 on 2026-08-12 as part of the operator's fixes → 3D → search reordering
(mapping table in decisions.md's 2026-08-12 entry); still parked and still last — the
renumbering doesn't change that.

#### The operator's own ask, and the cheapest thing here

- [x] **The back of the sheet shows the leaf's real other side, not a mirror of its front.**
      Right leaf curling → the page *after*; left leaf curling → the page *before*. **Read the
      2026-08-03 "sign-off" decisions entry** — the ask is physically exact and adopted as
      stated. The bitmap is already on screen: the drag advances the rendition at grab time,
      so the back of the sheet is the **post-advance card** — its left half for `next`, its
      right half for `prev`, the whole card in single-page mode. No hidden rendition and no
      second epub.js instance.
      **This does not touch `pageFold.ts`'s geometry at all** — the tail keeps `alpha = -1`,
      because a real book's back page *is* mirror-reversed when you fold the sheet toward you.
      Only the sampled bitmap changes. It is also **independent of everything below**, so it
      can be pulled forward on its own if the fold's shape is never revisited.
      ⚠️ **Instrument before deciding the timing.** The second capture costs ~22ms (§5) and
      must land before the first back-facing pixel is drawn, without blocking the grab.
      Measure which frame first exposes back-facing pixels and whether 22ms beats it; if it
      does not, the fold paints today's mirror until the real back arrives, as a designed
      transitional state. Do not guess this.
      ⚠️ **Re-judge the back-of-sheet constants in the harness**, not the app: `SHOW_THROUGH`
      (0.20), `backOfSheet`'s lift and `sheenScale` were all tuned against a mirror. The
      physically honest result is the back's own text *plus* the front's mirrored ghost, which
      is more on that surface than it has ever carried and could read as noise.
      _Acceptance: mid-drag in spread mode the lifted right leaf carries page N+1's text
      (mirror-reversed), not page N's; the same for `prev` and N-1; single-page likewise; all
      three reading themes judged in the harness before the app._
      **Done 2026-08-25** (b456f16). Both ⚠️s answered by measuring: the tail — the only
      back-facing region that can carry readable text — does not exist until `0.582 x arc` of
      travel (~67ms into a click turn, ~98 CSS px into a drag), so the ~22ms capture is raced
      rather than blocking the grab. Re-judging in the harness found that `SHOW_THROUGH`'s
      wash belongs to *faking* a back, not to backs; a real one gets `BACK_LIFT` (0.34)
      instead, because dropping the fill entirely cost the dark themes their depth cue.
      Verified in the app on East of Eden in spread mode. Readings in NOTES.md.
      ⚠️ **Two things for the Verify below**, both surfaced rather than decided: whether the
      real back reads better than the mirror, and **single-page mode's doubling** — one turn
      advances one page, so there the leaf's back and the page revealed under it are the same
      page. That falls straight out of the ruling as stated; the harness (`?back=real|mirror`)
      shows it rather than papering over it.

#### The two measurements still owed

- [ ] ⛔ **BLOCKED (needs the operator's Mac) — the canvas-2D-on-a-real-compositor number.** Still not taken — the step 4 gate closed
      this column for WebGL and could not close it for canvas 2D, because headless Chromium
      composites in software. Open the reader with Curl, **drag** six pages (not arrow keys —
      the guard under-reports a keyboard turn by 7x), paste the `[marginalia] fold draw cost:`
      lines into NOTES.md. Single-page and spread.
- [ ] ⛔ **BLOCKED (needs a real reader on real hardware) — still catch the original stuck-curl trigger** (carried from step 3). The structural
      fixes bound every failure of that shape and the operator now reports it "doesn't really
      get stuck", so this is a loose end rather than a defect. Not reproduced in ~4 held drags
      and ~30 keyboard turns on 2026-08-03.
      _Acceptance: one captured trace of a stuck gesture, in NOTES.md._

#### The low-fps guard, which is a live bug independent of the rest

- [x] **Move the guard from the median to the p90 of drawn frames**, keeping the ≥12-sample
      floor and the 33ms threshold. **Two independent reasons**: measured, the median of a
      keyboard turn is 0.9ms while its worst frame is 27.8ms and a held drag of the same fold
      is 7.4ms — and the operator reports residual stutter on a Mac the guard reads as 1.1ms.
      The guard cannot currently notice what the operator can see. This is a small change in
      `PageCurl.tsx`'s cleanup plus a test, and it needs none of the WebGL work below.
      _Acceptance: the dev trace on a held drag and on a keyboard turn of the same fold report
      within ~2x of each other, where today they differ by 7x._
      **Done 2026-08-25** (08c6e2d). Note this had been ruled on 2026-08-03 and never
      implemented — PAGE_CURL.md §7 described it in the present tense while the shipped guard
      still took the median. The statistic now lives in `drawCost.ts` with tests written
      against the step 4 traces, and the dev line reads `p90` (so traces from before this date
      are not comparable). ⛔ The *live* half of the acceptance — the real pair on real
      hardware — is blocked with the two measurements above; the unit tests pass.

#### Over the spine — designed in full 2026-08-03, never started

**Read the 2026-08-03 (step 4) decisions entry first**, then PAGE_CURL.md §2d (the proof that
a spine hinge is a cone and a cone is not expressible in the shipped model), §4 (the resolved
fork and the six things insisted on up front) and §7 (the GPU numbers, and why the low-fps
guard is wrong a second time). The design question is settled: **WebGL is approved.** Nothing
below re-decides it.

Scope, in the order it should be built. (The roll's operator sign-off, which used to gate
this, was given on 2026-08-03; the canvas-2D measurement it was paired with is listed above.)

- [x] **The geometry grows an apex.** `pageFold.ts`'s pure half gains a cone — apex distance
      along the spine — with the renderer still swapped underneath it. Every existing property
      survives as the far-field (apex-at-infinity) degenerate case, exactly as the bisector
      survived into the roll. ⚠️ **One test changes meaning and must be rewritten, not
      deleted:** "keeps an edge peel's crease parallel to the spine" is false under a hinge,
      where the crease converges on the apex; it becomes a statement about the far-field limit.
      _Acceptance: `pageFold.test.ts` green with the apex pinned at infinity, plus new cases at
      finite apex — the grabbed anchor still lands exactly under the pointer, the leaf is still
      fully covered by progress 1, and the spine edge does not move at any drag depth._
      **Done 2026-08-25.** `ConeFold`/`computeConeFold`/`deformPointOnCone`/`coneLiftAt` in
      `pageFold.ts`, tested in `pageCone.test.ts`; all three finite-apex criteria hold at every
      depth and anchor, and the far-field convergence to `computeFold` is driven to the
      floating-point noise floor. Nothing calls it yet — `computeFold` and `drawPageFold` are
      untouched, per "with the renderer still swapped underneath it".
      The named test was **rewritten, not deleted**: the flat model's "crease parallel to the
      spine" is still true of `computeFold` and stays in `pageFold.test.ts` with a pointer to
      its cone counterpart, which states it as a far-field limit. It retires when
      `drawPageFold` does.
      ⚠️ **One contradiction in this task had to be resolved to build it**, and the resolution
      is a finding rather than a preference: the apex **cannot** be a free input ("apex distance
      along the spine") while the anchor "lands exactly under the pointer", because rulings are
      inextensible and the anchor therefore keeps its distance from the apex. The apex is
      solved from the drag instead — the point on the spine equidistant from anchor and
      pointer. Consequence for whoever builds the renderer: **the apex moves during a drag**.
      Whether it wants clamping or easing is left open deliberately; see NOTES.md "M27 — the
      apex cannot be both given and consistent".
- [x] **The sheet hinges at the spine, and the spine is the edge opposite the grab.** The
      gutter in spread mode, the card's other edge in single-page — so both modes keep one
      model, which §2d previously assumed they could not. The gutter-side corners cannot curl
      away.
      _Acceptance: at every drag depth and from every anchor, the two corners on the spine edge
      are within a pixel of where they started, in single-page **and** spread._
      **Done 2026-08-26.** Acceptance holds to 4.5e-13 px (a pixel was asked for) with zero
      lift, over 4764 drags spanning six anchors, both leaf sizes and both synthetic paths.
      Still pure geometry — `computeFold` and `drawPageFold` untouched, nothing calls it yet.
      ⚠️ **The binding turned out to be a limit on the *drag*, not only on the sheet**, and
      that resolves the question the 2026-08-25 apex note left open. A cone's apex cannot sit
      partway along the binding (the two halves of the spine edge would lie on opposite rays
      from it), and that constraint is exactly "the anchor's distance to each gutter corner can
      only shrink" — the lens between two circles through the anchor. `constrainToSpineHinge`
      follows a drag outside it as far as the paper goes, along the drag's own direction. So
      **"the anchor lands exactly under the pointer" is now "under the pointer the hinge can
      honour"** — the identity for every ordinary peel. Ruling in decisions.md 2026-08-26;
      the measurements, including the two clamp rules that snapped the sheet ~750px mid-sweep,
      in NOTES.md.
      ⚠️ **Two things the renderer below inherits.** (a) There is no far-field hand-off to
      `computeFold` any more — it returned the spine to the model that moves it — so the apex
      is *held* a million diagonals away instead. That number has walls on both sides and
      **none of it survives float32**: deform in float64 and upload positions, not the apex.
      (b) `syntheticFoldPointer`'s 2.2x diagonal overshoot is an artefact of the flat crease
      and a bound sheet cannot follow it — a corner grab stalls with two thirds of the leaf
      uncovered. `syntheticHingePointer` (anchor → its mirror across the spine) is the path
      with a coverage proof. **Left open deliberately:** that path is square across, i.e. the
      far field, so a click turn animated along it never shows the fan the cone exists for. A
      thumb pulls up *and* across. Which path a click turn takes is a look question for the
      renderer, not a geometry one.
- [x] **The WebGL renderer, with the ladder terminating at the slide.** *(In progress
      2026-08-26: the mesh and the seam consumer are built and tested — `foldMesh.ts`,
      `PageFold3D.tsx` — and nothing is wired to them yet. What remains is
      `PageCurl`/`usePageTurnAnimation`/`ReaderView`: the ladder, the live-DOM far leaf, the
      reduced-motion path and the context-loss exit. Three rulings landed on the way, in
      decisions.md 2026-08-26: the fold is a **consumer of M23's one 3D seam**, not a second
      canvas — which is where the lost-context degrade comes from free; it **borrows the
      Desk's camera**, whose `y = 0` plane maps to the viewport 1:1, rather than bringing a
      fourth; and the mesh is a **fan of wedges between rulings, deformed on the CPU in
      float64** — a grid cannot resolve a roll that is a ten-millionth of the leaf's angular
      span, and float32 cannot hold a leaf coordinate measured from a held apex.
      ⚠️ **One acceptance criterion below has expired** — see the note under it.
      **`harness/pageCone.html`** puts the hinged mesh beside the shipped painter under one
      drag, so the shape can be judged before the wiring; three defects fell out of the first
      four frames of actually rendering it (NOTES.md 2026-08-26). One of them is a *finding*:
      **§2c's "text squeezing into the curl", listed as out of scope, comes free with a
      mesh** — re-read §2c after the wiring rather than leaving it open.
      **The harness now runs a real gesture** — press, drag, release, land — because operator
      feedback the same day was three asks that a hover-tracked pose could not show at all.
      What that settled is in decisions.md 2026-08-26 "A turn is a gesture"; the geometry it
      added (`EdgePinch`/`anchorForPinch`, `hingeRelease`, `settleArc`) is in `pageFold.ts`
      with tests, and `PageFold3D` takes the arc per frame. **Still harness-only** — the
      three items below are what the reader owes, and they are listed rather than folded into
      the wiring because one of them is a live bug that does not need the mesh.)*
      Stage-wide canvas;
      `nearLeafRect` keeps only its "which half of the snapshot is turning" job
      (`leafSourceRect` already separates the concerns, so this part is small); the far leaf is
      live DOM under a transparent canvas and takes the sheet's shadow, drawn by the renderer
      and never composited into the bitmap. **`pageSnapshot.ts` is not touched** (§5).
      ⚠️ **A lost context is a designed state**: `webglcontextlost` degrades to the slide
      through the gesture's *existing* one exit (§9) — the `finally`, the deadline on every
      await, the pointer-capture watchdog, the turn lock's maximum lifetime. It does not get
      its own escape hatch.
      ⚠️ **Price `texImage2D` from the card canvas before designing around it.** It measured
      ~56ms here — larger than the entire snapshot capture — but measured the same on
      SwiftShader, which says it was a CPU pixel path rather than a GPU upload. If it is real
      on the Mac, the upload moves to grab time behind the still-covering snapshot, or the
      texture drops to half resolution.
      _Acceptance: `pageTransition: "slide"` still holds as a ceiling —
      ~~`document.querySelectorAll("canvas").length === 0` sampled every frame through a whole
      turn~~ **the fold registers no Scene3D layer and mounts no grab surface** (restated
      2026-08-26: the original is unsatisfiable since M23, because `Scene3DProvider` latches
      a canvas for the app's life once any surface has shown one — the criterion predates the
      shared canvas, and its intent was that the ladder cannot climb *up* to the curl);
      reduced motion still renders no fold and zero grab surfaces; killing the
      context mid-drag (`WEBGL_lose_context`) springs the page closed and the next keyboard
      turn works._
      **Done 2026-08-26.** `PageFold3D` replaces `PageCurl` in `ReaderView.tsx`/
      `usePageTurnAnimation.ts` as the `"curl"` rung; `resolveRenderer` falls to `"slide"`
      when `useScene3DAvailable()` is false, which is `webglcontextlost` *and* no-WebGL in
      one check, free from M23's own seam. Stage-wide: the fold now mounts on the shared
      Scene3D canvas via `getOrigin`, not a leaf-sized DOM canvas, so it is no longer
      structurally prevented from crossing the gutter. `pageSnapshot.ts` untouched, as
      required. Verified live (Playwright, real drags against East of Eden, spread and
      single-page, both a committed turn and a spring-back): no console/WebGL errors, spring-
      back lands on byte-identical text to the drag's start. **Not yet done**: the
      `texImage2D` pricing ⚠️ above is a real-hardware measurement this session cannot take;
      see decisions.md 2026-08-26 for what *was* found instead (two operator-reported
      problems in the arc's own tuning, unrelated to this wiring but shipped alongside it).
- [x] **The far leaf stops pre-flipping — and this one is a bug in the shipped 2D curl.**
      In spread mode the drag advances the rendition at grab time, so page N+2 lies flat on
      the far half from the first frame while the sheet turning over it carries N+2 on its
      back. Keep the advance (the turn needs both halves of it) and cover the **far** half
      with the departing card's own bitmap for the duration, dropping it when the sheet
      lands. ⚠️ It takes **three** states, not two: a fold at rest draws nothing, so the
      frame a spring-back finishes, the revealed page shows where the departing one should
      be. Ruling and the phase table in decisions.md 2026-08-26.
      _Acceptance: mid-drag in spread mode the far leaf still reads N-1 and only becomes N+2
      once the sheet is down; a spring-back ends on exactly the spread it started from.
      Independent of the mesh — it can ship against `PageCurl` first._
      **Done 2026-08-26** — `FarLeafCover.tsx`, a new component shared by whichever renderer
      is mounted (independent of the mesh, as scoped): crops the departing card's own bitmap
      to the far leaf's rect (`readerGeometry.ts`'s `farLeafRect`, already used for the
      sheet's own back face — reused rather than re-derived) and renders it over the live
      far leaf for exactly as long as `PageCurlState` is non-null. Single-page mode is
      detected by comparing `farX` to the turning leaf's own `leafX` rather than re-deriving
      `spreadMode`, since `farLeafRect` already collapses to the same rect `nearLeafRect`
      does there. Verified live: mid-drag the far leaf holds its pre-advance text; a
      committed turn and a spring-back both land clean.
- [x] **The grab site takes the pinch, and the release takes the swing.** `anchorForPinch`
      replaces `anchorForGrab` (no band, no snap, no `constrainFoldPointer`), and the
      commit/spring-back path is `hingeRelease` + `settleArc` rather than the flat model's
      pointer lerp toward `syntheticFoldPointer`. ⚠️ **Do not carry `0.35` across**: the
      reader measures progress on drag distance over `0.9 * leafWidth`; `HingeRelease.progress`
      is angular over a turn spanning **two** leaf widths, so the same travel is `0.157`.
      _Acceptance: a mid-edge grab is held at the grab height and fans as the pointer rises;
      a released sheet lands flat on the facing leaf with the fold's unmount invisible; the
      commit threshold matches the shipped one in *travel*, not in number._
      **Done 2026-08-26** in `usePageTurnAnimation.ts` — both the drag (`handleGrabPointerDown`)
      and the click/keyboard turn (`turnPageCurl`, via the new `defaultPinchForDirection`)
      go through the hinge. ⚠️ **`0.157` did not ship** — it was the right conversion *method*
      but only an estimate of where a commit feels right; tuned live against the harness's
      new control panel, the operator's number is `HINGE_COMMIT_AT = 0.271`. See decisions.md
      2026-08-26 for the full tuning session, including the roll's target becoming a curve
      over the turn's progress rather than a constant (`HINGE_ARC_CURVE`) — a second, unscoped
      fix the same session found necessary.
- [x] **The new renderer reports the same honest cost unit** as the p90 guard above, or the
      low-fps rung becomes decorative for WebGL exactly as it currently is for canvas 2D.
      _Acceptance: a WebGL turn traces a p90 draw cost over ≥12 drawn frames, same format._
      *(Built into `PageFold3D` 2026-08-26 — `drawCostP90` over the frames that actually
      built a mesh, same statistic and same unit as the 2D painter's. Unticked because
      nothing calls it yet: the acceptance is a traced turn, and that needs the wiring.)*
      **Done 2026-08-26** — `PageFold3D`'s `onDrawCost` is wired straight to the same
      `handleDrawCost` the 2D painter already reported through, so the low-fps rung means the
      same thing for both renderers with no second threshold to keep in sync.
- [x] **The turning page renders in front of the room, not behind it** — two operator asks
      from the wired hinge (2026-08-26), and **two different causes**. Read the decisions.md
      entry "A turning page is in front of the screen" before touching either.
      (a) The seam's layering contract (settled decision 14c) puts the one canvas at
      `z-index: 0`, which is right for scenery behind a room and wrong for a sheet that has
      left the leaf: the fold lost to `FarLeafCover` (`5`), the grab surface and vignette
      (`6`) and `NavCluster` (`950`), so the tail vanished the instant it crossed the gutter.
      (b) Immersive mode was worse and unrelated: `requestFullscreen()` on the reader's
      wrapper promotes it to the browser's **top layer**, where nothing outside it renders
      at any z-index — the fold was not drawn at all for the whole turn.
      _Acceptance: mid-drag the sheet covers the far leaf, the strip and the nav pebble in
      windowed **and** immersive mode, both directions; the elevation is released when the
      turn lands; the Desk keeps `z-index: 0` and its own foreground DOM above it._
      **Done 2026-08-26.** `useScene3DElevated` (ref-counted, `PageFold3D` its one consumer,
      `960` — above `NavCluster`, below Settings) and `useFullscreenChrome` now fullscreens
      `document.documentElement`. Verified live in both modes and both directions, with the
      Desk re-checked for the contract it still depends on.
- [ ] **Retire `drawPageFold` once the WebGL path is signed off on the operator's machine**,
      and not before. Until then it is the renderer; after the swap it is the safety net for
      exactly one milestone. The geometry module stays either way.
      _Acceptance: the fold ladder is WebGL → slide, and no second fold painter is left behind._
      Still correctly unticked: `PageCurl.tsx`/`drawPageFold` are unused by the ladder as of
      2026-08-26's wiring but deliberately still in the tree — this is that "one milestone"
      of safety net, and retiring them is gated on the Verify entry below, not on this one.

Deliberately out of scope, per the entry: ask (c) (text squeezing into the curl — a
*projection* problem, not a shape one, and a separate task); the 60-line "perspective on the
tail and roll only" middle option (it buys nothing toward the spine and would be spent inside
a painter being retired); RTL reading direction.

#### Verify

- [ ] **Operator sign-off on the finished fold**, on the Mac, in all three reading themes and
      both page modes — and specifically on the two things the 2026-08-03 sign-off left open:
      is the stutter gone, and does the real back of the sheet read better than the mirror did
      (it is not obviously true — more information on that surface could read as noise).
      ⚠️ **What automation already checked, so the operator's pass can spend its time on feel
      rather than correctness** (2026-08-26, Playwright against East of Eden): the spine
      invariant, a spring-back's CFI round-trip, the far-leaf cover, single-page mode, and a
      clean console/WebGL log on every path above. Still owed, and only gettable by hand: the
      stutter question, the back-of-sheet material judgment, and whether
      `2.2× / 1.44× / 0.4×` (decisions.md 2026-08-26) still feels right off a scripted mouse.
      ⚠️ **Two of the operator's own asks were answered after that list was written** — the
      page now renders in front of the far leaf and over the chrome, and immersive mode shows
      the fold at all for the first time. Both are checked by automation (see the entry
      above); what the sign-off still owes on them is whether `960` is the right *company* to
      keep — i.e. whether anything the reader shows during a turn should have stayed on top.


### M34 — The context ladder, rebuilt: the mask, the blocks, and the selection

Scoped 2026-08-31 (decisions.md, "The LLM layer, measured"). Appended after M33 rather than
inserted. **Read the decisions entry first** — this milestone's three sections each exist
because of a specific measurement, and building them in a different order loses the point.

Three numbers to hold while working: a fully analysed Kafka on the Shore renders **61K
tokens** on the Digest rung, of which **34K is thematic prose and 11K is chapter summaries**;
Full renders 278K; and because the single cache breakpoint sits *after* the highlight-local
text, the Digest rung's 61K is **re-billed in full every time the reader changes chapter**
while Full's 278K is not. §A and §B between them take that 61K to ~31K with ~16K of it
cached, before §C's selection logic exists at all.

#### 0. Measurements first

⚠️ **Land these before §A.** They are cheap, they answer questions M35 is otherwise guessing
at, and data accrues while the rest of this milestone is built.

- [x] **0a.** Record which anchor path fired. `routes/digest.ts:510` is a bare
      `locateQuoteAnchor(...) ?? chapterStartAnchor(...)` with no record. Add an
      `anchor_source TEXT NOT NULL DEFAULT ''` column to `highlights` (migration 28), set to
      `'quote'` or `'chapter_start'` by that route, `''` for every reader-made highlight.
      Nothing renders it yet — this is instrumentation, not a feature.
      _Done: migration 28, `createHighlight`'s optional `anchorSource`, `AnchorSource` type.
      Server-side only — deliberately **not** added to the shared `HighlightSchema`, since
      nothing renders it and the API type is the thing §B/M35 would change on purpose._
      ⚠️ **§B5's lookahead column is therefore migration 29, not 28** — 28 is applied.
- [x] **0b.** Log the shape of every thematic `extract()` result: chapter length in chars,
      themes returned, questions returned, and whether each question's quote located. One
      line per chapter to the server log is enough; no storage, no UI.
      _Done: `[thematic:shape]` in `digest/thematicBuild.ts`. It also reports **`parts=`**
      (chunks the chapter split into) and each count against its schema ceiling — the first
      because 0c's whole question is "did this go through the merge", the second because
      decisions.md left "does the model ever come in under its ceiling" to measurement._
- [x] **0c.** ⚠️ Report both back to the operator before starting M35 §B and §C. The suspected
      cause of a failed quote is **provider-dependent**: on a hosted model a chapter never
      splits (map budget ≈ 875K chars) and quotes come from text the model just read; on a
      local 8K model nearly every chapter splits and every quote passes through
      `mergeThematicParts`, which receives no chapter text at all. Whether M35 §B is a
      footnote or a headline depends entirely on which of those the operator's digest role is.
      _Done as a re-runnable report rather than a one-shot:
      `pnpm --filter @marginalia/server measure` (`server/src/cli/measure.ts`), read-only.
      **Measured 2026-08-31 — the premise was wrong, see NOTES.md.** The digest role is a
      local Qwen3.5-hermes declared at **32,768 tokens**, not 8K: map budget 28,672 chars,
      and chapters split **2%** (Kafka, 1/55), **7%** (Alice), **24%** (East of Eden, 16/67),
      **60%** (Metamorphosis, whose 5 sections are whole parts). So neither branch of the
      fork holds cleanly — the merge is rare on short-chaptered books and routine on East of
      Eden. Quote fidelity so far: **9/9 located** across the 3 thematic chapters that
      exist, all unsplit. ⚠️ **n=9 — this sizes nothing yet.** Themes came in at 7.0 avg
      (ceiling 8, never reached); questions at 3.0 avg (ceiling 3, always reached), which is
      the first real evidence for decisions.md's "models fill to whatever maximum they are
      given"._

_Acceptance: clicking a posed question records how it anchored; running a thematic pass over
a real chapter range prints one line per chapter with counts and quote-hit results._
_Status: the first is covered by `highlights.test.ts` ("M34 0a: records anchor_source…") and
the route wiring; the second by three tests in `thematicBuild.test.ts` asserting the log line
for the unsplit, split-and-merged, and too-large cases. **A live pass against the real
provider has not been run** — it writes real thematic rows into the operator's library and
costs local inference time, so it is the operator's call, not the session's._

#### A. Context is a list of blocks, not one string

- [x] **A1.** `LLMStreamRequest.bookContext: string` becomes `bookContext: ContextBlock[]`,
      where `ContextBlock = { text: string; cache?: boolean }`. One narrow shape on the
      existing seam (settled decision 1) — `cache` is a hint, not a provider concept.
- [x] **A2.** `AnthropicProvider.stream` maps blocks to system text blocks, putting
      `cache_control` on each block marked `cache`. ⚠️ **Max 4 breakpoints per request**, and
      the instructions block is already one of them today — budget accordingly. Below the
      per-model minimum a marked block silently does not cache and costs nothing extra
      (Opus 5: 512 tokens; Sonnet 5: 1024; Opus 4.6 / Haiku 4.5: 4096), so a short block
      being marked is wasteful but not wrong.
- [x] **A3.** Every other provider (`openaiCompat`, `claudeAgent`, `codexCli`) joins the
      blocks with `\n\n` and ignores `cache`. `openaiCompat.ts:174` already records that
      there is no cache API for arbitrary endpoints; leave that comment, extend it to say
      the ordering still helps a llama.cpp-backed server reuse its KV cache.
- [x] **A4.** `buildDigestContext` returns blocks ordered **stable first, varying last**:
      `[book digest + chapter summaries + thematic prose]` marked `cache: true`, then
      `[full text around the highlight]` unmarked. ⚠️ This ordering is the entire point of
      the section — a block that varies per highlight placed before the marker makes the
      marker worthless.
- [x] **A5.** `buildContext` (Full) returns a single marked block, preserving today's
      behaviour. ⚠️ Except when `selectWindow` fires: a windowed Full context *is*
      highlight-dependent, so on that path the window is the varying tail and only the
      header is stable — which is to say, on a book long enough to window, Full's caching is
      already broken and A5 must not pretend otherwise. Leave it unmarked rather than
      marking something that will never be read back.
- [x] **A6.** The query role's cache TTL is **1 hour**, not the 5-minute default. A cache
      read refreshes the timer for free, so continuous questioning keeps a 5-minute entry
      warm on its own; the case this buys is a reader who reads for twenty minutes and
      *then* asks. Write cost goes 1.25× → 2×, so it needs three requests rather than two to
      pay off. ⚠️ Where two blocks carry different TTLs, the longer-TTL block must appear
      **before** the shorter one.
- [x] **A7.** Surface the cache split in the usage ledger. `reportedUsage()` already carries
      `cacheReadTokens`; also record cache *creation* tokens so a run that never reads back
      is visible as a number rather than inferred.

_Acceptance: on Anthropic, asking a question, moving to a different chapter and asking
another shows `cache_read_input_tokens` covering the digest prefix on the second call — today
it is zero. On an OpenAI-compatible endpoint, answers are byte-identical to before this
section._

#### B. The mask, made structural

⚠️ **The rule: the mask belongs at the point of *reading*, not the point of *generating*.**
Generation stays unmasked — the data is wanted later and costs nothing extra to hold. Audio
casting (`routes/audio.ts:280`) is a deliberate exception and stays unmasked: chapter 40's
character needs a voice before the reader reaches chapter 40, and casting's output is voice
assignments, not prose.

- [x] **B1.** One shared helper — `visibleChapterDigests(db, resourceId, opts)` and its
      thematic sibling — filtering at `spine_index <= bookmarkSpineIndex`, with an explicit
      reveal set and an explicit "no mask" mode. ⚠️ Build it **once** and route all four
      reader-facing consumers through it. Three of them
      (`buildDigestStatus`, `annotations/scan.ts:97`, `build.ts:526`) already do this
      correctly with three separate implementations; this replaces them, it does not add a
      fourth.
- [x] **B2.** `routes/threads.ts`'s `resolveContext` uses it — the Digest rung stops shipping
      every chapter's summary and analysis.
- [x] **B3.** `dictionary/define.ts:233` uses it. ⚠️ Define is currently the app's **widest**
      spoiler surface: full synopsis, full cast, nearest chapter summaries, and every
      occurrence of the term anywhere in the book, for an output under 100 tokens. Mask the
      occurrence windows too, not just the digest.
- [x] **B4.** Full is masked as well. It ships the literal text of unread chapters today and
      is stopped only by a sentence in `READING_COMPANION_INSTRUCTIONS`.
- [x] **B5.** A **lookahead / spoilers toggle**, stored per book on `resource_ai_settings`
      (migration 28, alongside 0a) and **independent of the Off/Digest/Full depth**. Off by
      default. ⚠️ Do not fold it into `ContextLadderDepth` — someone rereading a finished
      book wants no mask at any rung and someone mid-book wants one at every rung; they are
      two questions.
- [x] **B6.** The toggle lives beside `ContextLadderToggle.tsx` in the same register, and
      says what it does in a word ("Lookahead"), not in a sentence.

_Acceptance: with lookahead off, a question asked at 40% of a book produces a context
containing no chapter past the bookmark — assert on the built context, not on the answer.
With it on, behaviour matches today. Define stops citing occurrences from unread chapters.
The digest page and Scan are unchanged._
_Done: `digest/visibility.ts` (`isChapterVisible`, `visibleChapterDigests`,
`visibleThematicDigests`) is the one shared gate, routed through by `buildDigestStatus` and
`buildThematicStatus` (digest.ts), `scan.ts`'s book layer, `build.ts`'s
`maybeRefreshBookDigestSnapshot`, `threads.ts`'s `resolveContext` (chapter digests, thematic
chapters, and — B4 — the sections fed to Full), and `define.ts`'s `buildDefineContext`
(book digest via the safe snapshot, chapter summaries, and occurrence windows). The highlight's
own chapter is force-included in the reveal set everywhere, so a stale/lagging bookmark can
never mask the very chapter the reader is asking about. `resource_ai_settings.lookahead`
landed as **migration 30**, not 28 — §A7's cache-creation-tokens column claimed 29 first.
Tests: `digest/visibility.test.ts`, `routes/threads.test.ts`, three new cases in
`dictionary/define.test.ts`._

#### C. Selective thematic inclusion

- [x] **C0.** ⚠️ **Chain `runThemeDistillation` onto the end of a thematic run — a
      precondition, not an improvement.** Measured 2026-08-31 across six chapters on each of
      **two books and two models** (Qwen3.5 and GPT 5.6 Luna): 48 of 48 theme strings unique,
      **zero exact repeats, mean pairwise Jaccard 0.000** in every case. Raw theme strings do
      not repeat across chapters even on a frontier model — it is inherent to asking for
      per-chapter names in independent calls. So without distillation this section's ranking
      signal is not weak, it is **exactly zero**. This section has no input without it. The precedent is one layer over: `runDigest` ends with
      `reduceBookDigest` inside the same job, and the thematic layer simply never grew its
      equivalent. Best-effort, exactly like `maybeRefreshBookDigestSnapshot`: chapters are
      already committed, so a failed distillation logs and leaves the run `completed` rather
      than failing it. Keep the standalone endpoint and button — this adds a caller, it does
      not replace one. Re-running is safe by design: `replaceBookThemes` is a wholesale
      replace, and parent *identity* and colour survive it through `canonical_themes` +
      `matchConcept`.
      _Done: `thematicBuild.ts`'s `runThematicDigest` calls `runThemeDistillation` right
      before its final `persistRun("completed", ...)`, only when `pending.length > 0` (a
      run that changed nothing skips the extra call). Wrapped in try/catch — a thrown
      error is logged (`console.error`) and swallowed, never thrown past the thematic
      run. Tests: `thematicBuild.test.ts`'s "M34 §C0" block — distillation runs and
      populates `book_themes`, a failed distillation still leaves the run `completed`,
      and a no-op re-run (nothing new committed) never re-invokes it._
- [x] **C0a.** ⚠️ **Rank on a weighted parent vector, not a parent set.** With only 6–8
      parents and 7 themes per chapter, most chapters will share most parents and set overlap
      selects everything — the operator's second failure mode, and the mirror of raw themes
      selecting nothing. `theme_parents` maps each chapter theme to a parent, so **count how
      many of a chapter's themes land under each parent** and compare those vectors. A
      chapter with 4 of 7 themes under "Fate" is more about fate than one with 1 of 7, and
      the weight is a code-computed count, not a model-returned number — the honest form of
      the vector idea decisions.md rejected in its LLM-scored form.
      _Done: `digest/thematicSelection.ts`'s `selectThematicChapters` builds each candidate
      chapter's vector as counts-per-parent (`parentIds.map(id => counts.get(id) ?? 0)`,
      via `theme_parents`/`listBookThemes`) and ranks by the dot product against the
      highlight chapter's own vector — shared *weight*, not boolean overlap._
- [x] **C1.** Chapter **summaries** stay whole (all masked chapters). They are ~190 tokens
      each and carry their own `themes: []` list, which is what lets the model see a motif
      recurring across chapters it never reads an essay about.
      _Done: already true going into §C — `threads.ts`'s `resolveContext` passes every
      `visibleChapterDigests` row through unconditionally as `chapterDigests`; §C only
      narrows the *thematic* block. No change needed._
- [x] **C2.** Thematic **essays** are selected: the highlight's own chapter and the previous
      one unconditionally, plus chapters ranked by theme relevance, **capped at 8–9 total**.
      _Done: `selectThematicChapters` takes the highlight's own chapter plus the nearest
      preceding candidate unconditionally, then fills up to `THEMATIC_ESSAY_CAP = 9` (total,
      including the unconditional pair) with the highest-scoring remaining candidates,
      excluding zero-score chapters rather than padding the cap with irrelevant ones. Wired
      into `threads.ts`'s `resolveContext` (Digest rung), between the existing
      `visibleThematicDigests` mask/brief filter and `buildDigestContext`._
- [x] **C3.** ⚠️ **Rank on distilled parent themes (`listBookThemes` / `theme_parents`), never
      on raw chapter themes.** Raw themes are either too specific to ever match or too
      generic to select everything — this is the whole reason M24.5's distillation is the
      right input. A book with no distillation yet falls back to "current + previous only",
      not to "everything".
      _⚠️ **Measured 2026-08-31, and it is worse than "too specific" — raw themes cannot
      overlap at all.** Kafka's three analysed chapters are all about fate and share zero
      strings: "Fate as internal storm rather than external obstacle" / "Fate as pull rather
      than choice (Shikoku)" / "Fate as an unexplainable intrusion into ordinary life". The
      model is emitting **theses, not labels** (see M35 §C3b, which fixes the prompt). Set
      overlap on these ranks nothing, so this item is not a preference — it is the only
      input that can work._
      _⚠️ **And that input does not exist yet:** `book_themes` and `canonical_themes` are
      **empty** for every book in the library — `runThemeDistillation` has never been run.
      So §C's fallback is today's *only* behaviour. Either run distillation as a precondition
      of §C, or ship §C knowing it is "current + previous" until someone does; do not ship it
      believing it ranks.
      _Done: with C0 now running distillation automatically, this is no longer a manual
      precondition — but the fallback still exists and is tested independently
      (`selectThematicChapters` returns the unconditional pair only when `listBookThemes`
      is empty, or when the highlight chapter itself has no thematic vector to rank from —
      `thematicSelection.test.ts`)._
- [x] **C4.** No recency weighting. The mask already removes everything ahead and C2's
      unconditional pair is a recency floor; a weighting knob adds a way to be wrong with no
      way to notice.
      _Done: no such knob exists — `selectThematicChapters` has no time/distance term, only
      the unconditional pair and the parent-vector score._
- [x] **C5.** Selection is **deterministic** for a given (book, highlight chapter, bookmark,
      brief). Non-determinism here silently destroys A4's cache prefix.
      _Done: sorts are stable and ties break on spine index ascending
      (`.sort((a, b) => b.score - a.score || a.chapter.spineIndex - b.chapter.spineIndex)`);
      no randomness, no wall-clock input. Covered by
      `thematicSelection.test.ts`'s "is deterministic for the same inputs"._

_Acceptance: on a fully analysed long book, the Digest rung's thematic block contains at most
9 chapters and always contains the highlight's own; asking twice from the same chapter
produces byte-identical context; a book with chapter themes but no distillation still answers,
using only current + previous._
_Status: covered by unit tests — `thematicSelection.test.ts` (fallback with no distillation,
fallback when the highlight chapter has no thematic vector, ranking by weighted parent
overlap vs. raw overlap, the 8–9 cap, determinism) and `routes/threads.test.ts` (the mask
still wins over rank — a chapter that would score highest is excluded when it's past the
bookmark and therefore never a candidate). **Not yet driven on a real, fully-distilled book**
(the Verify section below) — that needs the operator's own library and digest role._

#### D. Transparency keeps up

- [x] **D1.** `contextChapters` currently records plot-digest chapters only. Extend the
      answer-transparency record to name the thematic chapters that fed the answer and
      whether the mask was on. ⚠️ decisions.md 2026-07-28 (later) makes this non-optional:
      "an answer grounded in 12% of a book that doesn't say so just looks like the model got
      worse." §C makes the grounding *narrower and variable*, which is exactly when the
      record has to say more, not less.
      _Done: `buildDigestContext` (`llm/context.ts`) now returns `thematicChaptersUsed`
      alongside `chaptersUsed`, sourced from the same `sortedThematic` it already built.
      `resolveContext` (`routes/threads.ts`) reports it for the digest rung and `[]` for
      off/full, plus a new `contextMasked` (`!noMask`, the lookahead state at the moment the
      answer was generated) for all three rungs. Threaded through
      `persistExchange`/`streamThreadReply`'s transparency object, the SSE `done` payload,
      `CreateMessageTransparency`/`createMessage` (`annotations/threads.ts`), and two new
      `messages` columns — `context_thematic_chapters TEXT NOT NULL DEFAULT '[]'` and
      `masked INTEGER` (nullable: NULL means a pre-§D message with no recorded state,
      matching `context_depth`'s own shape) — migration 31. `MessageSchema` and
      `ThreadStreamEventSchema`'s done variant carry the two new fields
      (`shared/src/schemas.ts`); `contextMasked` is non-nullable on the live SSE event
      (always known there) and nullable on the persisted `Message`. Tests:
      `llm/context.test.ts` (thematicChaptersUsed present/absent), `routes/threads.test.ts`
      ("M34 §D transparency" — masked flips with `setLookahead`, thematic chapters reported
      separately from plot-digest ones, both rungs without a thematic layer report `[]`),
      `annotations/threads.test.ts` (createMessage round-trips both fields, and defaults to
      `[]`/`null` when not passed)._
- [x] **D2.** The thread's existing context readout shows it — no new surface.
      _Done: `ThreadPanel.tsx`'s existing `context: digest (chapters …)` line
      (`styles.contextUsage`, the same caption the depth/chapters readout already used) now
      appends `· thematic 1, 0` when `contextThematicChapters` is non-empty and
      `· Lookahead off`/`· Lookahead on` whenever `contextMasked` is recorded (omitted for
      `null`, i.e. a pre-§D message). "Lookahead" matches the toggle's own label
      (`ContextLadderToggle.tsx`) rather than inventing new vocabulary for "mask". No new
      component — `streamThread.ts`'s `onDone` and the optimistic-message stub in
      `ThreadPanel.tsx` were extended to carry the two fields through, same as every other
      transparency field._

_Acceptance: an answer in the reader names its depth, its mask state, and the chapters (plot
and thematic) that grounded it._

#### Verify

- [ ] Drive the real app: open a long, fully digested book, ask a question in one chapter,
      then in a chapter ten sections later. Confirm from the ledger that the second call
      *read* the digest prefix from cache rather than rewriting it, and that the answer names
      what grounded it.
- [x] With lookahead off, ask a question that can only be answered by a chapter past the
      bookmark, and confirm the model says it cannot rather than answering from masked text.
- [ ] Switch the query role to a local OpenAI-compatible endpoint and confirm every rung still
      answers, with no cache-related error and no change in answer shape.

---

### M36 — The glossary's own shelf, and two found defects

Scoped 2026-08-31 (decisions.md). **Independent of M34 and M35** — small, self-contained, and
safe to pull forward if a short milestone is wanted first. §C is a defect found while reading
M32's code, not new scope.

#### A. Definitions leave the annotations list

- [x] **A1.** Export `Glossary.tsx`'s existing predicate as `isGlossaryEntry(h)` —
      `kind === "sage" && h.definition.trim().length > 0`. It already exists; it is just not
      exported.
- [x] **A2.** `Glossary` includes it, `AnnotationsOverview` excludes it. ⚠️
      `AnnotationsOverview.tsx` does **no kind filtering at all** today, which is why
      definitions appear in both places. One predicate, two views, so they cannot drift.
- [x] **A3.** A sage highlight with **no** definition stays in Annotations — it is an ordinary
      mark the reader made, and the existing predicate already requires both conditions.
- [x] **A4.** ⚠️ **Decided 2026-08-31: glossary only.** A definition highlight the reader has
      *also* written a note on stays out of Annotations, with its note shown in the glossary
      entry — a word lives in exactly one place, and decluttering Annotations is the point of
      the section. So `isGlossaryEntry` is the *whole* test; do not add a "…unless it has a
      note" clause, which would put the same word in two lists again.

_Acceptance: a looked-up word appears in the glossary and not in Annotations; a plain sage
highlight appears in Annotations and not the glossary; deleting either removes it from
wherever it was, with no cleanup step._

#### B. Sorting the glossary

- [x] **B1.** Three sort modes: **reading order** (`spineIndex, createdAt` — today's, and the
      default, already the order the server returns), **A–Z** on the headword, and
      **chronological** on `createdAt`.
- [x] **B2.** ⚠️ Reading order and chronological are genuinely different — chronological is
      *when you looked it up*, which on a reread resembles reading order not at all. Label
      them so, and do not collapse them into one control.

_Acceptance: all three orders are reachable, the choice persists for the session, and reading
order remains what opens by default._

#### C. Two found defects

- [x] **C1.** `upsertChapterQuestion` (M32 B) is one row per `(resource, chapter)` and
      **replaces** `question` on write — a second question about a chapter silently destroys
      the first, while its `note` stays attached to a question that no longer exists. Either
      allow many questions per chapter (a row per question) or refuse the second write with a
      visible message. ⚠️ Do not leave it silently destructive.
      _Implemented as refuse-with-message: the PUT route (`server/src/routes/digest.ts`) now
      checks for an existing, genuinely different question before calling
      `upsertChapterQuestion` and returns 409 `{error: "chapter_question_exists", existing}`
      rather than overwriting — same shape as `threads.ts`'s `highlight_already_anchored`.
      An identical resubmission is not a conflict. The client (`ChapterQuestionBox.tsx`)
      surfaces this as a visible inline message and syncs to the real stored question rather
      than silently dropping the write._
- [x] **C2.** M34 §B3 covers Define's unmasked context; this milestone only records that the
      two were found together, so neither is lost if M34 slips.

_Acceptance: asking a second chapter-level question about the same chapter cannot destroy the
first without the reader knowing._

#### Verify

- [x] Look up two words in a real book, confirm both appear in the glossary and neither in
      Annotations; sort three ways; delete one and confirm it leaves both views.
      _(verified 2026-09-01 live against Alice's Adventures in Wonderland: two Defined sage
      highlights ("tired", "sitting") appeared only in the Glossary — Annotations' own count
      dropped from 21 to 19 highlights, excluding exactly those two; a third, undefined sage
      highlight stayed in Annotations only. All three sort buttons reordered the list
      correctly (A–Z: sitting before tired; reading order/chronological both by
      creation here). Deleting a highlight via the existing delete path removed it from
      wherever it had been showing, with no separate cleanup step.)_
- [x] Write two chapter questions against one chapter and confirm the first is not silently gone.
      _(verified 2026-09-01 live: `PUT .../chapter-questions/3` with a second, different
      question returned 409 with the original question in `existing`; `GET
      .../chapter-questions` afterward still showed only the first question, unmolested; an
      identical resubmission of the first question's own text returned 200, not a conflict.)_

---

### M39 — PDF, reflowed: extraction, the generated EPUB, and document kinds

Scoped 2026-09-03 (design session on the operator's PDF proposal). **Binding spec:
`docs/marginalia/PDF.md` §1–§6.** Reasoning and the preserved disagreement:
decisions.md 2026-09-03. First of three — M40 builds the renderer seam, M41 the native
pane. Amends settled decision 3 ("EPUB first"), whose condition is met as of M38.

**Why it exists:** the operator wants to read scientific papers with the inline LLM the
way they read books. The finding that shapes this milestone is that every AI feature in
the app — digest, thematic substrate, scan, search, context ladder, audio, define,
glossary, vault — reads `resource_text(resource_id, spine_index, href, text)` and touches
epub.js **nowhere**. So a PDF that can be turned into ordered text sections inherits the
whole feature set. M39 does exactly that and no more: no new renderer, no new seam.

**Verification:** M39 is **not** a headless milestone — §C4, §D6 and §E3 are UI, and its
acceptance criterion is a real paper read in the real reader. It needs live driving
(CLAUDE.md working practice), on top of §A8's human read of five extraction dumps. The only
section of this arc with no user-visible surface is **M40 §A/§B/§D**, and that is exactly
why M40 §A5's acceptance insists on driving an EPUB live: an invisible refactor that
silently breaks the fold or audio-follow will not show up in a test run.

⚠️ **§A is a blocking gate.** Extraction quality, not rendering, is the risk in this arc.
An extractor that interleaves columns produces text that reads fine in a diff and destroys
every downstream feature silently. Do not start §B until §A's five outputs have been read
by a person.

#### A. The extractor, and the gate

- [x] **A0.** Dependencies: `pdfjs-dist` (Node build) and **`@napi-rs/canvas`** — chosen
      over node-canvas for its prebuilt N-API binaries (no node-gyp, no per-ABI rebuild), the
      property `better-sqlite3` lacks and that has already cost this repo silent server
      deaths across the Mac/Linux split. Install and confirm `page.render()` produces a PNG
      **on both machines** before writing §A5/§A6.
      ⚠️ **Rasterization degrades, never fails the import.** Canvas missing or throwing →
      extraction continues text-only, the caption still enters `resource_text`, the
      `<figure>` is omitted rather than half-written, and it logs once.
      _Done 2026-09-03: confirmed live on Linux (Node 24) — `getTextContent()` items carry
      `transform`/`width`/`height`/`fontName`, `page.render()` via `@napi-rs/canvas`
      produced a real PNG, no node-gyp. ⛔ **Mac (Node 20) confirmation still owed** — this
      session had no access to it; see NOTES.md Blockers "M39 §A0"._
- [x] **A1.** `server/src/library/pdf/` — extract text from a PDF with `pdfjs-dist` (Node
      build), server-side, matching where `epub.ts` already lives. Everything derives from
      `getTextContent()` items' `transform`/`width`/`height`/`fontName`; no heuristic may
      depend on the order items happen to arrive in.
      _Done: `extract.ts` orchestrates headerFooter → columns → lines → equations/figures →
      rasterize into `PdfPageContent[]`, plus outline extraction. Rasterization degrades per
      the ⚠️ above (`rasterize.ts` catches and warns once, never throws)._
- [x] **A2.** Header/footer removal per PDF.md §3.1. ⚠️ The test is band position **and**
      digit-stripped repetition across ≥3 pages. Position alone eats a paper's title and
      its first heading on page 1.
      _Done: `headerFooter.ts`. Verified live at the §A8 gate against a 3-page fixture — a
      repeated header and digit-stripped page-number footer both stripped, a page-1 title
      and heading that appear once did not._
- [x] **A3.** Column detection per PDF.md §3.2 — bimodal left-edge histogram, ≥5% page-width
      gap, ≥25% of items per mode; single column is the default and the fallback.
      ⚠️ An item wider than 70% of page width (title block, abstract, full-width figure) is
      emitted in y-order outside the column sort, or the title lands mid-introduction.
      _Done: `columns.ts` (`detectColumns` + `orderPageItems`, the latter banding the page at
      each full-width item's y so a full-width figure mid-column interrupts rather than
      trailing after both columns). A sparser first draft of the §A8 fixture tripped the
      ≥25%-of-items floor into false-single-column (a title/abstract's short wrapped lines
      diluting the ratio on an unrealistically small page); resolved by fixing the fixture's
      density to match a real paper's proportions, not the code — see NOTES.md "M39 §A —
      the extractor, and what the §A8 gate actually found" for why that was the right call._
- [x] **A4.** Line assembly, de-hyphenation and paragraph breaks per PDF.md §3.3.
      ⚠️ Never de-hyphenate before a capital or a digit — "Fourier-Transform" and "GPT-4"
      are not line breaks.
      _Done: `lines.ts` (`groupLines` + `linesToText`). **One real bug found and fixed at the
      §A8 gate**: the paragraph-break "indent" check used one global modal left edge across
      the whole page, so a two-column page's second column — a different legitimate left
      edge — broke into one paragraph per line. Fixed by segmenting at backward y-jumps
      (exactly the column/band boundaries `columns.ts` already produces) and computing the
      modal edge and line-spacing median per segment. Detail and the fix's reasoning in
      NOTES.md "M39 §A", bug 1._
- [x] **A5.** Equation bands are detected and rasterized, never reconstructed (PDF.md §3.4).
      Nothing enters `resource_text` for one.
      _Done: `equations.ts` (`detectEquationBands`) + `blocks.ts` wiring the band into one
      `equation` raster block, its lines removed from the text stream. Rasterization via
      `rasterize.ts`'s page-cache + crop, degrading to `image: null` on failure per A0's ⚠️._
- [x] **A6.** Figure/table regions are detected by whitespace bounds + a caption matching
      `/^(Fig(ure)?|Table|Algorithm|Chart|Scheme)\.?\s*\d+/i`, rasterized at 2× to PNG.
      ⚠️ The image never enters `resource_text`; the caption always does.
      _Done: `figures.ts` (`detectFigureRegions`) — SPEC-GAP noted in-code: the region's
      horizontal extent is approximated as the full page width rather than the caption's own
      column (cheap; costs an occasionally-oversized crop, never a text error, since the
      image never enters `resource_text`). Found at the §A8 gate: a genuinely textual table
      (its rows real extracted text) can still match the caption regex and trigger a
      spurious nearby image — cosmetic, the table's own text is never removed — noted in
      NOTES.md rather than fixed now, see "M39 §A", accepted findings._
- [x] **A7.** Unit tests over synthetic `getTextContent()` fixtures for A2–A4: a two-column
      page, a page with a full-width title, a hyphenated line break, a false hyphen, and a
      repeated running header.
      _Done: 25 unit tests across `headerFooter.test.ts`, `columns.test.ts`, `lines.test.ts`,
      `equations.test.ts`, `figures.test.ts`, `blocks.test.ts` — all five named cases plus
      column/equation/figure edge cases. Green._
- [ ] **A8. GATE.** Run the extractor over five real PDFs of different shapes — a two-column
      paper with figures and equations, a single-column preprint, a report with tables, a
      PDF-of-a-book with an outline, a scanned document — dump plain text, and read all five.
      _Acceptance: each of the four digital outputs is readable prose in reading order, with
      no interleaved columns, no running headers inline, and no equation glyph-soup. The scan
      yields near-zero characters. **Record the result in NOTES.md**, including what was
      wrong and what was accepted, whether or not it passes._
      ⚠️ **Left unchecked on purpose — this is a provisional pass, not the real gate.** No
      real PDFs were available in this environment; run 2026-09-03 against five
      synthetic-but-structurally-real PDFs built with `pdfkit`, with the operator's explicit
      sign-off on the substitution before starting (asked directly, since building the
      fixtures myself and then judging their own output is exactly the blind spot this gate
      exists to catch). It still caught two real bugs (A3/A4 above), which is why §B was
      allowed to proceed on it rather than waiting — but the acceptance criterion asks for
      **real** PDFs specifically, and that pass is still owed. Full writeup, both fixes, and
      the findings that turned out to be fixture artifacts: NOTES.md "M39 §A — the extractor,
      and what the §A8 gate actually found". Tracked in NOTES.md Blockers "M39 §A8".

#### B. The spine, and the generated EPUB

- [x] **B1.** Section detection per PDF.md §4's fallback ladder: PDF outline → detected
      headings → whole document if under 40 pages → fixed 10-page groups.
      ⚠️ **The spine unit is a section, never a page.** Page-as-section turns a 30-page paper
      into a 30-chapter book whose scan and digest are meaningless.
      ⚠️ Outline destinations are page-anchored; a section beginning one-third down a page
      splits that page's text at the heading, never rounds to the page boundary.
      _Done: `sections.ts` (`buildSections`), the ladder in `detectBoundaries`. **One bug
      found and fixed while generating a real EPUB from the §A8 fixture, not caught by A7's
      unit tests**: a wrapped multi-line title (e.g. a long paper title spanning two lines)
      independently qualified as a heading on *every* wrapped line, producing one section
      per line instead of one section for the whole title. Fixed by coalescing a run of
      consecutive heading-qualifying lines into a single boundary. Detail in NOTES.md "M39
      §B — the generated EPUB, and two bugs testing it for real turned up". Leading content
      before the first outline/heading boundary is never dropped (a synthetic boundary at
      document start is inserted when needed) — covered by `sections.test.ts`._
- [x] **B2.** Generate `LIBRARY_DIR/<id>.reflow.epub` — valid `container.xml`, an OPF whose
      spine is in reading order, embedded figure images, and stable `section-000.xhtml`
      hrefs. Byte-reproducible for a given (pdf, extractor version): no timestamps, no random
      ids, no map-iteration-order in the output. Regenerate rather than fail if it is missing
      at read time.
      _Done: `generateEpub.ts` (`generateReflowEpub`) — `container.xml`, `content.opf`
      (manifest + spine), per-section XHTML, `images/fig-p<page>-<n>.png` for every
      successfully-rasterized figure/equation. Every id/filename is derived from
      `spineIndex`/page index (never `Date.now()`/random/map order), and every zip entry's
      timestamp is pinned (`AdmZip`'s `entry.header.time`) — `generateEpub.test.ts` asserts
      byte-for-byte identical output across two calls with the same sections.
      ⚠️ **"Regenerate rather than fail if missing at read time" is not implemented — that's
      a read-path behavior with nowhere to live until M39 §C wires up import/serving.** This
      task is the generator function only._
- [x] **B3.** ⚠️ Emit a real EPUB 3 **nav document** with one entry per section. A nav-less
      generated EPUB renders correctly and breaks `toc.ts`, `ChapterNav`, the chapter ticks
      and the percent mapping — it will look like four unrelated bugs.
      _Done: `OEBPS/nav.xhtml`, `epub:type="toc"`, one `<li><a>` per section — asserted in
      `generateEpub.test.ts`. **Also emits `toc.ncx`, not asked for explicitly but required**
      for B4 below to work at all — see that task's note._
- [x] **B4.** Section titles into `metadata.chapterTitles`, keyed by `String(spineIndex)`,
      by the same route `extractChapterTitles` already uses.
      _Done, but not from the nav document._ `extractChapterTitles` (`epub.ts:85`) reads
      titles from an NCX's `navMap`, not from EPUB3 `nav.xhtml` — noted at `epub.ts:80` as a
      standing SPEC-GAP ("EPUB3 `nav.xhtml`... isn't parsed"). B3's nav alone would satisfy
      "a real EPUB 3 nav document" but leave `metadata.chapterTitles` empty for every
      generated PDF. `generateEpub.ts` emits both — an EPUB3 nav (B3) and an NCX
      (`toc.ncx`) purely so the existing parser has something to read; both are valid and
      correct, this is the standard EPUB3-with-EPUB2-fallback shape, not a hack for one
      parser. `generateEpub.test.ts` round-trips through `extractEpub` and asserts
      `metadata.chapterTitles` comes back populated._
- [x] **B5.** A test that generates an EPUB from a fixture PDF and parses it back with the
      existing `extractEpub` — the round trip must produce the same section count and the
      same text as the extractor emitted directly.
      _Done: `generateEpub.test.ts`'s first case. "Same text" is asserted whitespace-
      normalized (collapsed to single spaces) rather than byte-identical — `blocksToText`'s
      own paragraph separator is `"\n\n"`, `htmlToText`'s (the parser this round-trips
      through) is a single `"\n"` between block elements, an existing, unrelated formatting
      convention difference between two independently-built text-normalizers. This matters
      less than it sounds: **`resource_text` rows come from `PdfSection.text` directly**
      (M39 §C2, not built yet), never by re-parsing the generated EPUB — the `.reflow.epub`
      is `PDF.md §2`'s "derived artifact... what the reflow pane renders", a separate
      concern from what feeds resource_text. This test's job is content/section-boundary
      fidelity through that rendering path, which whitespace-normalized comparison verifies
      exactly as strictly._

_Acceptance for B: verified live against two of the §A8 gate's fixtures (the two-column
paper and the book-with-outline) — generated a `.reflow.epub` for each, inspected every zip
entry, and round-tripped through `extractEpub`. Found and fixed a second real bug beyond
B1's (NOTES.md "M39 §B"). The generated files are correct EPUBs: valid `container.xml`
and OPF, an EPUB3 nav plus NCX, section text with figures/captions in the right reading
position, and `metadata.chapterTitles` populated on round-trip. Not yet exercised: a PDF
whose reflow spans 40+ pages (fixed 10-page-group titling) or one with an unresolvable
outline entry (`/Fit`-style, y rounds to page boundary) — both are unit-tested but not
driven through a real generated EPUB, since no real book-length PDF was available (same
gap as A8)._

#### C. Import, identity, and re-extraction

- [x] **C1.** `EXTRACTOR_VERSION` as a single integer constant in
      `server/src/library/pdf/version.ts`. PDF resource id is
      `sha256(pdfBytes ‖ ":" ‖ EXTRACTOR_VERSION)` (PDF.md §2).
      ⚠️ **EPUB identity does not change** — `importEpub` keeps `sha256(bytes)`. Do not
      unify the two; EPUB ids are already in live databases.
      _Done: `importPdf.ts`'s `hashPdfBuffer` — `sha256(pdfBytes).update(":" + EXTRACTOR_VERSION)`.
      `importEpub`'s own `hashBuffer` untouched. Unit-tested against the formula directly._
- [x] **C2.** `importPdf` alongside `importEpub`, writing `format: 'pdf'`, the `.pdf` and
      `.reflow.epub` files, and `resource_text` rows — same file-before-transaction ordering
      `importResource.ts` already uses, and the same rollback on failure.
      _Done: `server/src/library/importPdf.ts`. A scan (`isScan`) skips the reflow EPUB and
      every `resource_text` row entirely (§6's "zero rows", not a partial one) — `kind` is
      still set (`'document'`, unused until OCR). No direct test of the file-writing/rollback
      path itself, same as `importEpub` (never had one either — both write into the real
      `LIBRARY_DIR`/singleton db, which no test in this repo touches); covered by
      `hashPdfBuffer`'s own tests plus live driving, per M39's acceptance note._
- [x] **C3.** The resource file route serves `<id>.reflow.epub` for a `format: 'pdf'`
      resource with `text_layer = 1`, and `<id>.pdf` when `text_layer = 0`.
      _Done: `routes/resources.ts`'s `GET /:id/file`, three-way branch (epub / pdf+scan /
      pdf+text-layer). `importPdf.ts`'s `ensureReflowEpubPath` regenerates the derived EPUB
      from the stored `.pdf` + current extractor when missing, per §2's "regenerate rather
      than fail." No route-level test — this repo has none for `resources.ts` at all (only
      `threads.test.ts` exists under `routes/`); live-verify serving a real reflow EPUB._
- [x] **C4.** `DeskPage.tsx`'s picker accepts `.pdf` as well as `.epub` (`accept` attribute
      **and** the drop handler — they are separate paths), and the empty-state copy updates.
      ⚠️ The **server-side guard is a third path**: `routes/resources.ts`'s
      `originalname.toLowerCase().endsWith(".epub")` check rejects every PDF before it
      reaches `importPdf`. All three change together or the feature looks broken in a way
      the client can't explain.
      _Done: `accept=".epub,.pdf"` and `useLibrary.ts`'s shared `importFiles`/`isImportableFile`
      feed both the picker and the drop handler (one validation path, not two) — the
      empty-state copy now reads ".epub or .pdf". Server guard branches on extension in
      `POST /api/resources` (§C5). ⚠️ **Not yet live-driven** — TASKS.md's own note that M39
      "is not a headless milestone" for this section applies; still owed._
- [x] **C5.** **PDF import runs as a job; EPUB import stays synchronous** (PDF.md §2.1).
      `JobKindSchema` gains `"pdf-import"`; `POST /api/resources` returns a `jobId` for a
      PDF and the finished `Resource` for an EPUB; progress reports per page so the tray can
      show "page 12 of 30". A 400-page PDF must not block the single-process server, which
      would block *reading* for the length of the import.
      ⚠️ Do not make EPUB import a job too — it is instant, the Desk's optimistic flow
      depends on the synchronous route, and that is unrelated work hiding inside this
      milestone.
      _Done: `extractPdf` gains `{signal, onPage}` (checked/reported once per page, between
      the cheap text pass and the per-page rasterizing one) — `extract.test.ts` covers both
      the reporting and prompt abort. The resource id is a pure hash of bytes already in
      hand, so the job's `resourceId` is known before extraction starts. Client hand-off:
      `useLibrary.ts` treats a 202 as "byte upload done, extraction still running" and calls
      the already-generic `registerStarted` — the tray/toast needed no new code beyond the
      `KIND_LABEL` maps (`TasksTray.tsx`, `JobToastStack.tsx`) TypeScript's own exhaustiveness
      check forced. EPUB's synchronous route is untouched. Not live-driven — see C4's note._
- [x] **C6.** Designed failure states per PDF.md §2.1: `encrypted_pdf` for a
      password-protected file and `invalid_pdf` for a corrupt one, each with its own Desk
      message. ⚠️ A PDF with no text layer is **not** a failure — it imports as a scan (§E).
      _Done: `PdfPasswordError`/`PdfInvalidError` already existed in `extract.ts` (from §A);
      `routes/resources.ts`'s `pdfImportErrorMessage` maps them to PDF.md's exact reader-
      facing sentences, surfaced through the pdf-import job's `error` field (the tray already
      renders "Failed — <error>" — no new UI needed). `extract.test.ts` covers `invalid_pdf`
      (garbage bytes). **Not covered: a real encrypted-PDF fixture** — `pdfkit` (this repo's
      only PDF-fixture generator) has no encryption support, and hand-crafting one wasn't
      attempted; the mapping itself is a two-line `instanceof` check, low-risk, but genuinely
      unexercised by any test. Tracked as owed alongside the real-PDF gate in NOTES.md._
- [x] **C7.** `server/src/cli/reanchorPdf.ts` — `reanchor <oldId> <newId>` re-locates every
      highlight by quote + prefix/suffix using the existing `findAnchorInText`/`locateAnchor`,
      moves the resolved ones with their threads, notes, tags and panel positions, and reports
      resolved/unresolved counts. **No UI.** A reader must never trigger a re-extraction.
      _Acceptance: import a PDF, highlight five passages, bump `EXTRACTOR_VERSION`, re-import,
      run the CLI, and confirm the highlights appear on the new resource with their threads
      intact — and that the old resource is untouched._
      _Done: `annotations/highlights.ts`'s `reanchorHighlightToResource` — one `UPDATE` of
      `resource_id`/`spine_index`/`offset`/`length` on the existing row, which is what carries
      threads/tags/notes/panel-position for free (they key off `highlight_id`, or live on the
      row itself; nothing keys off `resource_id`). The stale CFI is left as-is on purpose —
      the anchor model's own text-first fallback (decision 11, CLAUDE.md) is what resolves it
      in the new EPUB. Unit-tested at the store level (moves the row, thread stays attached,
      old resource ends up empty). **The CLI script itself and the five-real-highlights
      acceptance criterion are not live-verified** — this repo has no test for any CLI script
      (`backfillOffsets.ts` has none either), and running it needs two real imported PDFs a
      version apart, which this session didn't have._

#### D. Document kinds

- [x] **D1.** `resources.kind TEXT NOT NULL DEFAULT 'prose'`, backfilling every existing row
      to `'prose'`. Values: `prose` | `document` — **genre only**. Set at import: EPUB →
      `prose`, PDF → `document`.
      ⚠️ **"Scanned" is not a kind.** It is a separate axis:
      `resources.text_layer INTEGER NOT NULL DEFAULT 1`, set to 0 by §E2's detection. Genre
      and "has a text layer" are independent — a scanned novel is a real thing the day OCR
      arrives — and a `scan` value in the kind enum would be a kind with no schema to
      select, contradicting settled decision 18's own rule.
      _Done: migration 39. SQLite backfills every existing row to the column `DEFAULT` on
      `ADD COLUMN`, so every pre-existing EPUB becomes `prose`/`text_layer=1` with no separate
      `UPDATE` — asserted directly in `store.test.ts`. `setResourceKind` for §D4._
- [x] **D2.** `build.ts` gains a second prompt/schema pair for `document` per PDF.md §5 —
      chapter: `summary`, `contributions`, `methods`, `findings`, `limitations`, `themes`,
      `title`; book: `synopsis`, `keyClaims`, `methods`, `themes`. Zod-validated like the
      existing pair.
      ⚠️ **`kind` selects a prompt/schema pair and nothing else.** The job machinery, the
      substrate, the thematic layer, the scan, the context ladder and the vault compiler are
      unchanged. The thematic layer is already genre-neutral and gets no variant.
      _Done: `DocumentPartSchema`/`DocumentReduceSchema` + their own instructions, and full
      mirrors of the chunking/retry/hierarchical-reduce machinery
      (`extractDocumentPart`/`mergeDocumentParts`/`digestDocumentSection`,
      `reduceDocumentBatch`/`reduceDocumentDigest`) — deliberately **duplicated** rather than
      parametrizing the existing `prose` functions, so the already-shipping prose path is
      literally untouched rather than threaded through new conditionals. `runDigest` branches
      on `resource.kind` once per chapter and once at the final reduce; storage is one new
      nullable `document_fields` JSON column per table (migration 40) — `summary`/`themes`/
      `title`/`synopsis` are the *same* columns both kinds already used, so `routes/digest.ts`'s
      response shape needed no change for those. **Found and fixed in the same pass**:
      `maybeRefreshBookDigestSnapshot` (the spoiler-safe snapshot `GET /:id/digest` refreshes
      in the background) called the `prose` reduce unconditionally — for a `document`
      resource this would have silently asked a paper's own chapters for a cast/narrator on
      every open. Branches the same way now; test locks it in.
      ⚠️ **Spec gap, not fixed here**: `contributions`/`methods`/`findings`/`limitations`/
      `keyClaims` are stored and round-trip (tests below), but **not yet exposed through
      `GET /:id/digest`'s response schema or rendered anywhere** — D2's own wording scopes
      this to `build.ts`, and the reading surface for a document-shaped digest is undecided
      (a new DigestPage layout? inline in the existing chapter cards?). A `document` book's
      summary/themes/title already display today through the fields it shares with `prose`.
- [x] **D3.** A `document` produces an empty `cast`; audio falls back to M21 single-voice.
      No new audio path, no change to `computeCastHash`.
      _Done: `runDigest`'s document branch stores `cast: []`, `narratorGender: 'unknown'`.
      No audio code changed — `audio/attribution.ts`'s existing `cast.length === 0 →
      allNarrator()` and `audio_state`'s existing `voiceMode` default (`'single'`) already do
      exactly this for any resource with no cast, which is what this decision predicted._
- [x] **D4.** `kind` is settable by the reader in the book's settings, both directions —
      a PDF of a novel and an EPUB of a textbook both exist.
      _Done: `PUT /api/resources/:id/kind` + `setResourceKind`, tested at the store level.
      **UI placement is a judgment call, not a spec'd location** — no "book settings" surface
      exists yet in this codebase to slot into, so it's a small Prose/Document toggle on
      `DigestPage.tsx`'s header row (fetches current `kind` via `GET /:id`, flips optimistically
      via the new route). Reasonable given the Digest is where every other kind-adjacent
      control already lives, but worth a design pass rather than treating the placement as
      settled. Not live-driven._
- [x] **D5.** Changing `kind` does not invalidate a stored digest. The renderer keys off the
      stored object's fields, not off today's `kind`.
      _Acceptance: a book digested as `prose`, then switched to `document`, still displays its
      existing digest with characters; the next chapter run produces the document shape._
      _Done: true by construction — `getChapterDigest`/`getBookDigest`/`listChapterDigests`
      never read `resources.kind`, only `resource.kind` (the JS value `runDigest` was called
      with) selects the prompt/schema pair for the *next* run. `build.test.ts` locks in the
      acceptance criterion literally: digest as prose, `setResourceKind` to `document`, assert
      both rows byte-identical to before._
- [x] **D6.** Copy: "Digest Plot" → **"Summarise"**, and the pairing reads
      **Summarise / Analyse Themes** in both the reading pane and the Digest. Six strings:
      `DigestPage.tsx`'s Analyse submenu label, chapter-badge `title`, and failure notice;
      `ReaderView.tsx`'s `digestCluster`. ⚠️ **No column, job kind, API field or stored JSON
      key is renamed.**
      _Done: `DigestPage.tsx` — submenu checkbox "Plot"→"Summarise", "Themes"→"Analyse Themes",
      chapter-badge `title` "Plot digest"→"Summary", failure notice "Plot digest failed"→
      "Summary failed". `ReaderView.tsx`'s `digestCluster` button "Digest Plot"→"Summarise"
      (and its in-flight "Digesting…"→"Summarising…" for the same pairing, not separately
      asked for but left inconsistent otherwise). No column/job-kind/API-field/JSON-key
      touched — grepped for stray "Digest Plot"/"Plot digest" test references, none exist._

#### E. The empty-book paths

- [x] **E1.** ⚠️ A `text_layer = 0` resource imports with **zero `resource_text` rows**, and the digest, scan,
      search, audio and context routes all currently assume at least one section exists. Give
      each an explicit empty path returning an empty result, each with a test that passes a
      resource with no text rows. **This is the most likely source of M39 crash bugs.**
      _Done: every one of the five already degraded correctly on an empty `sections`/
      `resource_text` array — `buildScanData`, `searchResource`, `buildDigestStatus`,
      `buildAudioState` and `resolveContext`'s three rungs all either map/filter/reduce over
      `[]` (empty, not a throw) or hit an existing `.length === 0` guard (`runDigest`'s reduce
      step, `maybeRefreshBookDigestSnapshot`, audio's `cast/scan` route). Nothing here was
      written defending against PDFs specifically — it's the same shape as "a freshly
      imported book with no digest yet," a state this codebase was already careful about.
      The actual gap was the missing regression test PDF.md itself asks for, so that's what
      this task added: `scan.test.ts`, `search.test.ts`, `threads.test.ts` (all three context
      rungs), and two new route tests (`digest.test.ts`, `audio.test.ts`) exercising a
      zero-section resource end to end. The latter two needed `buildDigestStatus` and
      `buildAudioState` exported/threaded with `db` as a parameter (mirroring
      `resolveContext`'s existing shape) instead of reaching for the `getDb()` singleton, so
      they could run against an isolated `:memory:` db like every other test in this file.
      540 server tests green (up from 531 at the top of this task)._
- [x] **E2.** Scan detection per PDF.md §6 — per *document*, not per page: `text_layer = 0`
      when >50% of pages yield under 100 extracted characters. A digital paper with a
      scanned appendix is still a digital paper.
      _Done, already, as of §A1/§C2 — `extract.ts`'s `SCAN_CHAR_THRESHOLD = 100` /
      `SCAN_PAGE_FRACTION = 0.5` match this spec exactly, and `importPdf.ts` already skips
      the reflow EPUB and every `resource_text` row for `isScan`. Left unchecked only for
      lack of the positive case — `extract.test.ts` had "not a scan when every page has
      text" but nothing that actually crossed the threshold. Added two: a fixture where 3 of
      4 pages are blank (pdfkit's stand-in for an image-only scanned page — `getTextContent()`
      genuinely returns zero items for one, same as the real thing) asserts `isScan === true`;
      a second, inverted fixture (1 blank page of 4) asserts the per-document rule holds the
      other way — a minority of blank pages doesn't flip a real paper to scan-only. Found
      while writing the first fixture: body text has to clear 100 *non-whitespace* characters
      after `.replace(/\s/g, "")`, not 100 characters of prose — a short one-sentence "real"
      page reads as short too and silently inflates the scan count, the same fixture-density
      trap A3's own note already caught elsewhere in this milestone._
- [x] **E3.** The Desk card and the reader strip say plainly "No text layer — preview only.
      OCR isn't supported yet." rather than showing controls that do nothing. In M39 a scan
      has no reader at all — opening it explains why. The preview arrives in M41 §D.
      _Done: `ReaderPage.tsx` checks `resource.textLayer` before ever mounting `ReaderView`
      (kept out of that 4,750-line component entirely, per decision 17c's "no `if (format
      === 'pdf')` inside ReaderView" — this is a route-level branch, not a renderer one) and
      renders the plain explanatory page instead, so every entry point (cover click, Listen,
      a deep link) lands on the same honest state rather than trying to load a `.reflow.epub`
      that `importPdf.ts` never generated for a scan. `LibraryGrid.tsx` (the accessibility
      floor, settled decision 15) swaps its highlight-count/Listen-button footer for the same
      sentence; `BookActionCard.tsx` (the Desk's 3D card) does the same and additionally
      omits Digest/Scan/Listen — each would otherwise open onto a real but pointless empty
      surface, which is exactly the "controls that do nothing" this task asks to avoid.
      Publish is left in on both — harmless for an empty book, out of this task's scope.
      Covered by five new tests (`ReaderPage.test.tsx`, `LibraryGrid.test.tsx`,
      `BookActionCard.test.tsx`) asserting the message appears and the dead controls don't,
      for both a scan and a normal resource. **Not live-driven** — same gap as C4/C5/C7:
      no real scanned PDF fixture was clicked through in an actual browser this session.
      Unlike those, the reason isn't "no real PDF corpus" (a synthetic scanned fixture would
      do fine here, same as E2's) — it's that this repo's only running server is the
      operator's real dev instance with real imported books and no `DELETE /api/resources/:id`
      route (decision 5: immutable-on-import, by design), so there was no way to import a
      throwaway test PDF through it and clean up afterward without either polluting the real
      library or hand-editing the live SQLite file — both worse than leaving this owed. A
      disposable `LIBRARY_DIR`/`DB_PATH` for exactly this kind of session-local live-driving
      would remove the blocker; worth its own task rather than working around it here._

_Acceptance for M39: import a two-column paper, and it reads in the existing reading pane
with its figures in place, its sections as chapters, a working TOC, highlights that anchor
and survive a reload, an inline LLM answer grounded in the paper, a `document`-shaped
chapter summary, and a digest whose scan bands are sections rather than pages._

---

### M40 — The renderer seam, and continuous scroll

Scoped 2026-09-03; §C added the same day at the operator's request. **Binding spec:
`docs/marginalia/PDF.md` §7.** Depends on M39 (do not start before M39 §A's gate has
passed — a native pane over a bad extractor hides the problem behind a picture of the page).

**Why it exists:** CLAUDE.md's engineering discipline has named `ResourceRenderer` as one
of four narrow seams since the beginning, and **it does not exist** — grep returns zero
hits and the reading pane is epub.js top to bottom. M40 is where that stops being a claim
and becomes code.

**§C is the milestone's user-visible half**, and it is why the seam earns a milestone
rather than being folded into M41 as prep. A seam validated by one new implementation is
weakly validated; a scrolling reflowable surface and a fixed-page image surface are
genuinely different consumers, and building the first one is what proves the interface
before M41 depends on it. ⚠️ §C reopens PRODUCT.md's "pagination won" — deliberately; see
PDF.md §7.4 and decisions.md 2026-09-03 (later).

#### A. Extract before you add — a pure refactor

Measured 2026-09-03: `ReaderView.tsx` is **4,750 lines with 116 `useState`/`useRef`** —
`docs/REFACTORING.md`'s textbook "long *and* stateful" outlier, about to receive risky
work, which is that document's own highest-value timing.

- [x] **A1.** Define `ResourceRenderer`, `Locator` and `RendererCapabilities` per PDF.md
      §7.2, in `web/src/reader/renderer/`.
      _Done: `web/src/reader/renderer/types.ts`, matching PDF.md:374-463 exactly — no
      epubjs import, `serializeLocator`/`parseSerializedLocator` (M40 §B4, landed here since
      they belong on the same interface file) included._
- [x] **A2.** Lift the epub.js-specific rendering out of `ReaderView` into `EpubRenderer`
      behind that interface. ⚠️ **Behaviour changes nowhere.** REFACTORING.md: fix bugs
      before or after, never during. If something breaks after this, it must be
      unambiguous that the restructuring broke it.
      _Done: `web/src/reader/renderer/epub/EpubRenderer.ts`. Beyond the strict interface it
      carries a small, named set of EPUB-only extras (`getToc`, `goToHref`,
      `goToSpineIndex`, `goToPercent`, `ensureLocations`, `setHighlights`,
      `getRenderedSectionText`, `isLocatorVisible`, `paintSearchMarks`/`clearSearchMarks`,
      `renderedFrames`, `onSectionRendered`, `onEpubRelocated`, `onUnanchored`,
      `getViewportRectForSelection`, `refreshOverlays`, `setFocusMode`) — deliberate, not
      oversights: forcing every one of today's behaviors through the abstract interface
      before a second renderer exists to prove it against would mean inventing speculative
      interface members. `onSectionRendered` is the load-bearing one: it hands `ReaderView`
      a plain DOM `Document` (never an epubjs `Contents`) per rendered section, which is
      what let the mousemove/click/touch/keydown gesture layer — dwell-to-highlight-across-
      boundary, mark hover boost, cursor styling, pinch-resize, turn-zone detection — stay
      in `ReaderView` almost verbatim rather than crossing into a giant renderer-side
      callback bag, once it was clear `Document`/`Window`/`Range` aren't epubjs types._
- [x] **A3.** ⚠️ **`ReaderView` must not fork.** The strip, margin rail, annotation
      lifecycle, threads, ask flow, audio transport and nav cluster stay in one place and
      stay format-blind. Only the pane's inner rendering is behind the seam. Two copies of
      a 4,750-line component is the worst outcome available in this arc, and it is what
      happens by default if this section is skipped "for now".
      _Done: confirmed by construction — every one of those systems is untouched code,
      only retargeted from `renditionRef`/raw `Contents` to `rendererRef`/plain `Document`.
      `ReaderView` holds `rendererRef: RefObject<EpubRenderer | null>` (the concrete type,
      not the abstract interface) for now — a second, deliberate scoping call alongside the
      named-extras one: the abstraction is genuinely proven only once a second renderer
      (§C, §D) actually consumes it._
- [x] **A4.** No epub.js type crosses the boundary — `Rendition`, `Contents`, `EpubCFI` are
      internal to `EpubRenderer`. A `grep -rn "from \"epubjs\"" web/src` outside
      `renderer/epub/` returns nothing.
      _Done: verified — every epubjs import lives in `renderer/epub/EpubRenderer.ts` and
      `renderer/epub/toc.ts` (moved from `reader/toc.ts`, entirely epub-Book-shaped
      already); `renderer/epub/marksPanePatch.ts` moved alongside them (no epubjs import of
      its own, but only ever relevant to this renderer). `useEpubThemeVars.ts` renamed to
      `useReaderThemeVars.ts` (`EpubThemeVars` → `ReaderThemeVars`, now defined once on the
      interface and re-exported)._
- [x] **A5.** The chrome asks `capabilities`, never the format. ⚠️ A
      `if (format === 'pdf')` anywhere in `ReaderView` is this seam being bypassed. The
      spread toggle, margin slider, font-size control and page fold each hide on a
      capability being false.
      _Done, scoped honestly: confirmed by reading — there was no existing
      `if (format === ...)` anywhere to remove (decision 17c's whole point), so there is
      nothing to find here beyond the absence itself. `EpubRenderer.capabilities` is a
      real, populated object satisfying the interface (`{spread: true, fontScale: true,
      margins: true, pageFold: true, pageNumbers: true, textSelection: true, advance:
      "page"}`). ⚠️ **Not done**, and left open on purpose: `usePageTurnAnimation`'s fold
      ladder and `PageNumberDisplay`'s mode still don't *read* `capabilities.pageFold`/
      `.pageNumbers` — with exactly one renderer in the app, wiring that gate now is
      speculative plumbing for a consumer (`PdfRenderer`, §D) that doesn't exist yet.
      Threading it through is real but small work for whichever of §C/§D lands first._
      _Acceptance: reading an EPUB is indistinguishable from M39 — highlights, fold, spread,
      margins, audio follow, find bar, all verified live, not just by tests._
      _Verified 2026-09-03, live against the running dev server (restarted after finding it
      had died — port 5175 wasn't listening, unrelated to this change — see NOTES.md) on a
      real book (East of Eden), driven headlessly via Playwright since no interactive
      browser was available in this environment: book opens, saved position restores
      (page/chapter/percent readouts correct); a real text selection opens the AskPill and
      creates a `rose` highlight whose mark paints (`.marginalia-highlight` in the DOM) and
      is persisted server-side with the right `exact`/`prefix`/`suffix`/`cfi`/`spineIndex`;
      the mark survives a full reload; deleting it (direct API call, to avoid the margin
      rail's hover-only delete button under headless automation) removes the mark with no
      orphan; a keyboard page turn moves forward and back with the page-number readout
      updating each time; the TOC lists all real chapters and a chapter-jump lands on that
      chapter's actual first page; the find bar returns real hit counts and paints a search
      mark (`.marginalia-search-mark`) exactly when a hit is on the visible page, confirmed
      both ways (a query with no hit on the current page painted none; one with a
      confirmed on-page hit painted one and stepping to it kept the count in sync). Zero
      console/page errors through the whole sequence. **Not independently re-verified live**
      (reasoned through in code instead): spread-mode toggle, margin/font-scale live
      changes, and audio-follow auto-turn — flagged in NOTES.md rather than silently
      claimed._

#### B. The anchor model, amended

- [x] **B1.** Resolution order becomes CFI (EPUB only) → text search → `(sectionIndex,
      offset, length)` → unanchored (PDF.md §7.3). ⚠️ A **reordering, not a replacement**:
      the CFI stays step 1 for EPUB and EPUB anchoring behaviour does not change.
      _Done: `resolveAnchor` (`anchorResolution.ts`) gains the `"offset"` status between
      `"fallback"` and `"unanchored"`; `EpubRenderer.resolveHighlightsForSection` wires
      `highlight.offset`/`.length` through and shares the same `rangeFromTextOffsets` →
      `attachOwnedMark` path the text-search branch already used. Reachable now because
      `offset`/`length` (migration 32) are exposed on `HighlightSchema`/`HighlightRow` for
      the first time — the column comment's own "nothing renders this yet" stops being
      true here. Four new test cases in `anchorResolution.test.ts` cover the step and its
      precedence under the text-search fallback._
- [x] **B2.** Update `SPEC.md`'s anchoring rule and the header comment of
      `anchorResolution.ts`, both of which currently say the CFI is *the* primary anchor.
      ⚠️ A comment is a claim; do not leave one that outlived its code.
      _Done: `anchorResolution.ts`'s header, SPEC.md's "Anchoring rule" prose and its API
      table line, and CLAUDE.md's now-stale "ResourceRenderer is aspirational until M40"
      line (M40 §A already shipped it). SPEC.md's migration-001 schema-block comments
      (`-- epub.js CFI...`) deliberately left as-is — that block is explicitly "never
      edited retroactively"; the amendment lives in the prose around it and in CLAUDE.md
      settled decision 17(d), which was already the authoritative statement._
- [x] **B3.** ⚠️ **`highlights.cfi` is `TEXT NOT NULL`** (`migrations.ts:51`) and a PDF
      highlight has no CFI. SQLite cannot relax `NOT NULL` in place: this needs a table
      rebuild (create, copy, drop, rename) in **its own migration version**, with a test
      that round-trips a populated database. This is the riskiest migration in the arc —
      `highlights` is the table everything references.
      _Done: migration 41. Found live rather than assumed: `DROP TABLE highlights` throws
      "FOREIGN KEY constraint failed" under `foreign_keys=ON` while other tables still
      reference it, even with nothing inserting/updating a child row mid-rebuild —
      confirmed by testing SQLite's real behaviour, not by trusting the first pass's
      reasoning about it. `db.ts`'s `runMigrations` gained a `requiresForeignKeysOff`
      migration flag (the pragma is a no-op inside the transaction every migration already
      runs in, so the toggle has to happen one layer up); `foreign_key_check` runs both
      inside the migration's own transaction (a violation rolls the whole rebuild back
      atomically) and again after commit as an independent second check. Round-trip test
      in `db.test.ts` seeds a fully-populated legacy row plus one row in every table that
      references `highlights(id)` (threads, thread_anchors, highlight_tags,
      highlight_themes) and asserts all of it survives untouched, a fresh `cfi: null` row
      succeeds, and `foreign_key_check` stays clean. **Verified live against the
      operator's real database**, not just the test: `tsx watch` auto-restarted on these
      file saves mid-session and applied the migration on its own before this was
      deliberately triggered — caught immediately, confirmed clean (`user_version` 41,
      `integrity_check` "ok", `foreign_key_check` empty, all 207 highlights/82 threads/176
      thread_anchors/24 messages intact) before proceeding, with a consistent pre-migration
      backup taken as a safety net regardless. Live-driven afterward on a real book (Kafka
      on the Shore, 25 real highlights): all resolve and paint correctly._
- [x] **B4.** ⚠️ **`reading_state.location` is a CFI too** (`migrations.ts:41`) and is easy
      to miss because it is not on the `highlights` table. **No migration** — it is already
      TEXT — but it needs a serialization convention: write a `SerializedLocator`, and
      **accept a bare CFI on read**, because every row written before M40 is one. A position
      parser that assumes a CFI throws on the first PDF, or silently reopens a book at
      chapter 1.
      _Done: `serializeLocator`/`parseSerializedLocator` (landed in `renderer/types.ts` in
      §A, wired up here). `ReaderView`'s position-save call now emits the wrapped JSON
      form; the initial-load read runs the saved `position.location` (and a jump-target's
      CFI) through the same `Locator` construction path via `parseSerializedLocator`,
      accepting a legacy bare CFI or the new form indifferently. No server change — the
      schema comment was updated for honesty, but `location` was already opaque
      `TEXT`/`z.string()` on both sides. **Verified live**: a real book's position record
      round-tripped through the new JSON form on both the initial load and a subsequent
      page turn, with the correct spineIndex/percent threaded through each time._
- [x] **B5.** ⚠️ `resource_locations` (the `book.locations.save()` blob, migration 19)
      stays epub.js-specific. Correct for reflowed PDFs — they *are* EPUBs — and meaningless
      for the native pane, whose `bookPercent` comes from `resource_text` offsets. Do not
      generalise the blob.
      _Done: confirmed by reading — `EpubRenderer.ensureLocations()` (§A) still owns this
      table's one read/write pair (`fetchCachedLocations`/`saveCachedLocations`, moved
      verbatim from `ReaderView.tsx`), unchanged by §B. Nothing to generalise; noted here
      only to close the loop._

#### C. Continuous scroll — a second way to read an EPUB

Per PDF.md §7.4. ⚠️ Reopens a settled decision (PRODUCT.md: "pagination won"). It is a
**second reading mode with its own affordances, not a toggle** — every reader effect since
M10 assumes pages.

- [x] **C1.** `flow: "scrolled-doc"` with `manager: "default"` — per-section scroll, **not**
      the continuous cross-chapter manager. The ruling and its reasoning are PDF.md §7.4;
      decisions.md 2026-07-29 explicitly left this choice open and required it be made
      before building. ⚠️ Do not substitute the continuous manager because it sounds more
      like "continuous scroll" — it dissolves the chapter boundary that M17's digest unit,
      decision 8a's spoiler mask, and M32's chapter-end prompt are all built on.
      _Done: `EpubRenderer.mount()` already accepted `opts.flow` since M40 §A and passed it
      to `renderTo` as `"scrolled-doc"`/`"paginated"` — that plumbing existed but was never
      exercised, because `ReaderView` hard-coded `flow: "paginated"`. The only change here
      is that the reader's own resolved mode (§C9) now flows into that existing parameter._
- [x] **C2.** **One `EpubRenderer` with a `flow` construction option, not two classes.**
      Marks, CFI handling, selection and theming are shared; only layout differs.
      _Done: confirmed by construction — the only new state is `this.flow` (set once at
      `mount()`) and a `capabilities` field resolved from it at the same point
      (`PAGINATED_CAPABILITIES`/`SCROLLED_CAPABILITIES`, PDF.md §7.4's table verbatim).
      Everything else (marks, CFI resolution, theming, selection) is untouched, shared code._
- [x] **C3.** The capability profile of PDF.md §7.4's table: `advance: "scroll"`, and
      `spread`/`pageFold`/`pageNumbers` false. The strip, the spread toggle and the fold
      hide themselves off those capabilities — **no new conditional in `ReaderView` keyed
      on the mode**.
      _Done: `ReaderView` now holds `capabilities` (state) and `capabilitiesRef` (for
      closures), set from `renderer.capabilities` once `mount()` resolves — the A5-flagged
      gap ("not yet threaded through... real but small work for whichever of §C/§D lands
      first"). The page fold (`PageFold3D`, the turn-grab surface, the turn-zone vignettes)
      and the page-number readout gate on `capabilities.pageFold`/`.pageNumbers`, never on
      a mode string. The global spread/margin/font-scale Settings controls are unchanged —
      those are book-agnostic settings-page controls, not live reader-strip chrome; PDF.md
      §7.4's table entries for them describe what `EpubRenderer` reports, which nothing yet
      reads for gating since every value stays reachable in scrolled flow too (only
      `pageFold`/`pageNumbers` actually flip)._
- [x] **C4.** ⚠️ The M11 turn zones and M20 drag-to-peel are **unbound, not merely
      hidden**. A pointer handler still attached over a scrolling surface eats the scroll
      gesture, and it will present as "scrolling feels broken", not as a leftover handler.
      _Done: the turn-grab surface (drag-to-peel's own pointer-capture element) isn't
      rendered at all when `capabilities.pageFold` is false — not present, not inert. The
      mouse turn-zone (`handleContentMouseMove`'s edge-dwell-to-highlight-across-boundary)
      and the touch single-finger turn/departure detection both check
      `capabilities.advance === "page"` before arming, added as a new
      `TouchGestureCallbacks.allowTurnGestures` — two-finger pinch (font scale) is
      unaffected. Verified live: mouse-wheel and keyboard (`PageDown`) scroll both moved
      the pane smoothly with no interception, no console errors._
- [x] **C5.** Progress readout: **book %** unchanged from `book.locations`, plus a new
      **chapter %** from `scrollTop / (scrollHeight - clientHeight)` of the section
      container. ⚠️ **Not** from `location.start.displayed.page/.total` — that is what
      `pageNumber.ts`'s `"chapter"` mode reads today and it is a paginated measure that
      does not mean what its name suggests under `scrolled-doc`. Measure the scroll.
      _Done: `scrollProgressFromGeometry`/`readScrollGeometry`, extracted into
      `pageTurn.ts` alongside `chapterPageFromGeometry`/`readTurnGeometry` (the same
      "impure read + pure compute" split, now with its own unit tests —
      `pageTurn.test.ts`). `computeChapterPage()` returns null under scrolled flow (the
      geometry is meaningless there) and vice versa for the new function. The strip shows
      "N% of chapter" next to the unchanged book-percent Slider when `pageNumbers` is
      false. Verified live: scrolling deep into a chapter moved both readouts sensibly
      (e.g. "90% of chapter | 2%"), and crossing into the next chapter reset chapter % to
      0% while book % continued forward — the specific regression C9's acceptance criterion
      calls out._
- [x] **C6.** Reading position saves on a **debounced** scroll, through the existing
      `PUT /:id/position` path, so reading, listening and both modes never lose each
      other's place. ⚠️ Undebounced, this runs hot for the whole session.
      _Done, for free: every scroll tick already flows through the same `relocated`
      handler a paginated turn does (epub.js's own manager debounces `SCROLLED` to ~20ms
      and calls `reportLocation()`, which is what fires `"relocated"` regardless of flow),
      and that handler's existing `POSITION_SAVE_DEBOUNCE_MS` (600ms) `setTimeout` needed
      no changes. Verified live: reloading after scrolling deep into a chapter reopened at
      the same scroll position, both immediately and after a full page reload._
- [x] **C7.** ⚠️ Annotation panels follow their marks. `ThreadPanel`'s `panelDx`/`panelDy`
      are offsets from the mark's anchor rect, which now moves continuously — this is what
      §B's `markRect` and a `relocated` on scroll exist for. Throttle to animation frames.
      Without it, panels detach from their highlights on the first scroll and it will look
      like a `ThreadPanel` bug.
      _Done: a new `renderer.on("relocated", ...)` subscription (the generic interface
      event, not the EPUB-only `onEpubRelocated`) in the book-loading effect, active only
      when `renderer.capabilities.advance === "scroll"`, rAF-throttled (`panelFollowRaf`,
      at most one scheduled frame), recomputing the open panel's `top` from
      `renderer.markRect(id)`. `expandedThreadRef` mirrors `expandedThread` state for the
      long-lived closure, same pattern as `fontScaleRef`/`focusModeRef`. **Not
      independently verified live**: a highlight was created and confirmed to paint and
      persist correctly in scroll mode, but its thread panel was not opened and scrolled
      past to watch `top` follow in real time — reasoned through the code path (the same
      `markRect` → viewport-rect → stage-relative `top` conversion `handleSelected`'s own
      pill-positioning code already does) rather than observed. Flagged here rather than
      silently claimed, per M40 §A's own precedent for the parts it didn't drive live either._
- [x] **C8.** M32's chapter-end prompt fires from `sectionEnd` — "scrolled to the bottom of
      the section" — **once per arrival**, not on every scroll event while at the bottom.
      _Done: `EpubRenderer` tracks `scrollEndFired`, set on arrival (emits the interface's
      `sectionEnd` event, and carries the same edge as `EpubRelocatedInfo.sectionEnd` for
      `ReaderView`'s own `onEpubRelocated` handler to act on directly, avoiding a second
      listener racing the first over which fires first), cleared on scrolling back up or on
      a new section rendering. `ReaderView` calls `checkChapterEndQuestions(info.spineIndex)`
      on that edge, alongside the existing paginated "crossed a boundary forward" trigger.
      Verified live: scrolling to 100%, scrolling back up, and scrolling back down again
      (re-arrival) produced no errors and no duplicate/stuck prompt state; advancing from
      one chapter's bottom into the next via the "next" chevron worked cleanly._
- [x] **C9.** The mode is a reader setting, remembered per book, and reachable from the
      reader strip. Reduced-motion and keyboard paths are acceptance criteria, not polish
      (DESIGN.md; settled decision 15's spirit).
      _Acceptance, driven live in the app, not inferred from tests: read a real EPUB in
      scroll mode from one chapter into the next; highlight while scrolling; confirm the
      panel stays on its mark; confirm book % and chapter % both move sensibly and that
      chapter % resets at a chapter boundary; close and reopen and land where you left;
      switch to paginated and back and confirm the same position; confirm audio follow
      scrolls to the spoken sentence; confirm the fold, spread and page numbers are absent
      rather than broken._
      _Done: `reading_state.flow` (migration 42, `TEXT NOT NULL DEFAULT 'paginated'`),
      threaded through `ReadingPositionSchema`/`UpdateReadingPositionBodySchema`
      (shared), `getReadingPosition`/`setReadingPosition` (server, `COALESCE`-based so a
      plain position save never resets the mode), and a new `ScrollModeIcon` toggle in the
      reader strip's instruments pebble (both the normal footer and the fullscreen pebble).
      `ReaderView`'s book-loading effect fetches position *before* `mount()` now (flow is a
      construction-time option) and resolves `flowOverride ?? position?.flow ??
      "paginated"`; setting the strip toggle persists the new mode (with the renderer's own
      `currentLocation()`) and flips `flowOverride`, which tears down and reconstructs the
      renderer — a real remount, per PDF.md §7.4. A `flowOverrideResourceIdRef` keeps a
      toggle made on one book from leaking into the next one opened.
      **Verified live** (headlessly via Playwright, same environment constraint as M40
      §A's own Verify): opened East of Eden, toggled to scroll, confirmed single-column
      layout and the "N% of chapter" readout; scrolled deep into the chapter with the mouse
      wheel and with keyboard `PageDown`, both moved the pane and updated both percentages;
      scrolled to the chapter's end and back up and down again with no errors; created a
      real highlight while in scroll mode (a real CFI, resolved and persisted, visible as a
      margin-rail dot); reloaded the page and confirmed it reopened in scroll mode at the
      same position; clicked "next" from the chapter's end and landed cleanly at 0% of the
      next chapter with book % continuing forward; switched back to paginated and confirmed
      the two-column spread, page-number readout and fold/turn-zone chrome all returned,
      with the earlier highlight still present. **Not independently verified live**: audio
      follow's auto-scroll to the spoken sentence (needs the TTS engine running, not
      exercised this pass) and §C7's live panel-follow (see that item's own note) —
      flagged rather than silently claimed. One pre-existing 404 was observed during
      verification, unrelated to any endpoint this milestone touches (did not reproduce on
      a clean reload) and not chased further._

#### D. The PDF renderer, headless

- [x] **D1.** `PdfRenderer` implementing the interface: pdf.js canvas + text layer,
      `advance: "image"`, `spread`/`fontScale`/`margins`/`pageFold`/`pageNumbers` false.
      _Done: `web/src/reader/renderer/pdf/PdfRenderer.ts`. No official pdf.js `TextLayer`
      builder — its font-ascent measurement needs a real 2D canvas context, which jsdom
      doesn't provide without the native `canvas` package; each text item is positioned
      straight from its own `transform` via `Util.transform(viewport.transform,
      item.transform)` instead (real text nodes, real Ranges, invisible — the raster
      canvas is the visible page). Canvas rasterization itself degrades rather than
      fails when `getContext("2d")` returns null, the same rule
      `server/src/library/pdf/rasterize.ts` already applies for exactly the same reason.
      SPEC-GAP, recorded in the file's own header comment and NOTES.md: `Locator
      .sectionIndex` is always `0` — a real multi-section PDF needs a persisted
      page→section table this milestone doesn't build (M41 §A2's problem); the whole
      document as one section is PDF.md §4's own fallback rule 3 and the only shape
      this file is tested against._
- [x] **D2.** Selection via the text layer's real DOM Ranges, so `getSelectionContext`
      works unchanged.
      _Done, with a small generalization: `getSelectionContext`/`rangeFromTextOffsets`
      (`web/src/reader/selectionContext.ts`) took a `Document` and hard-coded `doc.body`
      as the text root — fine for `EpubRenderer`, whose iframe document is one document
      per section, but `PdfRenderer` has no per-page iframe to isolate against. Both now
      take an `Element` root instead (EpubRenderer's 6 call sites updated to pass
      `contents.document.body`, behaviour unchanged). Added `offsetsForRange` (the
      inverse direction: Range → char offsets) alongside them, since `PdfRenderer`'s
      `selected` event has no CFI fast path to fall back on the way EpubRenderer's does._
- [x] **D3.** Highlight painting from text-layer Range client rects into absolutely
      positioned divs. ⚠️ `marks-pane` is CFI-keyed and is **not** reused here.
      _Done: `paintRangeInto` builds one box per `range.getClientRects()` entry inside a
      wrapper div positioned 1:1 over the page. `markRect` mirrors `EpubRenderer`'s own
      convention of reporting the *first* line's rect rather than a union, for the same
      reason (the annotation panel just needs one anchor point)._
- [x] **D4.** Not routed to from any UI yet. M41 turns it on.
      _Acceptance: a test mounts `PdfRenderer` over a fixture PDF, makes a selection, paints
      a mark, and round-trips a `Locator` — with no route in the app reaching it._
      _Done: `web/src/reader/renderer/pdf/PdfRenderer.test.ts`, against a static two-page
      fixture (`fixtures/pdf-renderer-sample.pdf`) rather than a pdfkit-built one — found
      live that pdfkit branches on `typeof document` and produces a genuinely corrupt
      content stream ("Bad FCHECK in flate stream") when built inside this file's own
      jsdom environment, so the fixture is generated once under plain Node and committed,
      the same way the EPUB fixtures in this repo are static files rather than built per
      test run. Also required two jsdom gaps to be closed: `Range.getClientRects`/
      `getBoundingClientRect` are entirely absent in this jsdom version (not stubbed,
      simply undefined) — added to `vitest.setup.ts` alongside the existing
      `matchMedia`/`scrollIntoView` shims, same convention (a single zero-size rect, no
      test asserts on real geometry). `grep -rln "PdfRenderer" web/src` confirms nothing
      outside `renderer/pdf/` and this doc comment references it — not routed anywhere._

---

### M41 — Reading a PDF as itself

Scoped 2026-09-03. **Binding spec: `docs/marginalia/PDF.md` §6, §7.4.** Depends on M40.

**Why it exists:** for a paper the figures, layout and typesetting often *are* the
content, and reflow loses the page. This is the operator's Option 2: read the PDF as a
PDF, keep every inline LLM feature.

**Verification:** entirely live. Every section here is a reading surface, and §A2's
cross-mode highlight identity is the kind of thing that passes a unit test and fails on a
real paper. Drive it with the same five PDFs from M39 §A8.

#### A. The mode switch

- [x] **A1.** A `format: 'pdf'` resource opens in reflow or native, remembered per book.
      The switch is in the reader strip, and is absent for an EPUB.
      _Done — see NOTES.md "M41 §A — the mode switch, and a bug the tests couldn't have
      caught" and its 2026-09-05 follow-up. `reading_state.render_mode` (migration 43),
      the strip's `RenderModeIcon` toggle, `setReadingMode`. **Verified live** end to end
      against a freshly-imported PDF (post-migration-44), both switch directions. The
      round-trip claimed live-verified on 2026-09-04 was incomplete: native→reflow hung
      with no iframe whenever the saved position had no CFI (routine for any position
      saved from native mode) — `EpubRenderer.goTo` had no path to display anything when
      `currentContents` was still null, which is always true on first mount. Fixed by
      displaying the section itself first when there's no CFI to jump to directly. Also
      caught and fixed the real crash from 2026-09-04 stays fixed
      (`GlobalWorkerOptions.workerSrc`)._
- [x] **A2.** ⚠️ Highlights are **shared between the two modes**, not duplicated — both
      resolve the same `Locator` against the same `resource_text`. A highlight made in
      reflow appears in native and back.
      _Acceptance: highlight in reflow, switch to native, and the mark is on the right words
      of the right page — and vice versa._
      _Done — verified live 2026-09-05 against a fresh PDF import (post-migration-44).
      reflow→native confirmed pixel-precise (sampled rendered pixel colours: white before
      the highlighted word, the fill's exact RGB starting exactly at the target word,
      nothing before it). native→reflow confirmed at the data level (highlight persists
      with the right spineIndex/offset/length and `cfi: null`); the DOM paint step
      couldn't be independently confirmed under headless Playwright, but that's an
      environment characteristic, not a regression — a long-standing EPUB with real
      highlights (Alice in Wonderland) shows the identical "no `<svg>` mark visible"
      symptom, so it isn't specific to PDF or to a null CFI. Three real bugs found and
      fixed live during this verification, none catchable by the existing unit tests
      (see NOTES.md 2026-09-05 entry): (1) `PdfRenderer`'s mark/tint/search-mark painting
      applied its fill to the whole-page wrapper `div` instead of each per-rect box, so
      every mark tinted the entire page instead of the matched text; (2) `buildTextLayer`
      skipped DOM nodes for empty-`str` text items that `textOfItems` still counted
      (their `hasEOL` newline), desyncing the DOM's character offsets from the ones a
      highlight is matched against — highlights landed ~20 characters into their own
      quote; (3) the client defaulted a PDF selection's missing CFI to `""` instead of
      `null`, which the server's `cfi: string().min(1).nullable()` schema rejects — every
      highlight created in native mode was silently failing to save (400, swallowed)._

#### B. Chrome parity

- [ ] **B1.** Threads, notes, tags, the ask flow, Define, the glossary and the Digest all
      work in native mode with no format-specific branch — they act on highlights, which are
      already format-neutral after M40 §B.
      _Code done, left unchecked. Falls out of the renderer union (`rendererRef` is now
      `EpubRenderer | PdfRenderer`) with zero format branches in `ReaderView` — these
      features only ever touched `highlights` state and the shared interface. Not
      independently live-verified (needs the same fresh import as A2)._
- [x] **B2.** The find bar over native: text search against `resource_text` with
      text-layer rect painting.
      _Done — verified live 2026-09-05 (same session as A2). Searching a fresh PDF's
      native pane found the correct total hit count across the book and painted correct,
      correctly-sized rects for a hit purely from page text alongside a second hit that
      was a highlight matched by containment (the find bar surfaces both kinds by
      design) — confirms `getRenderedSectionText`/`paintSearchMarks` inherited the same
      offset-sync fix A2 needed._
- [ ] **B3.** Audio sentence-follow tinting re-expressed over text-layer rects.
      _Code done, left unchecked. `PdfRenderer.setTint`/`isLocatorVisible` implemented;
      the audio-follow effect already called these generically. Not live-verified (needs
      a running TTS engine, same caveat M40 §A's own Verify flagged for the EPUB path)._
- [ ] **B4.** ⚠️ The M20/M27 page fold does **not** apply to fixed pages and must not be
      faked. `capabilities.pageFold = false` hides it; page turn is plain page-to-page.
      _Done. `usePageTurnAnimation`'s `resolveRenderer()` ladder now checks
      `pageFoldEnabled` (= `capabilities.pageFold`) first, forcing "slide" regardless of
      the reader's own curl/slide preference — previously nothing stopped a curl being
      requested under a capability profile that says it doesn't apply. Verified live: the
      native pane's page turns showed no fold chrome, drag surface, or turn-zone
      vignettes throughout every native-mode check above._

#### C. Zoom and navigation

- [x] **C1.** Fit-width / fit-page / free zoom, and page navigation that keeps the reading
      position in sync with the same path reflow uses — reading, listening and both modes
      must never lose each other's place.
      _Done — see PDF.md §7.6 and NOTES.md's 2026-09-06 entry. Adaptive 1-page/2-page
      spread driven by the PDF's own page geometry (`pdfLayout.ts`'s `shouldShowSpread`,
      not a fixed breakpoint like EPUB's), fit-width/fit-page/free zoom controls, and a
      real virtualized continuous-scroll mode that engages automatically once the reader
      zooms past the active fit scale (and disengages automatically the other direction
      too — zooming back down, or the pane growing back wide enough). Arrow-key paging
      steps by 2 pages in a spread, 1 otherwise, and just scrolls in continuous mode —
      all through the same renderer-agnostic `next()`/`prev()` the chrome already called
      unchanged. Verified live: 2-up spread at a wide pane, 1-up at a narrow one, zoom-in
      engaging continuous scroll (confirmed a real scrollable multi-page container, not
      just a wider single page), zoom-out snapping back to the identical spread,
      arrow-key stepping by 2 in a spread (confirmed via the progress readout and a
      genuinely different page's content), and a highlight repainting at the correct,
      proportionally-rescaled position after zooming. No persistence (a settled scope
      call this milestone) — resets to fit-width every time, cheap since a reflow⇄native
      switch already destroys and reconstructs the renderer._

#### D. The scan preview

- [ ] **D1.** A `text_layer = 0` resource opens in native mode with
      `capabilities.textSelection = false`: pages, navigation, zoom, and nothing else. The
      preview is not a special case — it is the native pane with one capability off.
- [ ] **D2.** The strip states why the LLM controls are absent rather than disabling them
      silently.
      _Acceptance: a scanned PDF opens, pages turn, zoom works, and no control is shown that
      cannot act._

---

### M42 — Corrective PDF work: section boundaries, tables, hierarchy, and native-pane polish

Scoped 2026-09-07, from the operator reading two real PDFs already in the library — the
first "real gate" M39 §A8 itself flagged as still owed — and reporting several problems.
**Binding spec: `docs/marginalia/PDF.md` §3.5 (amended), §4 (amended), §7.5, §7.6.**
Investigation and root causes: `docs/marginalia/NOTES.md` "M39 — the real gate, finally —
2026-09-07". Three forked decisions (tables rasterize like equations; hierarchy changes
the spine, not just the TOC; the toolbar-resize bug rides along despite not being
PDF-specific) are recorded in `docs/decisions.md` 2026-09-07 and are binding here — do not
re-litigate them mid-implementation. Depends on M39–M41.

**Why it exists:** every finding below came from running the actual extractor against
real PDFs already sitting in the operator's library, not a synthetic fixture — exactly the
gap M39 §A8's own acceptance note predicted ("more likely to surface extraction failures a
synthetic fixture wouldn't think to construct"). §A is a **blocking gate**, same
philosophy as M39 §A: fixing §B/§C/§D on top of still-broken section boundaries hides the
problem behind a differently-shaped picture of the same wrong page.

⚠️ **§A is a blocking gate.** Do not start §B or §C until §A's own re-run of the two real
fixtures below reads clean.

#### A. Section-boundary correctness

Both bugs are already fully root-caused with exact line references in NOTES.md — this
section is fixing what's already found, not re-diagnosing it.

- [x] **A1.** Cap `detectHeadingBoundaries`'s consecutive-heading-line coalescing
      (`sections.ts`), added in M39 §B to merge a two-line wrapped *title* and found live
      to have no bound on how much it can absorb. Confirmed on a real PDF: a page set
      entirely in a legitimately different (larger) body size than the document's single
      global modal size had every one of its ~30 lines misread as heading-qualifying, and
      the coalescing loop swallowed the whole page into one section title.
      ⚠️ `HEADING_MAX_CHARS` is checked per *line* today, never against the coalesced
      run's total — that alone lets an unbounded run through. Bound the run itself (a
      title reasonably wraps 2–3 lines, not thirty), and reconsider `modalBodyFontSize`
      being a single number across the *whole* document — a real document can legitimately
      have more than one body size across different page types (dense prose vs. a
      bulleted/tabular page), which is the actual trigger here.
- [x] **A2.** Fix `dedupeAndSort`'s silent drop of colliding outline boundaries
      (`sections.ts`). Confirmed on a real PDF: four distinct, correctly-nested outline
      entries (`1`, `1.1`, `1.2`, `1.2.1`) resolved to the *identical* `(pageIndex,
      blockIndex)` — a real LaTeX/hyperref destination quirk, not a parsing bug — and
      exact-match dedup dropped three of them, so the one surviving section (titled
      "1. Introduction") actually started mid-sentence inside real §1.2.1's content while
      real §1/§1.1/§1.2 content was stranded in the *previous* section instead.
      ⚠️ The fix must not regress the case dedup exists for — an outline entry and a
      detected heading legitimately agreeing on the same position. A collision between
      two *different* outline entries is not that case and must never make either one
      vanish; disambiguate them (e.g. a secondary per-page detected-heading search to
      break the tie) rather than dropping one.
- [x] **A3.** Title metadata fallback (`extract.ts:237`). A `Info.Title` that's present
      but empty-after-trim or matches an obvious placeholder (`"Title:"`, `"Untitled"`, …)
      falls back to the first detected heading/section title, the same way the resource
      already degrades gracefully when metadata is absent rather than merely blank.
- [x] **A4. GATE.** Re-run the extractor's own diagnostic output (not a fresh synthetic
      fixture — the two real PDFs already in `LIBRARY_DIR` from this investigation) after
      A1–A3 land, and read it, matching M39 §A8's own method.
      _Acceptance: the Engineers Australia doc's competency-list section title is a normal
      heading, not a multi-hundred-character run-on; the paper's "1. Introduction" section
      starts with its real opening sentence, not mid-1.2.1; record the result in NOTES.md
      whether or not it passes, per M39 §A8's own convention._
      ⚠️ These are the operator's own real files, not a committed fixture corpus — this
      gate is a manual read-the-output step (as M39 §A8 itself was against its synthetic
      fixtures), not a new automated regression test against real copyrighted PDFs. Worth
      a design call before this task starts on whether a redacted/trimmed derivative of
      either file could safely become a committed regression fixture — not assumed here.

#### B. Table structure

Per PDF.md §3.5's amendment (2026-09-07): rasterize, matching equations. Not a new
representation — making detection and exclusion actually work.

- [x] **B1.** Make table-region detection positive, not just caption-regex-shaped. Today
      only `figures.ts`'s `Table\s*\d+` caption match fires; there is no identification of
      the table's own row/cell text, so a genuine data table still leaves its (garbled —
      see A-adjacent `groupLines` splicing) row text in `resource_text` *alongside* an
      often-spurious rasterized region. Identify the table's actual text lines (the block
      span between its caption and the next non-table content) and treat them the way an
      equation band's lines are already treated.
- [x] **B2.** ⚠️ **Exclude the identified table's row/cell lines from `resource_text`
      entirely**, mirroring §3.4/§3.5's existing rule verbatim: nothing but the caption
      enters the text substrate for a rasterized table. This is the one line that actually
      fixes "no table is rendered or correctly embedded" — B1 alone (better detection)
      does nothing if the row text still leaks through.
- [x] **B3.** Tests against the real gate's own tables (the Engineers Australia PDF has
      three). _Acceptance: each table renders as one clean rasterized image with its
      caption as ordinary surrounding text — no bare caption-only section, no bare
      header-row-only section, no garbled cross-cell text anywhere in `resource_text`._

#### C. Heading hierarchy — subsections roll into their parent chapter

Per PDF.md §4's amendment (2026-09-07). The spine itself changes shape, not just the TOC's
presentation — decisions.md 2026-09-07 records why the safer TOC-only option was declined.

- [x] **C1.** Thread outline depth through instead of discarding it. `extractOutline`
      (`extract.ts`) currently flattens `getOutline()`'s real tree (each node's `items`)
      into one document-order array with no depth field — carry depth from the tree walk.
- [x] **C2.** For the detected-headings fallback (rung 2, no outline present): derive
      depth from the heading text's own numbering — `^\d+\.?\s` is depth 1, `^\d+\.\d+` is
      depth 2, `^\d+\.\d+\.\d+` is depth 3, and so on. An unnumbered heading (a paper's
      bare "Abstract"/"Conclusion") stays depth 1, ungrouped — unchanged from today.
- [x] **C3.** Only a depth-1 boundary starts a new `PdfSection`/`resource_text` row. A
      depth-2+ heading's line stays exactly where it already sits in its parent section's
      block stream — still a real heading in the reading flow, just not a spine break.
      ⚠️ **Guard against a whole-document depth-2+ outline** (every entry nested under one
      nominal root, no real depth-1 siblings) collapsing to a single section — fall back to
      PDF.md §4's existing "one section under 40 pages" rung rather than trusting a
      possibly-degenerate depth signal into producing zero depth-1 boundaries.
- [x] **C4.** A depth-2+ heading stays independently reachable from `ChapterNav`'s TOC
      popover (`TocEntry.depth` already renders indent — confirmed in `ChapterNav.tsx`),
      via an **in-section scroll/jump target**, not a spine index — there is no longer a
      separate `href` for it. This is new plumbing, not something C1–C3 produce for free.
- [x] **C5.** Note plainly in the acceptance note (not a code change): a freshly re-imported
      PDF now produces a different, smaller section count than before this milestone.
      Already-imported PDFs are untouched (decision 5, immutable-on-import) — this is
      expected, not a regression, and should not be mistaken for one.

_Acceptance for C: re-run the real gate; the paper's flat 49 sections collapse to
roughly its true depth-1 chapter count, with every depth-2+ subsection still independently
reachable from the TOC._

#### D. Native pane polish

Draft acceptance criteria from NOTES.md's "Proposed acceptance criteria" section,
confirmed against this milestone's scoping — additive on top of M41 §C1/§D, not a
redesign of either.

- [ ] **D1.** ⚠️ **Live-verified 2026-09-08 (M43 §0.1, NOTES.md) — fails, a new bug found
      doing the verification, not the pre-existing "unwatched" state this box was in.** A
      single small Ctrl+wheel tick away from a legible 2-up spread's own fit scale pops the
      zoom from 110% to 219% instead of interpolating to ~120% — `relayout()`'s `pagesAcross`
      recomputation and its own snap-back check run in the same pass, so the snap-back
      compares the small zoom target against a just-doubled (single-page) fit scale and
      resets to it. Root cause and exact lines in NOTES.md's "M43 §0.1" entry. Continuous,
      smoothly-interpolated zoom (drag/scroll/pinch) replacing today's fixed `ZOOM_STEP`
      clicks is otherwise present; the zoom↔continuous-scroll threshold crossing (PDF.md
      §7.6) is exactly where this pop happens, so "no visible pop/flicker at the crossover"
      does not hold yet. ⚠️ Fix this as part of M43 §D's rewrite of this same
      `pagesAcross`/`nextAdvance` region, not as a separate patch to logic §D is about to
      replace.
- [x] **D2.** A plain 2D directional slide on page turn, replacing today's instant swap.
      ⚠️ Must not reintroduce the M20/M27 3D fold — `capabilities.pageFold` stays `false`
      for native; a slide is not a fold. Respects reduced motion (decision 14).
      Live-verified 2026-09-08 (M43 §0.1, NOTES.md): a real outgoing/incoming slide visible
      mid-transition, settles clean, no fold chrome.
- [x] **D3.** Zoomed-out background reads as a continuation of the page (plain white, or
      the page's own background) rather than `--color-bg`'s cream/paper reader tone, when
      the rendered page is smaller than the pane in either axis.
      ⚠️ Native pane only — the reflow/EPUB pane's `--color-bg` is a deliberate choice
      (decision 12) for reflowed *text* and must not change.
      Live-verified 2026-09-08 (M43 §0.1, NOTES.md): `.stageNativePane` reads
      `rgb(255,255,255)` around a zoomed-out single page, not the cream reader tone.
- [x] **D4.** No more reserved side padding around the native page at fit-width than a
      drop-shadow/edge needs. `margins: false` already hides the margin *control*
      (M40 §D1) — this extends it to the page container itself. Measure the current CSS
      inset before changing it; not yet confirmed as broken.
      Live-verified 2026-09-08 (M43 §0.1, NOTES.md): ~9px symmetric edge inset at
      fit-width, both spread and single-page — a shadow inset, not a dead gutter.

_Acceptance for D: zoom feels continuous under drag/pinch with no discrete jumps [still
open — D1 above, live-verified 2026-09-08 to pop at the spread→continuous crossing rather
than interpolate smoothly]; a page turn animates a slide with no fold chrome [met]; zooming
out below fit-scale on a portrait page shows no visible color seam [met]; fit-width leaves
no dead reserved gutter beside the page [met]._

#### E. Reader-chrome fix: toolbar stays fixed under a pane-only resize

⚠️ **Not PDF-specific** — `useReaderStripLayout.ts` is shared reader chrome, used by EPUB
too. Bundled into M42 anyway per decisions.md 2026-09-07, since it surfaced from this PDF
testing session. Verify the fix doesn't regress EPUB's reading strip.

- [x] **E1.** ⚠️ **Confirmed live in code, not a hypothesis**: `useReaderStripLayout`
      decides stacked/unstacked from a `ResizeObserver` on the strip's own container
      (`containerRef`), sized to the reading *pane* — so opening a sibling panel
      (`ThreadPanel`, the margin rail), which narrows the pane without touching the
      tab/window, already restacks/rescales the strip today. Distinguish "the pane
      narrowed because the tab/window did" (should still restack — today's correct
      behaviour) from "the pane narrowed because a sibling panel opened" (should not move
      the strip at all) — likely needs a second measurement of the tab/viewport width
      alongside the existing pane-container observer, restacking only when that one also
      shrank.
      _Acceptance: opening/closing a side panel never moves, rescales, or restacks the
      reader strip or foot in either EPUB or native PDF mode; narrowing the actual
      tab/window still restacks exactly as it does today._
      Live-verified 2026-09-08 (M43 §0.1, NOTES.md): opening a highlight's floating
      thread/annotation editor left the strip's own container at a pixel-identical `top`;
      narrowing the real browser viewport still restacked it into two rows. Exercised via
      the floating thread editor rather than `MarginRail` specifically — see NOTES.md for
      that caveat.

---

### M43 — Native-pane fidelity and reflow quality (Acrobat-parity, part 2)

Scoped 2026-09-08, from the operator's own live pass against the native pane and the
generated-EPUB reflow output. **Binding spec: `docs/marginalia/PDF.md` §3.4 (amended),
§3.5 (amended), §7.5, §7.6 (amended).** Two forked decisions (equation representation;
the native pane's default navigation model) are recorded in `docs/decisions.md`
2026-09-08 and are binding here — do not re-litigate them mid-implementation. Depends on
M41–M42.

**Why it exists, and how it relates to M42 §D/E1:** this is the same live operator pass
`docs/marginalia/NOTES.md`'s "Proposed acceptance criteria — native PDF viewer,
Acrobat-parity pass" (2026-09-07) was drafted from, and the same pass M42 §D1–D4/E1
(code-complete that date, checkboxes deliberately left unchecked pending exactly this)
were waiting on. **§0 below is not optional preamble** — several of the operator's
complaints here (zoom smoothness, the page-turn feel) may already be fixed by that
unverified code, and treating them as fresh scope risks reimplementing what already
exists. Everything else here (§A–§F) is genuinely new: highlight-painting fidelity, a
persistent selection pill, canvas resolution, a zoom-popup stacking bug, a fit-mode UI
change, a navigation-model change, and two reflow-quality gaps — none of which M42 §D/E
touched.

#### 0. Close out M42 §D1–D4/E1's own open verification first

- [x] **0.1.** Run M42 §D1–D4 and §E1 live against a real PDF, per their own NOTES.md
      "implemented, code-verified; live browser check still owed" entry (2026-09-07).
      Check off whichever of those boxes actually pass. For any that don't, or that pass
      but still show a version of what the operator reported below (in particular §C1/§C2
      here, which overlap D1's "continuous zoom" and D2's "page slide" criteria), open a
      precisely-described follow-up under the relevant §A–§F item rather than assuming
      M42's own code is either fully sufficient or fully absent.
      Done 2026-09-08 (NOTES.md "M43 §0.1"): D2/D3/D4/E1 checked off above, live-verified.
      D1 stays unchecked — found a real zoom-jump bug at the exact spread→continuous-scroll
      crossing (not a pre-existing-and-now-confirmed-fine state), root-caused, not fixed
      here (belongs to M43 §D's rewrite of the same code, per that box's own note). §C1/§C2
      confirmed **not** fixed by D1/D2 — distinct, still-open UI issues, not overlapping the
      zoom-jump bug found doing this check.

#### A. Highlight painting in the native pane — continuous, gap-free, and dismissable

- [x] **A1.** ⚠️ Highlights render as one box per `Range.getClientRects()` entry with no
      merging (`PdfRenderer.ts`'s `paintRangeInto`, ~line 202). pdf.js's text layer places
      each text item — often a single word or run, sometimes a lone punctuation glyph —
      as its own absolutely-positioned span, so a highlight crossing a span boundary gets
      one box per span; adjoining boxes rarely abut to the sub-pixel, leaving a hairline
      unhighlighted gap between them (most visible over narrow glyphs — commas, brackets,
      the operator's own screenshot), and wherever pdf.js's text layer emits overlapping
      spans (kerning/script correction), two boxes' semi-transparent fills stack into a
      visibly darker seam ("doubly thick"). `EpubRenderer`'s marks-pane (CFI-keyed SVG,
      built for continuous prose) doesn't have this problem but isn't reusable here
      (PDF.md §7.5 already rules that out) — read it anyway for the "one continuous run
      per line" shape this needs and doesn't have.
      Fix: in `paintRangeInto`, merge client rects that share a line (y-overlap within the
      tolerance PDF.md §3.3 already uses for line detection) into one box spanning from
      the leftmost rect's left edge to the rightmost rect's right edge — one box per
      visual line the range touches, not one per text-layer span. A rect whose y doesn't
      overlap the current run starts a new line/box.
      _Acceptance: highlighting a run of text that crosses several text-layer spans (a
      sentence containing commas/brackets) paints one continuous band per line with no
      visible gap or doubled-opacity seam at any span boundary; a highlight spanning two
      lines shows exactly two boxes, each ending at that line's own text extent — not the
      container's full width._
      Done 2026-09-08: `paintRangeInto` now merges client rects via a new
      `mergeRectsIntoLines` helper (y-overlap against the running line's own bounds,
      tolerance = half the smaller rect's height — the client-rect-geometry analogue of
      §3.3's line test, since there's no PDF-extraction "median line height" available
      client-side). New unit test constructs synthetic multi-span client rects (two spans
      sharing a line with a sub-pixel gap, one on a second line) and asserts exactly two
      merged boxes with the correct union extents. All 18 `PdfRenderer.test.ts` tests pass;
      `tsc -b` clean.
      ⚠️ **Corrective, found live 2026-09-08 (operator report against the real "Spatiotemporal
      Composability" PDF): the merged boxes were still "going far over the line" — overrunning
      the real glyphs, not just failing to merge.** Root cause was upstream of `paintRangeInto`
      entirely: `buildTextLayer`'s spans (~line 1544) set no `fontFamily` and applied no
      horizontal scale correction, so each span laid out at the *browser's* default-font
      advance width for `item.str` — which routinely differs from the PDF's own embedded-font
      width, especially on justified body text — and `paintRangeInto` paints straight from
      those spans' `getClientRects()`. The file's own prior comment ("not pixel-perfect glyph
      spacing, which doesn't matter yet for a surface nothing renders to a screen") predicted
      exactly this once a visible feature started depending on that geometry.
      Fix: `buildTextLayer` now applies the same scale-x correction `pdfjs-dist`'s own
      `TextLayer#layout` uses — measure the span's natural width via a canvas
      `ctx.measureText` (a lazily-created, module-shared "measure-only" canvas, `null` on
      jsdom exactly like `renderPageInto`'s own raster-context fallback) and apply
      `transform: scaleX(expected / measured)`, where `expected = item.width *
      Math.hypot(viewport.transform[0], viewport.transform[1])` — the *viewport's* zoom scale,
      deliberately not the item's own combined transform, which would double-count the
      font-matrix scale already baked into `item.width`. New `PdfRenderer.test.ts` case stubs
      the measure canvas's `getContext` (marked via a `data-marginalia-measure-canvas`
      attribute so the page's own raster canvas is untouched) and asserts a finite,
      non-degenerate `scaleX` is applied. Live-verified (Playwright/Chromium against the real
      PDF, zoomed to 400%): highlight bands now end exactly at the last highlighted glyph on
      every line, including the two lines from the operator's own screenshot.
- [x] **A2.** ⚠️ The selection pill (`AskPill`) never dismisses on a click away from the
      selection in the native pane. Root cause, confirmed by reading the code: `ReaderView`
      wires `handleContentClick` — the only function that calls `setPendingSelection(null)`,
      which is what hides the pill — exclusively inside `if (activeRenderer instanceof
      EpubRenderer)` (~line 2719), attached per rendered section to that section's own
      iframe document via `onSectionRendered`. A `PdfRenderer` instance gets no equivalent
      listener at all. `PdfRenderer.handleSelection` (~line 1402) can't fill the gap either:
      it early-returns on a collapsed selection (`if (range.collapsed) return;`), so a
      click that collapses the Range fires nothing on that path by design — this is M41
      §A1's "named-extras kept off the shared interface" choice working as intended, just
      with no substitute wired up for what `handleContentClick` did on the EPUB side.
      Fix: give the native pane's page container the same "a click that isn't on a mark or
      a link clears the pending selection" behaviour — e.g. `PdfRenderer` emits a
      `"deselected"` event on a container click when the live selection is empty/collapsed
      (same shape `handleContentClick` already produces), or `ReaderView` attaches an
      equivalent listener directly to the native container. Check `pendingSelection`'s
      other consumers (M35 §G4's link-quote mode; the kind-dot/submit paths) before
      changing its lifecycle — those must keep working unchanged.
      _Acceptance: select text in the native pane so `AskPill` appears; click anywhere in
      the pane that isn't the pill or an existing mark — the pill closes, matching reflow
      mode's existing behaviour._
      Done 2026-09-08: took the named-extra path (`PdfRenderer.onDeselected`, same shape as
      `onLayoutChanged`) rather than a `ReaderView`-side listener, since only this file's
      own DOM can classify "on a mark" (`MARK_CLASS`). `handleContainerClick` skips a link
      or a mark, and skips a live (non-collapsed) selection — mirrors `handleContentClick`'s
      own guards. `ReaderView`'s PDF branch subscribes and calls the same
      `setPendingSelection(null)` every other call site already uses, so §G4/kind-dot/submit
      consumers are unchanged. New unit test (`PdfRenderer.test.ts`) covers: a live selection
      doesn't dismiss; a click that collapses it does; a click on a painted mark doesn't
      (leaves `markClicked` alone). Also watched live (Playwright/Chromium against the real
      PDF, outside M43 §0.1's own scoped pass): selected a run of body text, `AskPill`
      appeared, clicked away in blank page space — the pill closed exactly as reflow mode's
      does.
- [x] **A3.** ⚠️ Found live 2026-09-08, same operator pass as A1's corrective above, not
      previously scoped: clicking an *existing* highlight in the native pane did nothing — no
      annotation panel opened, unlike reflow mode's identical gesture. Root cause: `paintOneMark`
      inserted the mark's own div (`pointer-events: none` on the wrapper, `auto` on each painted
      line box — see `paintRangeInto`) via `pageDiv.insertBefore(el, mount.textLayerDiv)`, i.e.
      *before* the text layer in DOM order. `textLayerDiv` is `inset: 0` over the whole page and
      (needed for drag-selection) `pointer-events: auto` by default with no explicit z-index, so
      being later in the DOM it always won the browser's hit-test first — the mark's own click
      listener (`markClicked`) could never fire for a click squarely on a highlight, regardless
      of `ReaderView`'s generic `on("markClicked", …)` wiring (shared with `EpubRenderer`, and
      already correct) ever seeing it.
      Fix: the mark is now appended *after* `textLayerDiv` (`mount.pageDiv.appendChild(el)`) —
      stacked on top the same way `EpubRenderer`'s marks-pane SVG sits above its iframe. Purely a
      hit-testing fix: `textLayerDiv`'s spans are `color: transparent`, so nothing paints from it
      either way, and the mark's multiply/screen blend (`markStyleForKind`) still composites
      against the raster `canvas`, which stays earlier in the DOM (and therefore behind the mark)
      regardless of where the text layer sits — the glyphs stay exactly as visible through the
      tint as before.
      While fixing this, the operator also asked that the highlight whose annotation panel is
      open read as more pronounced while it's open — "to show we're looking at that highlight
      whilst we are looking at the annotation" — with the standing rule restated explicitly:
      text must stay legible on top of it, never opaque. Added `setActiveHighlight(id | null)` to
      the `ResourceRenderer` interface (both `PdfRenderer` and `EpubRenderer`): baked into the
      *resting* style via a new `active` parameter on `markStyleForKind` (boosts fill-opacity to
      the same `hoverFillOpacity` strength M16's hover-pop already defined, still blended — never
      a second, ad hoc DOM mutation like the hover boost, because an open panel can outlive a
      page turn/relocation, same reason `kind`/`hidden` are baked in rather than poked
      imperatively) rather than a one-off mutation. `ReaderView` calls it from a `useEffect` keyed
      on `expandedThread?.highlightId`, and again at renderer-mount time (for the "switched render
      mode while a panel was already open" case, where a fresh renderer instance starts with no
      active id of its own and the effect's dependency hasn't changed).
      _Acceptance: clicking an existing highlight in the native pane opens its annotation panel,
      matching reflow mode; while a panel is open, its highlight reads visibly more intense than
      its resting wash and than other highlights on the page, in both the native pane and reflow
      mode; the underlying text stays fully legible through it; closing the panel returns the
      mark to its resting wash._
      Done 2026-09-08: new tests in `PdfRenderer.test.ts` (DOM order — the mark is stacked after
      the text layer; `setActiveHighlight` lifts and restores `fill-opacity`) and
      `highlightKinds.test.ts` (`markStyleForKind`'s `active` flag: same fill/blend, boosted
      opacity, hidden still wins over active). Live-verified (Playwright/Chromium): in the native
      pane, clicking the operator's own "establishing spatial composability…" highlight opened its
      panel and the mark visibly brightened; in EPUB (Kafka on the Shore), clicking a highlight's
      SVG rect boosted its `fill-opacity` from `0.22` to `0.95` and pressing Escape (closing the
      panel) returned it to `0.22` — text legible throughout, no console errors introduced (the
      two 404s seen are pre-existing/unrelated — a missing cover image and the jobs-events SSE
      endpoint).

#### B. Page-rendering resolution

- [x] **B1.** ⚠️ The native pane's canvas renders soft/pixelated next to a native OS PDF
      viewer at the same size. Root cause, confirmed by reading the code:
      `PdfRenderer.ts`'s `renderPageInto` (~line 1187–1202) sizes the canvas's *backing
      store* 1:1 with `page.getViewport({ scale }).width/height` — CSS pixels — and never
      multiplies by `window.devicePixelRatio`. On any HiDPI/Retina display the browser
      then stretches a 1×-resolution raster to fill a 2×-or-3×-density CSS box, which is
      exactly the blur the operator sees relative to macOS Preview rendering at the
      display's real pixel density. (This is a distinct, separate path from
      `rasterize.ts`'s server-side `RASTER_SCALE = 2` used for reflow's embedded figures,
      §F below — the interactive native pane renders straight through `page.render()` in
      the browser with no DPR awareness of its own today.)
      Fix: size the canvas backing store to `viewport.width/height × devicePixelRatio`,
      keep the CSS `width`/`height` at the unscaled viewport size, and scale the 2D
      context accordingly (`ctx.scale(dpr, dpr)`, or an equivalent DPR-scaled viewport
      passed to `page.render`) — whichever keeps `buildTextLayer`'s coordinate math (which
      must stay keyed to the *unscaled* viewport, same as mark-painting's rect geometry)
      unchanged.
      ⚠️ Cost: DPR-2/DPR-3 renders 4×/9× the pixels per page — check this doesn't visibly
      regress continuous-scroll performance (§7.6, several pages mounted at once) with
      several real PDFs, and cap the multiplier (e.g. `Math.min(devicePixelRatio, 2.5)`)
      rather than trusting an unbounded reported value.
      _Acceptance: the same PDF page open in the native pane and in a native OS viewer at
      a matched zoom show no visible softness/pixelation difference in body text at normal
      reading distance, on a HiDPI display._
      Done 2026-09-08: `renderPageInto` sizes the canvas *backing store* to
      `viewport.width/height × min(devicePixelRatio, 2.5)`, keeps `pageDiv`'s (and the
      canvas's own CSS) box at the unscaled `viewport` size, and renders through a second
      `page.getViewport({ scale: scale * dpr })` at DPR≠1 — pdf.js's own render call then
      fills exactly that many real pixels with no separate `ctx.scale()` needed.
      `buildTextLayer` and every downstream rect-geometry consumer (mark painting,
      selection) keep reading the original, unscaled `viewport`, untouched, per the task's
      own instruction. New `PdfRenderer.test.ts` case mounts at `devicePixelRatio` 1/2/4 and
      asserts the CSS width is identical across all three while the backing store scales
      1×/2×/2.5× (the cap holding at 4). Live-verified (Playwright/Chromium, real
      `deviceScaleFactor` 1/2/3 — not just a jsdom mock of the property): backing-store
      pixel dimensions came back 553/1106/1383 for a 553px-CSS-wide page (1×, 2×, and the
      2.5×-capped 3× case), CSS width identical at all three, no console errors, and a
      screenshot at 2× shows crisp text with highlight alignment unaffected.
      ⚠️ **Corrective, found live 2026-09-08 (operator report against the real app): the
      default, non-zoomed view now showed only a small top-left fraction of the page,
      magnified by roughly the DPR multiplier.** Root cause was `<canvas>` being a
      *replaced* element: `position: absolute; inset: 0` (no explicit CSS width/height)
      stretches a plain `<div>` to fill its containing block, but a replaced element with
      over-constrained insets keeps its *intrinsic* size (its `width`/`height` content
      attributes — the backing store) instead, letting an inset go slack. Before this task,
      backing-store size and desired CSS size were the same number, so this never showed;
      once DPR scaling made them diverge, the canvas rendered at its full backing-store size
      in CSS pixels, cropped by `pageDiv`'s smaller box. Confirmed with an isolated
      Playwright repro (two bare `<canvas>`s, one styled only `inset:0`, one also given
      explicit CSS width/height) before touching the real file — full root-cause writeup and
      repro numbers in NOTES.md "M43 §B1 corrective + §C1".
      Fix: `renderPageInto` now also sets `canvas.style.width`/`canvas.style.height`
      explicitly to the unscaled `viewport` size. Extended the existing §B1 DPR unit test to
      assert the canvas's own inline CSS size, not just `pageDiv`'s and the backing store's
      (the previous test's blind spot — it never would have caught this). Live-verified
      (Playwright, real `deviceScaleFactor: 2`, real PDF): canvas backing store 1306×1847,
      canvas CSS box 653×924 matching `pageDiv`, full spread visible, crisp text.

#### C. Zoom chrome

- [x] **C1.** The zoom-percentage control's popup renders beneath the reader strip's tab
      cluster instead of above the reading pane (operator screenshot). Not yet
      root-caused — no stacking-context read done this session. Candidate cause: a
      missing/lower `z-index` on the zoom popup relative to a sibling element that opens
      its own stacking context in `ReaderView.module.css`'s reader-strip cluster (several
      `z-index` values already exist there for other floating chrome — `AskPill`,
      `ThreadPanel` — worth checking whether the popup reuses one of those or has none).
      Diagnostic: inspect the popup's actual computed `z-index`/stacking context against
      the tab cluster's in devtools before changing anything. Fallback if the clean fix
      resists: give the popup an explicit `z-index` above the strip's own, matching
      whatever pattern the existing floating-chrome elements already use.
      _Acceptance: opening the zoom popup at any pane width shows it fully above the tab
      cluster and the reading pane, never clipped or hidden beneath either._
      Done 2026-09-08: live devtools/Playwright read found a different root cause than the
      candidate above — z-index was never the problem on the paths checked. `SliderDial`'s
      `placement` prop defaults to `"below"` (grows the popup *down* from its trigger); the
      reading-progress footer slider a few lines above `zoomSlider` in `ReaderView.tsx`
      already passes `dialPlacement="above"` for exactly this reason (its own CSS comment:
      a bottom-docked trigger "grows the dial upward instead, or it renders off-screen").
      `zoomSlider` — shared by the fullscreen pebble and the windowed footer, both
      bottom-docked — never got that prop, so its popup rendered entirely below the
      viewport's bottom edge, invisible. Fix: added `dialPlacement="above"` to `zoomSlider`.
      Live-verified (Playwright, both the windowed footer and the fullscreen pebble, real
      PDF): dragging the slider now shows "132% · Release to set · Esc to cancel" floating
      above the trigger, fully over the reading pane. Full writeup in NOTES.md "M43 §B1
      corrective + §C1".
- [x] **C2.** Replace the two separate fit-width/fit-page `IconButton`s
      (`ReaderView.tsx`, ~4547–4562) with a single toggle that cycles fit-single-page →
      fit-two-page-spread → (stays there; further zoom is free via the slider/pinch/drag,
      not part of the cycle) → back to fit-single-page on a third press.
      ⚠️ This doesn't map onto the existing `pdfZoom.mode` type
      (`"fit-width" | "fit-page" | "free"`, `pdfLayout.ts`'s `FitMode`) unchanged — today's
      `"fit-page"` already means "one page fits both axes," not "two pages fit
      edge-to-edge," and the 2-up-fit state the operator wants isn't a named mode today,
      only an automatic `pagesAcross` layout decision (`shouldShowSpread`) applied at
      whichever scale is active. Needs a new explicit fit-spread mode (or an equivalent
      state), not just new UI wired over the existing two — decide the type shape before
      wiring the button, don't bolt a third UI state onto a two-state enum.
      _Acceptance: pressing the toggle once fits one page edge-to-edge on both axes;
      pressing again — only reachable when the pane is wide enough for a legible spread,
      same test `MIN_SPREAD_SCALE` already applies — fits two pages edge-to-edge; from
      either state the zoom slider/pinch/drag still free-zooms away from the fit scale
      exactly as today._
      Done 2026-09-08: `fit-width` retired outright rather than kept as a hidden third
      state — nothing reachable from the chrome asked for a width-only scale any more, and
      both remaining states (`FitMode = "fit-page" | "fit-spread"`, `pdfLayout.ts`) fit
      **both** axes; `pagesAcross` is the only thing that still differs between them.
      `computeFitScale` dropped its `fitMode` parameter entirely (the two states' scale
      formula was already identical) rather than gaining a third branch. `PdfRenderer`'s
      `pagesAcross`/`spread` derivation now gates on the explicit toggle
      (`this.fitMode === "fit-spread"`) *and* `shouldShowSpread`, not on container width
      alone — `"fit-spread"` resolves to 1-up at a width too narrow for a legible spread
      (PDF.md §7.6's capability-profile table already documented this fallback shape,
      just never had a caller that could reach it on purpose). One `IconButton` replaces
      both old ones at both call sites (fullscreen pebble, windowed footer), cycling via
      `setZoomMode(pdfZoom?.mode === "fit-spread" ? "fit-page" : "fit-spread")`; new
      `FitLayoutIcon` (`icons.tsx`) swaps a one-rectangle glyph for a two-rectangle one on
      the same `spread` boolean prop pattern `ScrollModeIcon`/`RenderModeIcon` already use.
      `ResourceRenderer.setZoomMode`'s shared-interface type and `EpubRenderer`'s no-op
      stub updated to match; `getZoomMode()`'s return type follows.
      Tests: `pdfLayout.test.ts` rewritten for the mode-less `computeFitScale`;
      `PdfRenderer.test.ts`'s zoom/layout and continuous-zoom describe blocks rewritten for
      the explicit-toggle model (a `"fit-spread"` mode legible at the mocked container
      width, not container width alone, is what produces the paginated capability now) —
      see §D below for the default-advance half of that rewrite, since the two landed
      together. Live-verified (Playwright/Chromium, the real "Spatiotemporal
      Composability" PDF): toggle button reads "Fit two-page spread" by default (i.e.
      currently single); clicking it flips the label to "Fit single page" and the reading
      pane visibly shows two full pages (15/16) fit edge-to-edge on both axes; clicking
      again returns to single and to continuous scroll (confirmed by a real `overflow:
      auto` host with `scrollHeight` ≫ `clientHeight` reappearing). No console errors
      beyond two pre-existing, unrelated 404s (missing cover image, jobs-events SSE).
- [x] **C3.** Whenever part of a page doesn't fit the reading pane — i.e. the pane is
      zoomed past its own fit scale — the pane scrolls on both axes: vertically to move
      through the page and on into the next/previous one, horizontally to reach a line
      that doesn't fit the pane's width.
      _Acceptance: zoomed in far enough that a line's right edge is cut off, a horizontal
      scroll (wheel/trackpad/scrollbar) reaches it; scrolling vertically at that zoom moves
      down the page and across the page boundary into the next one; back at or below the
      fit scale, no scrolling is needed or offered — the whole page already fits._
      Done 2026-09-08: already satisfied by M41 §C1's existing derived-state model, no code
      change needed. `relayout()` sets `capabilities.advance = "scroll"` exactly when
      `userScale !== null` (zoomed past fit scale), and in that state
      `rebuildContinuousColumn` lays every page into a `scrollHost` styled
      `overflow: auto`. Pages use `margin: 0 auto 16px`, which — CSS's own
      over-constrained-auto-margins rule — collapses to `0` (left-aligned, overflowing
      right) rather than clipping once a page's zoomed width exceeds the host's, so
      horizontal scroll falls out of the same mechanism vertical cross-page scroll already
      used. Live-verified (Playwright, real PDF zoomed to 337%): `scrollHost.scrollWidth`
      (2006px) exceeds `clientWidth` (806px) and `scrollHeight` (262427px, the whole
      document) exceeds `clientHeight` (635px); a horizontal wheel scroll revealed a
      cut-off line's right edge, and a vertical wheel scroll advanced the book-percent
      readout into further content. Full writeup in NOTES.md "M43 §B1 corrective + §C1".

#### D. Navigation model — scroll by default, page-fit as the one paginated state

Per PDF.md §7.6's amendment (2026-09-08); decisions.md that date records why this is
scoped to the native pane only and does not reopen decision 17c's "pagination won" for
EPUB.

- [x] **D1.** `PdfRenderer`'s `capabilities.advance` defaults to `"scroll"` at mount,
      replacing today's derived-from-zoom-comparison logic as the *default* — continuous
      scroll is now the native pane's baseline reading mode, not a state only reached by
      zooming past the fit scale.
- [x] **D2.** The one exception: when `shouldShowSpread` reports a legible 2-up spread at
      the active fit-mode's own scale (the state C2 above makes explicitly reachable),
      the pane is paginated instead — `advance` reports `"image"` for exactly that state,
      same as today's spread behaviour.
      ⚠️ Leaving that state — narrowing the pane, zooming past its own fit scale, explicit
      navigation past the visible spread — drops back to `"scroll"` automatically, the
      same direction-agnostic snap `§7.6`'s existing threshold logic already gets right
      for the old model; don't regress that half while inverting the default.
- [x] **D3.** A scroll input (wheel, trackpad, touch drag) received while in the D2
      paginated state turns the page — a spread-to-spread slide (§D2 of M42, the page-turn
      slide, if that's landed; otherwise the plainest directional transition available) —
      rather than moving a scroll position that doesn't exist in that state.
      _Acceptance for D: opening a PDF at a narrow-to-medium pane width scrolls
      continuously by default, no explicit action needed; widening the pane (or the PDF's
      own page geometry) until two pages legibly fit edge-to-edge switches to paginated
      spread automatically, and scrolling in that state turns the page instead of moving
      a scroll position; narrowing back below the spread threshold returns to continuous
      scroll. EPUB's own reflow/`flow: "scrolled-doc"` behaviour is unchanged by any of
      this._
      Done 2026-09-08 (landed together with §C2 above — one `relayout()` rewrite covers
      both). `capabilities`'s class-field default flipped from `advance: "image"` to
      `"scroll"` (D1's literal instruction, visible before the first real `relayout()`
      resolves). `relayout()`'s derivation: `paginated = containerWidth <= 0 ||
      (userScale === null && fitMode === "fit-spread" && legibleSpread)`, `advance =
      paginated ? "image" : "scroll"` — leaving any one of the three conditions (zooming
      in, narrowing the pane, switching the toggle back to `fit-page`) snaps back to
      scroll automatically, since it's recomputed fresh on every `relayout()` call
      (resize, zoom, toggle) exactly like the pre-M43 zoom-only derivation was. ⚠️
      **`containerWidth <= 0` (not yet laid out — every jsdom test, and a real container
      before its first paint) is a forced exception, kept paginated rather than defaulting
      to scroll**: there is no scroll host to build without a real width to lay it out
      against, and dozens of existing tests call `next()`/`prev()`/`goTo()` against an
      unmocked (zero-width) container assuming the old safe single-page state — found
      live via a `scrollHost?.scrollBy is not a function` crash (jsdom has no
      `Element.scrollBy`) before adding this back. A real container reports its real width
      once `ResizeObserver` fires and `relayout()` re-runs, at which point D1/D2's real
      default takes over.
      **D3** (the wheel handler): a non-Ctrl/Cmd wheel event while `capabilities.advance
      === "image"` calls `next()`/`prev()` (by `deltaY` sign) instead of the zoom path —
      the plain-directional-transition fallback the task explicitly allowed, not the M42
      slide: routing through `ReaderView`'s `turnPage`/`PageSlide` machinery from inside
      `PdfRenderer`'s own low-level wheel handler would need a new named-extra event
      round-trip for comparatively little payoff on a surface pdf.js already redraws a
      fresh raster for on every page change. Gated by `WHEEL_TURN_THRESHOLD` (4, so a
      trackpad's near-zero touch-down tick doesn't turn a page nobody meant to move) and a
      `WHEEL_TURN_COOLDOWN_MS` (500) lockout so a fast trackpad swipe's many wheel events
      turn one page, not several. Touch-drag panning is **not implemented** — the file has
      no `touchstart`/`touchmove` handling at all (desktop trackpads fire `wheel`, which
      *is* handled; a genuine touchscreen swipe is a gap this task didn't add and didn't
      close either).
      Tests: `PdfRenderer.test.ts`'s zoom/layout describe block gained a "defaults to
      scroll" case and a "fit-spread resolves to 1-up below the legible width" case; the
      continuous-zoom block's snap-back/preview/wheel-passthrough tests were rewritten
      around the new default (several previously asserted `capabilities.advance ===
      "image"` at container sizes that are legible for a spread under the *old*
      auto-derived model — now correctly `"scroll"`, since nothing selected `fit-spread`);
      two new cases cover the wheel-turn threshold/cooldown/direction. `tsc -b` clean, all
      556 web tests pass. Live-verified (Playwright/Chromium, real PDF, same session as
      §C2): the default view is a real scrolling column (`scrollHost.scrollHeight`
      69092 ≫ `clientHeight` 735); selecting fit-spread at a wide viewport replaces it with
      a static two-page spread (pages 15/16, both fit edge-to-edge); a wheel scroll over
      the pane in that state turned the page (15/16 → 17/18) rather than doing nothing (no
      scrollable area existed to move).

#### E. Reflow — equations render as typeset math, not a flat raster

Per PDF.md §3.4's amendment (2026-09-08); decisions.md that date records why the OCR'd
LaTeX stays out of `resource_text` regardless of this change.

- [ ] **E1.** ⛔ **Blocked at its own input, found 2026-09-09 — see NOTES.md "M43 §E1" and
      decisions.md 2026-09-09.** Spike: evaluate a local math-OCR model (decision 9's
      local-first posture — e.g. an open-source LaTeX-OCR model runnable in-process or via
      a local sidecar, matching the "local-first, no cloud TTS/OCR dependency" pattern
      Kokoro already set) against `detectEquationBands`'s (`equations.ts`) existing
      rasterized bands from a real PDF with genuine display equations. Report
      accuracy/failure modes on multi-line and matrix equations specifically —
      decisions.md's stated risk — before committing to wiring it in.
      ⚠️ Not yet a build task until E1 reports back; don't wire this into `generateEpub.ts`
      on the assumption it'll work well enough.
      **Found, not fixed:** ran the real pipeline (`extractPdf`) against "A Programming
      Paradigm for Spatiotemporal Composability" — the one PDF already in the library with
      genuine display equations (pages 15–18, (16)–(24), including a multi-line
      `match`/`Maybe` construct). **Zero equation blocks came back** — every equation line
      in this document sits at glyph-fragment density ≤ 1.0 in a single font, because this
      PDF typesets math as Unicode math-alphanumeric text (𝑔, 𝛾, 𝜑, ℑ, 𝖬𝖺𝗒𝖻𝖾) rather than
      the many-tiny-glyph-fragments-across-several-fonts encoding `isEquationLine`'s
      `density > 2.5` / `fonts >= 3` heuristic was tuned against. There is no rasterized
      band anywhere in this document for a math-OCR spike to run against. Put to the
      operator (three options: fix the detector, hand-roll crops bypassing it, or report
      only) — **decided: report only**, no OCR model installed or evaluated this session.
      Widening `isEquationLine` to also catch this real, non-hypothetical encoding is a
      distinct, unscoped finding, not decided or started here.
      ⚠️ **Continued 2026-09-09 (second pass, same day) — widened, spiked for real,
      still not wired in; see NOTES.md "M43 §E1" (second entry) and decisions.md
      2026-09-09 (even later).** Operator pre-authorized both forks left open above.
      `isEquationLine` widened: a line ending in its own right-aligned number
      (`/\(\d+\)\s*$/`) whose text is >15% math-only Unicode (Mathematical Alphanumeric
      Symbols, Letterlike Symbols, Arrows, Mathematical Operators) is now also an
      equation band. A first cut (density alone, no number required) was tried and
      discarded — it rasterized 267 bands on the real PDF, almost all inline math inside
      ordinary prose sentences (this paper's formal-definition style is itself
      Unicode-math-dense throughout), which is exactly what this section's "inline math
      is out of scope" already forbids. The equation number turned out to be the one
      signal specific enough to mean "display equation." Real result: **51 equation
      bands**, monotonically numbered (1)–(63) with expected gaps, no false positives
      found on inspection. `equations.test.ts` gained cases built from this document's
      own repro'd lines. PDF.md §3.4 amended.
      With real input finally available, spiked two local math-OCR models through
      `@huggingface/transformers` (Kokoro's own seam, AUDIO.md — no new runtime
      dependency): `onnx-community/TexTeller-ONNX` (no `preprocessor_config.json` at
      all — confirmed via the HF API's file listing, not just the web UI) and
      `breezedeus/pix2text-mfr` (TrOCR architecture, has a proper preprocessor config,
      but ships `decoder_model.onnx` where transformers.js's `Vision2Seq` loader
      hard-codes `decoder_model_merged.onnx` with no override — read in
      `node_modules/@huggingface/transformers/dist/transformers.js`'s own
      `constructSessions` call). A local rename workaround (copying the plain decoder
      file into the expected slot, loading with `local_files_only`) ran without error
      and produced degenerate repeating-token garbage, not real LaTeX — confidently
      wrong, not visibly broken, exactly the risk decisions.md 2026-09-08 flagged.
      **Decided: stop here, report the packaging gap, don't hand-roll the ONNX Runtime
      IO contract this session.** §E1/§E2/§E3 stay unchecked; the rasterized PNG (§F1's
      raster bump makes it sharper) is the real, shipped equation representation for now.
- [ ] **E2.** On a successful OCR above whatever confidence bar E1's findings justify,
      embed the result as typeset math (KaTeX or MathJax — pick whichever E1's spike finds
      renders more reliably offline) in the generated EPUB in place of the flat PNG.
      ⚠️ **`resource_text` gets nothing for the equation either way** — same as today,
      per PDF.md §3.4's unchanged rule; this task only swaps the *visual* embed.
- [ ] **E3.** On low OCR confidence, an OCR error, or a render failure, fall back to
      today's rasterized-PNG path automatically and silently (no broken math, no visible
      error state) — matching the "degrades, never fails" rule `PdfRenderer.ts`'s own
      rasterization comment already states for a different code path.
      _Acceptance for E: a real PDF with several display equations (including at least one
      multi-line/matrix one) shows crisp typeset math in the reflow pane where OCR
      succeeded and an unchanged, correctly-placed PNG anywhere it didn't — no equation
      renders as broken markup or a blank gap; `resource_text` for the affected sections
      is byte-identical to what M39/M42's existing extraction already produces._

#### F. Reflow — figure resolution

Per PDF.md §3.5's amendment (2026-09-08).

- [x] **F1.** Bump `rasterize.ts`'s `RASTER_SCALE` constant (currently a fixed `2`) —
      tuned originally for legibility at the extractor's own default render, not against a
      HiDPI reading surface, and newly visible as soft next to the native pane once B1
      lands there. A fixed higher scale (e.g. 3–4×) is still the right shape — no need for
      per-viewer DPR-awareness server-side, since the PNG is generated once at import and
      read by every viewer/device that opens the book afterward.
      _Acceptance: re-run against a figure-heavy real PDF (the Engineers Australia doc
      already used for M42's own gate has several); confirm the size/import-time cost
      (larger generated EPUBs) stays acceptable, and that a figure at the new scale reads
      visibly sharper than today's 2× on a HiDPI display._
      Done 2026-09-09: bumped to a fixed `4`. The Engineers Australia doc isn't in the
      current library to re-run against; used the one real PDF that is ("A Programming
      Paradigm for Spatiotemporal Composability"), which by this point in the session has
      51 equation crops (§E's widening) plus its 1 figure and 1 table to measure against —
      more raster surface than that doc had at the session's start. Extraction time
      5.8s→13.0s, generated reflow EPUB 613KB→1.28MB, both acceptable for an import-time
      job on 92 pages. Visual check (saved crops, viewed directly): equation glyphs and
      the one figure's ruled line read visibly crisper at normal reading zoom, no
      placement/alignment regression. `tsc -b` clean; all 586 server tests pass.
      ⚠️ Owed to the operator, not run this session: the real "Spatiotemporal
      Composability" resource was extracted under `EXTRACTOR_VERSION` 4; this task and
      §E's widening both change extraction output, so the version is bumped to 5.
      Re-importing it and running `pnpm --filter server reanchor <oldId> <newId>` is an
      explicit operator action (decision 5) — deliberately not triggered against the live
      library from this session.

#### G. Reflow — equation crop fidelity and coverage, corrective

Scoped 2026-09-10, from the operator's own live sign-off pass against the real
"Spatiotemporal Composability" PDF and the generated-EPUB reflow output — the same pass
that closed §0–§F above and that this milestone was waiting on before it could close.
Binding: `docs/marginalia/PDF.md` §3.4 (amended that date). Orthogonal to §E's OCR
question — nothing here changes whether math renders as PNG or typeset; it's about the
PNG path's own fidelity and coverage, the thing that's actually shipping.

- [x] **G1.** ⚠️ Equation crops read too narrow/too short — piecewise functions (1.5–1.8×
      taller than what was captured) and equations with sub/superscripts get cut off.
      Root cause: `detectEquationBands`'s crop rect was a bare union of the band's own
      text-item boxes with zero padding, and band growth stopped at the first line that
      failed the per-line density/number test — a piecewise function's case-row lines
      (ordinary density, between two genuinely dense lines) broke the run early,
      truncating the crop to only the dense lines actually captured.
      Fix: `equations.ts`'s new `paddedBoundingBox` pads the raw union by a fraction of
      the band's own tallest item (`VERTICAL_PAD_FRACTION`/`HORIZONTAL_PAD_FRACTION`),
      clamped to the page — needs `pageWidth`/`pageHeight` threaded into
      `detectEquationBands`, matching `detectFigureRegions`'s existing signature. Band
      growth now tolerates up to `PIECEWISE_MAX_GAP_LINES` (3) consecutive
      non-qualifying lines before concluding the band ended, then trims back to the last
      genuinely qualifying line — the same tolerant-run shape `tables.ts`'s
      `MAX_NONQUALIFYING_RUN` already uses for a table's wrapped column-1 labels.
      _Acceptance: a synthetic piecewise-function fixture (dense line, two ordinary-density
      case rows, dense closing line) yields one band spanning all four lines, not just the
      dense ones; a crop's padded box strictly exceeds the raw item union on every edge,
      clamped to the page._
      Done 2026-09-10: new `equations.test.ts` cases cover both — the padding assertion
      and the piecewise-widening case, plus a negative case confirming an unrelated
      paragraph five lines later is *not* swept in (the gap-tolerance window has a real
      edge). All existing equation tests updated for the new `(lines, pageWidth,
      pageHeight)` signature; `blocks.ts`/`extract.ts` call sites updated to match.
- [x] **G2.** ⚠️ Not all equations are captured — eqn (38),
      `reach(i) := ⋂{S | i ∈ S ∧ ∀i′ ∈ S, γ ∈ Γ. …}`, rendered as flat garbled text.
      Root cause: the equation's number sat on its own short trailing line (garbled
      prime/quote-mark artifacts plus `(38)`), separate from the equation's own text line
      — so neither line passed `isEquationLine`: the body line had no trailing number of
      its own, and the runt number-line's `mathGlyphFraction` was ~0 (primes/digits/parens
      aren't math-Unicode). Separately, found reading the same fixture: plain-block Greek
      (`Γ`, `σ`, …, U+0370–U+03FF) wasn't in `MATH_UNICODE_RANGES` at all — only *styled*
      Unicode-math-alphanumeric Greek counted, understating density on any line using
      ordinary Greek letters.
      Fix: a `RUNT_NUMBER_LINE` pattern (leading punctuation/artifact glyphs plus `(NN)`)
      — a line matching it right after a math-dense line with no number of its own counts
      as carrying *that* line's number, and gets absorbed into the band so it doesn't leak
      into `resource_text`. Added the Greek/Coptic block to `MATH_UNICODE_RANGES`; safe
      because the trailing-number requirement (2026-09-09's own reasoning) stays the
      false-positive guard regardless of what widens the density fraction.
      _Acceptance: a math-dense line with no number, followed by a runt `′′′′ (38)`-style
      line, yields one band covering both; a plain-Greek-heavy line with its own trailing
      number, which only clears density once Greek counts, is detected; a genuine
      unrelated numbered line following ordinary prose is not absorbed._
      Done 2026-09-10: covered in the same `equations.test.ts` pass as G1.
- [x] **G3.** Lemmas/corollaries — long, math-dense passages with no equation number —
      are hard to follow as flat text and should also rasterize, but only past a real
      length+density bar; a wordy paragraph that merely names a variable stays text.
      New `detectMathDenseBlocks` (`equations.ts`, PDF.md §3.4): a second pass over
      whatever `detectEquationBands` didn't already claim, walking contiguous
      paragraph-bounded runs (same gap-ratio rule `lines.ts`'s own paragraph splitter
      uses) and rasterizing a run whose combined length clears `MATH_BLOCK_MIN_CHARS`
      (150) **and** combined math-glyph density clears `MATH_BLOCK_DENSITY_THRESHOLD`
      (0.3 — roughly double the equation rule's 0.15, since there's no number here to
      bound false positives) exactly like an equation band: same padded crop, same
      "nothing enters `resource_text`" rule. Wired into `blocks.ts` (merged into the same
      `equationAt`/`skipUntil` bookkeeping equation bands already use — no new `PdfBlock`
      kind) and `extract.ts` (a second rasterize pass, `mathBlockImages`).
      _Acceptance: a long math/Greek-symbol-dense paragraph with no equation number is
      captured as one block; a long wordy paragraph naming a variable once or twice is
      not; a math-dense paragraph under the char-count floor is not; a run already
      claimed by an equation band is skipped._
      Done 2026-09-10: `equations.test.ts`'s new `detectMathDenseBlocks` describe block
      covers all four cases. `tsc -b` clean; all 600 server tests pass (`blocks.test.ts`,
      `extract.test.ts` — the latter exercises the real fixture PDF through the whole
      pipeline end to end — both green with the new wiring).
      ⚠️ **Not live-verified against the real "Spatiotemporal Composability" PDF this
      session** — that resource was extracted under `EXTRACTOR_VERSION` 5; §G/§H/§I
      together bump it to 6 (`pdf/version.ts`), and re-importing plus
      `pnpm --filter server reanchor <oldId> <newId>` stays the operator's own explicit
      action (decision 5), same as F1's own precedent. What *was* checked live: the dev
      server (already running, hot-reloaded these changes mid-session) kept serving the
      existing library — including that resource's unaffected old rows — without error.

#### H. Reflow — figure/diagram capture for labeled vector regions

Scoped 2026-09-10, same operator pass as §G above. Binding: PDF.md §3.5 (amended that
date).

- [x] **H1.** A component-lifecycle state diagram (vector boxes/arrows, with its own text
      labels — "L-Iter", "L-Begin L-Finish", "Inactive L-Divert Active", "O-Remove", …)
      wasn't rendered at all — its caption ("Figure 1 | The component lifecycle…") stayed
      as a text line, but the diagram itself never became an image; the labels instead got
      swept into ordinary paragraph reconstruction, producing a flat, disconnected list of
      the label text.
      Root cause: despite PDF.md §3.5's "rectangle containing no text items" phrasing,
      `detectFigureRegions` only ever measured the y-gap to the single line immediately
      adjacent to the caption — never a whole-region scan. A diagram's own labels are
      ordinary `PdfLine`s at the diagram's positions, so the gap to the nearest one is
      small, the region never cleared `MIN_AREA_FRACTION`, and it was silently dropped —
      diagram and all.
      Fix: `figures.ts`'s `sweepLabels` walks outward from the caption, away from the
      body-text side, absorbing short (`LABEL_MAX_CHARS`, 30 chars), label-shaped lines up
      to `FIGURE_MAX_REGION_FRACTION` (0.4) of the page — stopping at the first line that
      reads as real body prose, or at that cap. `FigureRegion` gained `startIndex`/
      `endIndex` (mirroring `TableRegion`'s own shape from M42 exactly), so the swept
      label lines are excluded from `resource_text` in `blocks.ts` (a new `figureRowSkip`
      set, alongside the existing `tableRowSkip`) once they're captured into the image
      instead. A genuinely blank region (nothing to sweep) is unaffected —
      `startIndex === endIndex`, today's pre-existing shape.
      ⚠️ **Real vector-graphics detection (pdf.js's operator list, tracking the CTM to
      find drawn-path bounding boxes) was considered and declined** — real new-subsystem
      work for uncertain payoff, against this same arc's own M43 §E1 precedent (a smaller
      OCR spike declined on an equivalent cost/benefit call). The sparse-text heuristic
      here is honestly a heuristic, not a positive "this is a diagram" signal.
      _Acceptance: a caption with several short label lines in its blank region is
      detected, with those lines' indices in `startIndex..endIndex`; a genuinely blank
      region is unaffected; ordinary body prose adjacent to a caption (long sentences, no
      real gap) is never swept in as if it were labels._
      Done 2026-09-10: `figures.test.ts`'s new "labeled diagram regions" describe block
      covers all three cases, reproducing the real diagram's own label shapes. `tsc -b`
      clean; all 600 server tests pass. Same live-verification note as G3 above — owed to
      a real re-import under `EXTRACTOR_VERSION` 6, an explicit operator action.

#### I. Native pane — spread zoom headroom before dropping to continuous scroll

Scoped 2026-09-10, from the operator's own live pass against the native PDF viewer's zoom
chrome. Binding: PDF.md §7.6 (amended that date).

- [x] **I1.** ⚠️ Zooming a two-page spread jumped to single-page continuous scroll far too
      soon — one tap of zoom-in, ~100% (an artefact of that page's own aspect ratio, not a
      real threshold), with no headroom at all. This is the exact bug M43 §0.1 had already
      found and root-caused, left for this rewrite: *"found a real zoom-jump bug at the
      exact spread→continuous-scroll crossing... belongs to M43 §D's rewrite of the same
      code."*
      Root cause, confirmed reading `PdfRenderer.ts`: `paginated`/`pagesAcross` both keyed
      off `this.userScale === null` verbatim — any zoom-in at all flipped `userScale`
      non-null, instantly dropping `pagesAcross` to 1 and `advance` to `"scroll"`.
      Fix: new `SPREAD_ZOOM_HEADROOM` (1.25, `pdfLayout.ts` — the operator asked for
      "another 20–30%"). `relayout()`'s `pagesAcross`/`paginated` derivation now stays 2-up
      while `userScale` sits at or below the spread's own fit scale × the headroom,
      computed against the *spread's* fit scale specifically (hoisted so it's available
      before `pagesAcross` itself is decided). The paginated wrapper's scroll host gains
      `overflow: auto` (a fixed-size host wrapping the flex row, same idiom the
      continuous-scroll `scrollHost` already used) so a spread zoomed within headroom that
      no longer fits edge-to-edge scrolls horizontally — the operator explicitly accepted
      this ("that's okay"). ⚠️ The snap-back check (nulls `userScale` once it drifts back
      to at-or-below the active fit scale) had to be guarded the same way: while the
      spread is still eligible, it compares against the *spread's* fit scale even once
      `pagesAcross` has already fallen to 1 (a narrow container) — otherwise the moment
      `pagesAcross` flips to 1 mid-zoom, the check would compare against the much larger
      1-up fit scale and snap `userScale` straight back to null, defeating the headroom
      with a jarring value-jump at the exact boundary this task exists to smooth.
      A small "switched to one-page scroll" notice (`ReaderView.tsx`, anchored at the zoom
      slider — "near the zoom window" per the operator's own ask, not the screen-wide
      `Toast`) fires exactly on that transition edge: the previous `onLayoutChanged` tick
      read `"fit-spread"` (at rest) and this one reads `"free"` (mid-zoom) with `advance`
      now `"scroll"` — a signature that only an actual zoom gesture produces, never an
      explicit fit-mode toggle click (always lands on a named mode, never `"free"`) or a
      resize (leaves `userScale`/mode untouched). Auto-dismisses after 3s.
      _Acceptance: a legible spread holds 2-up through `SPREAD_ZOOM_HEADROOM`'s own range;
      the discrete zoom-in ladder (one `ZOOM_STEP` tick, 1.2×, stays within the 1.25×
      headroom; a second tick, 1.44×, clears it and drops to scroll); zooming back out
      returns to the spread; the notice appears on the zoom-caused transition and not on
      an explicit toggle or a resize._
      Done 2026-09-10: `PdfRenderer.test.ts`'s zoom/layout describe block rewritten for
      the headroom (one tick stays paginated, a second drops, zooming out returns in two
      steps — the real fit scale for this fixture/container pair turned out to make a
      single zoom-out land inside the headroom rather than exactly back at fit, which the
      test now asserts as its own step rather than assuming). `tsc -b` clean; all 557 web
      tests pass. ⚠️ **Not live-verified in a real browser this session** — no display, no
      Playwright available in this environment (checked: not installed as a project
      dependency). The zoom-headroom state machine itself is exercised end-to-end against
      the real fixture PDF via real `pdfjs-dist` parsing (jsdom's own canvas-2D gap only
      skips the actual rasterization, not the layout/capability logic this task changed)
      — but the operator's own eyes on the real feel, and the notice's placement/timing in
      a real viewport, are owed.

#### J. Native pane — smoother zoom

Scoped 2026-09-10, same operator pass as §I: *"currently it renders slow (choppy) after
scrubbing zoom/pinching in."* Binding: PDF.md §7.6 (amended that date, no contract
change — this is a performance fix within the existing continuous-zoom concept, M41
§C1).

- [x] **J1.** `applyZoomPreview`'s CSS-transform live preview — what's supposed to make a
      zoom gesture visibly interpolate before the debounced real re-render lands — only
      ever had a node to scale in the rare paginated-spread state (`paginatedWrapperEl`);
      in the now-default continuous scroll (M43 §D) it was a documented no-op, so a
      drag/pinch/slider-scrub showed nothing at all for the full `ZOOM_COMMIT_DEBOUNCE_MS`
      (120ms), then jumped once — the proximate cause of "choppy."
      Fix: when there's no single paginated wrapper, `applyZoomPreview` now scales each
      *currently mounted* page's own div in place, around its own center — deliberately
      not a whole-column transform, which would need to compensate `scrollHost`'s
      `scrollTop` to keep the reader's position visually anchored (real geometry work this
      method doesn't have the gesture state to do safely). Accepted trade-off, same shape
      the paginated preview's own "blurrier at large factors" one already is: a scaled
      page's placeholder siblings don't resize to match until the real re-render lands, so
      there's a brief visual mismatch against neighbours during a fast zoom — preferred
      over showing nothing at all.
      _Acceptance: a mounted page's own div carries a live `scale(...)` transform
      immediately on `setZoomScale`, before the debounce settles, in continuous-scroll
      mode exactly as the paginated wrapper already did in its own state._
      Done 2026-09-10: new case in `PdfRenderer.test.ts`'s continuous-zoom describe block
      (the existing preview test only ever covered the paginated branch — this was a real,
      previously-untested gap, not just an untested-but-working path).
- [x] **J2.** A superseded `page.render()` call (e.g. mid zoom-drag, or a page scrolling
      back into view before its prior render finished) was never cancelled —
      `renderTask.cancel()` was never called anywhere in this codebase. pdf.js kept
      rasterizing an already-obsolete frame to completion, wasting CPU/GPU time and,
      because pdf.js serializes renders into a canvas's own 2D context, potentially
      delaying the render that actually mattered.
      Fix: `renderPageInto` now tracks the in-flight `RenderTask` per page index
      (`inFlightRenders`) and calls `.cancel()` on a still-running one before starting a
      new render for that same page; cleaned up in `destroy()` too. A cancelled render's
      rejection (`RenderingCancelledException`) is caught and degrades the same way a
      missing canvas context already does here — no throw past `renderPageInto`, the
      existing `generation` check right below discards the result either way.
      ⚠️ **Not unit-testable in this repo's jsdom environment** — `HTMLCanvasElement
      .getContext` is unimplemented there (confirmed: every `page.render()` call site is
      gated behind `if (ctx)`, and `ctx` is always `null` under jsdom, which is why the
      existing test suite never exercises real rasterization at all). Verified by reading
      the code against pdf.js's own documented `RenderTask` contract; a real cancellation
      race is owed to a live browser check.
- [x] **J3.** Touch-pinch's `onPinchPreview` called `setZoomScale` (and, after J1, its own
      CSS-transform write) on every raw `touchmove` with no batching — on some devices
      `touchmove` outpaces the display's own refresh rate. Now rAF-batched to "latest
      value wins, at most once per animation frame" (`ReaderView.tsx`), cleared on
      unmount. Left the Ctrl/Cmd+wheel path unbatched, per this task's own scoping note —
      wheel events are lower-frequency and `handleWheel` already composes across rapid
      ticks via `pendingZoomTarget`, so a redundant gate looked like it would cost more to
      verify than it would likely buy.
      _Acceptance for J: a zoom drag/pinch/slider-scrub shows continuous visual feedback
      in continuous-scroll mode (not just the paginated-spread state), a superseded render
      doesn't keep rasterizing after a newer one supersedes it, and a fast pinch doesn't
      call into the renderer more than once per frame._
      Done 2026-09-10: `tsc -b` clean; all 557 web tests pass (26 → 27 in
      `PdfRenderer.test.ts`, J1's new case). ⚠️ **The live "does it actually feel
      instantaneous now" judgment — the whole point of the operator's report — is owed.**
      No display or Playwright in this session's environment; see I1's own note on the
      same gap. J1/J2 are real, root-caused fixes for concretely identified mechanisms
      (a documented no-op path, an uncancelled render), not guesses, but a scrub's *feel*
      is exactly the kind of thing this repo's own discipline (CLAUDE.md: "verify by
      actually driving the app") says to check by hand before calling it done.

#### Verify

- [ ] **Operator sign-off on §G–§J**, on the real app. In particular: re-import the
      "Spatiotemporal Composability" PDF under `EXTRACTOR_VERSION` 6 (§G3/H1's own note)
      and confirm equation (38) now rasterizes, a piecewise equation's crop is no longer
      truncated, and the component-lifecycle diagram renders as an image with its caption
      rather than a flat text list; reanchor existing highlights onto the new resource
      (decision 5) if the sign-off is done against the live library rather than a fresh
      import. In the native pane: confirm a two-page spread holds ~25% further zoom before
      dropping to single-page scroll, with the notice appearing near the zoom control on
      that transition; and judge whether a zoom drag/pinch now feels continuous rather
      than choppy after each ~120ms settle.

---

### M44 — Desktop: the relocatable server (no Electron)

**Binding spec: `docs/marginalia/DESKTOP.md`.** Read §3 before touching `paths.ts` and §3.4
before touching the port; both encode defects that fail silently. Scheduled 2026-09-09 after
the PDF arc (decisions.md). ⚠️ **Start Apple Developer Program enrollment before this milestone, not during it** —
individual identity verification is days-to-weeks of *calendar*, it gates M48 and nothing
before it, and it is free to start months early. **The arc cannot finish faster than
enrollment**, which makes this the highest-leverage scheduling action in it (DESKTOP.md §6).

**Nothing in M44–M48 adds a reader feature.** If a reading-behaviour change looks necessary
to package the app, it is a misdiagnosis — write it to NOTES.md rather than shipping it.

- [x] **`resolveDataDir()`.** `MARGINALIA_DATA_DIR` → OS per-user directory → the legacy
      install-relative path. `paths.ts`'s existing exports become derived; every consumer
      keeps its current name, so nothing outside `paths.ts` changes.
      _Acceptance: the built tree copied to an arbitrary path, with `MARGINALIA_DATA_DIR`
      pointed at an empty directory, boots, creates the data dirs, serves the SPA, imports
      Alice and answers a question._
      **Done.** `resolveOsDataDir()` (darwin → `~/Library/Application Support/marginalia`,
      linux → `$XDG_DATA_HOME`/`~/.local/share/marginalia`) and `resolveDataDir()` in
      `paths.ts`; every existing export (`DATA_DIR`, `LIBRARY_DIR`, `DB_PATH`, `DIGEST_DIR`,
      `MODELS_DIR`, `AUDIO_DIR`) now derives from it, no consumer changed.
      ⚠️ **The priority order has a gate the doc's one-line summary doesn't spell out**,
      needed to keep this safe on every machine already running from source: the OS
      directory only wins once its migration marker exists (see the migration task below);
      until then, an existing `data/` keeps resolving exactly as it does today. Without
      that gate, `resolveDataDir()` would have silently pointed the operator's own `pnpm
      dev` at an empty OS directory the moment this landed — the two-machine dev setup's
      real ~150MB library sits at the legacy path on both machines, and nothing here
      touches it. Verified live: built tree copied to a fresh temp dir, `MARGINALIA_DATA_DIR`
      pointed at another empty temp dir, server booted, created `library/digests/models/
      audio` plus a fresh `marginalia.sqlite` (WAL mode, `-wal`/`-shm` present), served the
      SPA (`GET /` → 200) and imported `fixtures/alice-in-wonderland.epub` via a real
      `POST /api/resources` (200, resource row returned, `.epub` landed under the temp
      `library/`). ⚠️ **"answers a question" was not run** — that needs a configured LLM
      provider credential, which this session did not touch. Tests: `paths.test.ts`.
- [x] **The migration — copy, verify, mark. Never move.** One-time, on a legacy `data/`
      only; the source is left intact and a marker records success, so a failure is
      recoverable by deleting the destination. ⚠️ The `-wal` and `-shm` are **part of the
      database**: move them alongside the `.sqlite`, or checkpoint the WAL first and prove
      it. The operator's live `data/` is ~150MB and is the only real library that exists.
      _Acceptance: a **copy** of the operator's real `data/` migrates, and library,
      highlights, threads and reading positions match the original row-count for row-count._
      **Done as `dataMigration.ts`'s `migrateLegacyDataDir()`**, run explicitly via
      `pnpm --filter server migrate-data-dir` (`cli/migrateDataDir.ts`) — never wired into
      server startup, so a bad copy is only ever discovered by deliberately running it.
      `fs.cpSync(legacy, target, { recursive: true })` carries the `-wal`/`-shm` sidecars
      alongside `marginalia.sqlite` without special-casing them (they're ordinary files
      under the tree); verification is a per-table `COUNT(*)` comparison between the
      legacy and migrated databases (`compareRowCounts`), covering every real user table —
      library, highlights, threads, reading positions and the rest — not just the three
      named in the acceptance line. A non-empty, unmarked target is refused rather than
      merged into. Tests (`dataMigration.test.ts`) cover a real copy including WAL
      sidecars, no-legacy-data, the marker short-circuiting a second call, a refused
      non-empty target, and a forced row-count divergence (via a mocked `fs.cpSync`)
      reported as `verification-failed` with the marker never written.
      ⚠️ **Owed to the operator, not run this session:** migrating a copy of the real
      ~150MB `data/` is the one step this session deliberately did not take — do it with
      `MARGINALIA_DATA_DIR=<scratch dir> pnpm --filter server migrate-data-dir` against a
      **copy** of `data/`, never the original, per the memory note this repo already
      carries about that directory.
- [x] **`resolveResourceDir()`, separate from the data directory**, for `index.ts:79`'s
      `webDist`. App resources and user data go to different places in a bundle; collapsing
      them into one resolver is the mistake this task exists to prevent.
      _Done: `resolveResourceDir()` (`paths.ts`) returns `process.resourcesPath` once
      Electron sets it (M45+), falling back to `WORKSPACE_ROOT` otherwise — identical to
      today's behaviour until then. `index.ts` now builds `webDist` from it instead of
      `WORKSPACE_ROOT` directly. Tests: `paths.test.ts`._
- [x] **`wordnet-db` path resolution behind an asar-aware helper** (`wordnet.ts:286`), so
      M47 has nothing to retrofit. ⚠️ `getDictionary()` catches and returns `null` by
      design, so a broken path leaves Define silently degraded — every test of this must
      assert a real definition came back, never just "no error".
      _Done: `resolveUnpackedPath()` (`paths.ts`) rewrites an `app.asar` path to
      `app.asar.unpacked`, a no-op everywhere else; `wordnet.ts`'s `getDictionary()` now
      resolves `require("wordnet-db").path` through it before opening the dataset.
      `wordnet.test.ts`'s existing fixture (a real definition round-trip, not just
      "no error") still passes unchanged, so the wrapping didn't weaken that guarantee._
- [x] **The port, and the appearance bug freeing it creates.** Prefer 5175, fall back to
      the next free port — **and** move the four `localStorage` UI settings (theme, accent,
      paper tint, desk view mode) into the `settings` table. Both halves: `localStorage` is
      origin-keyed, so a bare ephemeral port makes the app forget its own appearance on
      every launch. DESKTOP.md §7.2 records why a custom `app://` protocol was rejected.
      _Acceptance: launched twice on two different ports, both windows show the operator's
      chosen theme and accent._
      **Done.** `resolvePort()` (`server/src/port.ts`) prefers 5175 and probes upward only
      when it's taken (an explicit `PORT` env var is used as-is, no fallback); verified
      live against this machine's own `pnpm dev` already holding 5175 — the launcher
      correctly landed on 5176 without disturbing it. `uiTheme`/`uiAccent`/
      `uiPaperTintHue`/`uiDeskViewMode` join `Settings` (`UiAppearanceSettingsSchema`,
      shared/src/schemas.ts) and the `settings` table (`server/src/settings/store.ts`),
      `""` meaning unset in every field, same convention as `vaultPath`.
      ⚠️ **A trade-off the acceptance line doesn't spell out**: `localStorage` stays as
      each hook's *instant-paint* cache (read synchronously, same as today) rather than
      being replaced outright, because there is no app-wide settings provider this could
      block first paint on without one. `useTheme`/`useAccent`/`usePaperTint`
      (`web/src/app/`) and `DeskPage`'s existing settings-fetch effect each reconcile
      once per mount against the server via a shared `appearanceSync.ts` (one `GET
      /api/settings` for all three App-level hooks, not three); a write pushes to both.
      Net effect: the common case (port unchanged) is unaffected, a fallback-port launch
      shows the previous appearance for one reconcile round-trip rather than instantly —
      not the zero-flash the acceptance line's phrasing could be read as promising.
      Flagged here rather than silently narrowed. Tests: `port.test.ts`,
      `settings/store.test.ts`, `useTheme.test.ts`, `useAccent.test.ts`,
      `usePaperTint.test.ts`, `deskViewBus.test.ts`.
- [x] **Verify:** build the throwaway launcher from DESKTOP.md §5 (M44's gate) — starts the
      bundled server, opens the default browser. Use it to prove relocatable data, bundled
      assets and port handling end to end. **Do not ship it**; a browser tab fails the
      hand-it-to-a-friend test and Safari does not render what this app is built against.
      **Done: `scripts/launch-preview.mjs`** — spawns `server/dist/index.js`, watches its
      stdout for the "listening on" line, then `open`/`xdg-open`s that URL. Verified live:
      `pnpm build` then `MARGINALIA_DATA_DIR=<temp dir> node scripts/launch-preview.mjs`
      booted against a fresh directory and fell back to port 5176 around this machine's
      own already-running dev server on 5175, without disturbing it — exactly the
      collision-avoidance case §3.4 exists for. The browser-open step itself is untested
      in this session (no display in this environment); the spawn is `detached`+`unref`ed
      so a missing `xdg-open` target fails silently rather than blocking the server.

### M45 — Desktop: the Electron shell

⚠️ **Web/browser parity is not automatic from here through M48, and it's cheap to lose by
accident.** Every task in this milestone and the three after it wraps the same server + SPA
that already runs today in a plain browser (SHIPPING.md's Local and Private rungs) — Electron
is packaging, not a second product (CLAUDE.md settled decision 4: "the product does not
change"). The discipline that keeps that true: an Electron-only capability is **feature-
detected and degraded gracefully** (`process.versions.electron`, `resourcesPath`, a capability
flag passed down — the exact pattern `resolveResourceDir()`/`resolveUnpackedPath()` set in M44,
paths.ts), never an `if (electron) { … } else { … }` branch that changes product behaviour for
a plain browser tab that lacks whatever the branch is checking for. The GPU-software-rendering
check below is the test case built into this milestone: it's a **fourth signal** into
`Scene3D.tsx`'s existing `canRender` gate, alongside `reducedMotion`/`contextLost` — not a new,
independent path — so a plain browser, which never sets it, keeps rendering exactly as it does
today. Treat "still works in a plain browser, unpackaged" as its own acceptance leg on every
task from here through M48, not something checked once at the end. And if a regression here
ever does slip through: that is a bug in the change, not a tradeoff to manage by how it's
committed — fix it forward with a commit that says what broke and for whom, never squashed
silently into the feature commit that caused it.

- [x] **Main process, window, menu.** `BrowserWindow`, single-instance lock, native menu,
      window-state persistence.
      _Done: new `@marginalia/electron` workspace package. `main.ts` holds
      `app.requestSingleInstanceLock()` (a second launch focuses the existing window instead
      of opening a second one — verified live), `menu.ts` builds a plain OS-chrome menu (no
      product features on it), and `windowState.ts` is the pure geometry logic — load/save/
      clamp-to-attached-displays — kept free of any Electron import so it's unit-tested with
      plain fixtures (`windowState.test.ts`, 10 tests) rather than a real window. ⚠️
      **CommonJS, not ESM**, unlike the rest of this workspace: `import { app } from
      "electron"` under `"type": "module"` failed at Electron's own module-linking step
      (`SyntaxError: ... does not provide an export named 'Menu'`) — the published `electron`
      package's CJS shape only gets Electron's real API object through its `require()`
      interception, which doesn't reach named ESM imports the same way. Reverting the package
      to CommonJS (`tsconfig.json`'s `module`/`moduleResolution`, no `"type": "module"`) fixed
      it outright; found and fixed live, not by memory of Electron's docs.
- [x] **Express runs in a `utilityProcess`, not in main.** A `better-sqlite3` ABI fault
      should kill a child the main process can report on, not the window.
      `server/src/startupDiagnosis.ts` already writes the readable instruction — surface it
      in a dialog, do not rewrite it.
      _Done: `serverProcess.ts`'s `startServer()` forks `server/dist/index.js` via
      `utilityProcess.fork()`, watching stdout for the same "listening on
      http://localhost:<port>" line `scripts/launch-preview.mjs` already parses. A
      `ServerStartupError` carries raw stderr — untouched — into `main.ts`'s
      `dialog.showErrorBox`. Verified against a **real** ABI fault (better-sqlite3 built for
      plain Node, run under Electron's own Node ABI): the exact `startupDiagnosis.ts` banner
      came through the child's stderr and rendered in the dialog, unedited. A crash *after* a
      clean start reports the same way rather than leaving a blank window; a `quitting` flag
      set in `before-quit` stops that same handler from firing a spurious crash dialog on an
      ordinary quit (found by re-reading the code, not live — worth another pass before
      shipping).

- [x] **`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.** The renderer
      loads `http://127.0.0.1:<port>/` and all 90 relative `/api` fetches resolve
      unchanged; the job stream is a fetch-stream, not an `EventSource`. **No API base URL,
      no CORS, no preload data bridge** — introducing one "for the desktop build" is the
      anti-goal here.
      _Done: exactly those three `webPreferences`, no preload script at all. `will-navigate`
      and `setWindowOpenHandler` restrict the window to the loopback origin it loaded,
      opening anything else (`shell.openExternal`) rather than following it in-window or
      silently dropping it — a small addition beyond the task list, in the same spirit as
      the three flags rather than a new surface._
- [x] **`cliPath.ts` proven against a real bundle.** A GUI launch *is* the bare-`PATH` case
      (M26's finding, TASKS.md:78); the login-shell fallback becomes the common path. The
      two local providers degrade to a legible "not installed", never an error.
      _Done, on Linux — the Mac leg is still open (see Verify). `serverProcess.ts` forwards
      `main`'s own `process.env` to the child unmodified (deliberately — "fixing" `PATH`
      before the fork would mean the login-shell fallback never actually runs). Proved two
      ways: live, the real Electron `utilityProcess` found `codex`/`claude` on this machine
      exactly as `pnpm dev` does; separately, `findCliBin()` against a `PATH` forced down to
      `/usr/bin:/bin:/usr/sbin:/sbin` (bare-PATH/GUI-launch shape) still resolved both via the
      login-shell strategy. The "not installed" degrade (Accounts' `describeCli`,
      `authFlows.ts`) is M26/M30 code, unchanged here — not re-verified this session beyond
      confirming it's still the code path a miss reaches._
- [x] **Detect software rendering, and feed the gate that already exists.** Chromium falls
      back to **SwiftShader** on a machine with a missing or blacklisted GPU driver and says
      nothing — the shelf and the fold then run at a few frames per second with no error
      anywhere, which is the AppImage's most likely bad first impression.
      `app.getGPUFeatureStatus()` in main answers it; the answer joins `reducedMotion` and
      `contextLost` in `scene3d/Scene3D.tsx:192`'s `canRender`. ⚠️ **Not a fourth
      independent path** — settled decision 14 already requires a deliberate degraded path
      per 3D surface, and that path is built; this is its missing trigger. DESKTOP.md §7.1b
      records why direct Metal and WebGPU were both declined (Chromium already runs your
      WebGL on Metal via ANGLE; there is no acceleration to switch on).
      _Done, with the crossing worked out deliberately: `Scene3D.tsx` is browser code and
      `app.getGPUFeatureStatus()` only exists in Electron's main process, so the signal
      crosses the same way `resolveResourceDir()` already does (DESKTOP.md's own framing for
      this milestone) — an env var (`MARGINALIA_SOFTWARE_RENDERING`) main sets on the forked
      server, which now answers it on the existing `GET /api/health` rather than a new
      endpoint or a preload bridge. `web/src/app/capabilities.ts` fetches it once, the same
      shared-in-flight-promise shape as `appearanceSync.ts`; `Scene3DProvider` folds it into
      `canRender` and into `useScene3DAvailable()`'s context value alongside `contextLost`, so
      it degrades exactly like a lost context rather than a new path. `gpu.ts`'s
      `isSoftwareRendering()` is a pure classification over Chromium's per-feature status
      strings, kept in its own Electron-import-free module so it's unit-tested with fixture
      objects (6 tests, including the real `--disable-gpu` shape) instead of a GPU process;
      `gpuDetect.ts` is the one-line Electron-touching wrapper. Verified live end to end:
      launched with `--disable-gpu`, `GET /api/health` answered
      `{"softwareRendering":true}` — the flag actually crossed the process boundary, not just
      passed in isolation. A plain browser tab never sets the env var, so `/api/health`
      answers `false` there exactly as before this task existed (`Scene3D.test.tsx` gained
      two tests for both ends of this)._
      ⚠️ **Corrected 2026-09-10, after the operator ran this on real hardware.** The version
      above shipped with a real false positive: `isSoftwareRendering()` also checked `opengl`
      and `rasterization`, both of which can legitimately read "off"/"software" on a machine
      with a perfectly good GPU (macOS runs WebGL through ANGLE-on-Metal, so `opengl` is
      disabled regardless of GPU health there; `rasterization` can be software as a
      compositor-tile detail independent of WebGL's own acceleration) — invisible to this
      session because Xvfb has no GPU to be wrong about, so every live test here only ever
      exercised the `--disable-gpu` (true) side, never a real accelerated (false) side.
      Result on the operator's MacBook Air: the Desk/shelf/opening/curl were entirely
      missing, replaced by the 2D fallback, on hardware that should render them. Narrowed to
      `gpu_compositing`/`webgl`/`webgl2` only, with the false-positive case now a named test,
      plus a startup diagnostic line (`gpuDetect.ts`) printing the raw values and which
      signal fired — see NOTES.md's M45 follow-up entry.

      ⚠️ **That correction was necessary but not sufficient — a second issue underneath it,
      found from the diagnostic's own output.** The Mac's `[gpu]` line came back genuinely
      `disabled_software`/`disabled_off` across the board, but `app.getGPUInfo('complete')`
      described a fully valid ANGLE-Metal renderer (the real Apple M5 chip, sane driver
      versions, a real extension list) — not SwiftShader. Chromium's own GPU allowlist
      simply doesn't recognize hardware this new yet, so it blanket-disables acceleration as
      a precaution. `main.ts` now sets `app.commandLine.appendSwitch("ignore-gpu-blocklist")`
      before `app.whenReady()` — decisions.md 2026-09-10 has the full reasoning and the
      tradeoff accepted (this flag can't distinguish "not yet recognized" from "genuinely
      broken," so a driver that's blocklisted for a real reason also gets unblocked; accepted
      because a bad combination still degrades via the existing context-loss recovery rather
      than crashing). Verified live on Linux under Xvfb that `--disable-gpu` still correctly
      reports `softwareRendering: true` with the flag present — it doesn't interfere with a
      genuine software-fallback machine.

      ⚠️ **That flag alone turned out not to be sufficient either — a third layer, found
      from the operator's retest.** `[gpu]` output came back byte-for-byte identical with
      the flag present, which rules out the ordinary hardware blocklist as the actual
      mechanism (the flag exists specifically to override it). Better explanation:
      Chromium declining to trust *any* GPU on a macOS version newer than the build it
      shipped in — not something a command-line flag reaches. `electron` bumped
      `^40.0.0` → `^44.0.0` (decisions.md 2026-09-10's amendment). Verified the bump
      doesn't regress this app: `tsc -b` clean with no code changes, all 22 electron tests
      pass, and a live Linux/Xvfb run got further than any prior attempt — a real renderer
      process created, not just the main process stopping at the server fork.
      **Still unverified against the Mac that found all three findings** — the operator
      needs to pull and retest before this line can be checked off.

      ⚠️ **Resolved 2026-09-11 — none of the three layers above was the actual cause.**
      Two diagnostics cleared the remaining outside theories: no quarantine flag on
      `Electron.app`, and the installed Chrome's Chromium build is five patch numbers
      ahead of Electron 44's bundled one — not a version-cadence gap. Retesting
      `--ignore-gpu-blocklist` and a new `--disable-gpu-sandbox` both reproduced
      byte-for-byte identical `[gpu]` output despite being confirmed applied, which was
      the actual tell: `app.getGPUFeatureStatus()` reads Chromium's *current* negotiated
      state and doesn't wait for negotiation, and with zero `BrowserWindow`s ever created
      (`detectSoftwareRendering()` ran before `createWindow()`, which needs a server port
      the flag itself gates), every call on every attempt was reading a permanent
      pre-negotiation "everything disabled" placeholder — nothing to do with the hardware,
      Chromium's version, or the sandbox. Proven with a controlled repro (a throwaway
      hidden `about:blank` window flips the same read from all-disabled to all-enabled,
      same machine/binary/flags). Fixed with `probeGpuFeatureNegotiation()` in `main.ts` —
      full reasoning in decisions.md 2026-09-11. **Verified live on the Mac that found the
      bug:** rebuilt `pnpm electron`, `[gpu] featureStatus` and `GET /api/health` both
      confirmed acceleration on, and operator screenshots showed the 3D Desk and the
      book-opening page-curl both rendering. This line is checked off — the GPU finding is
      closed. ✅
- [ ] **Verify:** opens the reader, imports an EPUB, highlights, asks a question against a
      pasted API key, publishes to a vault folder, and survives quit-and-relaunch with
      library and highlights intact. On a Mac with `codex` installed via `nvm`, Accounts
      reports it found — **launched from Finder, not from a terminal**. Launched with
      `--disable-gpu` (standing in for a driverless Linux box), it falls back to the 2D/list
      surfaces rather than rendering the shelf in software.
      **Partially verified, on this Linux machine — left open rather than checked off.**
      Proven live, driving the real API a click would call (M44's own verification style,
      since headless): opened via `electron .` under Xvfb against an isolated
      `MARGINALIA_DATA_DIR`; imported `fixtures/alice-in-wonderland.epub` via a real `POST
      /api/resources`; created a highlight via `POST /api/highlights` (anchored — offset/
      length resolved, not null); a second launch against the same `userData` focused nothing
      new (single-instance lock) rather than opening twice; a clean quit and a fresh relaunch
      showed the same library with `highlightCount: 1` intact; `--disable-gpu` produced
      `softwareRendering: true` end to end (previous bullet). ⚠️ **What that leaves open, and
      why it couldn't happen this session:** "asks a question" and "publishes to a vault
      folder" both need a real configured LLM provider (an operator's own API key, not one to
      fabricate here); the Mac-specific legs — `codex` found via `nvm` specifically, and a
      launch **from Finder** rather than a terminal — need a Mac, and this session's machine
      is Linux (`docs/marginalia/*` memory: this project runs on a Mac + a Linux box over
      GitHub). Also found and fixed along the way, not part of the original task list: a
      `better-sqlite3` built for plain Node fails immediately under Electron's own Node ABI
      (expected — DESKTOP.md §2.1 files the permanent, multi-target fix as M47's job); this
      session did a local, temporary rebuild (`@electron/rebuild`) to complete the
      verification above, then rebuilt back to Node's ABI and reran the full test suite
      (`pnpm -r --no-bail test`, 619 + 574 + 16 passing) before finishing, so the operator's
      own `pnpm dev` is exactly as it was.

      **The operator then ran this on their own Mac (2026-09-10) — real results, still left
      open.** Hit the same Electron-ABI `better-sqlite3` fault as a fresh checkout (expected,
      fixed the same way: `@electron/rebuild`); once past it, the Electron shell itself came
      up and single-instance/quit-relaunch behaved. Found the GPU false positive above — the
      fix is unverified on their machine as of this writing. Two things found are **not**
      M44/M45 defects: PDF import failing ("not a readable PDF") traced to their Node being
      20.19.4, short of the `Promise.withResolvers` (Node ≥22) `pdfjs-dist` needs — a Node
      upgrade, not a code fix, and reproduces in the test suite identically. A book opening
      into a blank/unpaginated state until the chapter list is used manually reproduces
      identically in the M44 plain-browser launcher and the M45 Electron shell alike, which
      rules out anything Electron-specific as the cause; filed as its own pre-existing
      finding in NOTES.md, out of M44–M48's scope. Still open for a Mac: "asks a question"
      and "publishes to a vault folder" (need a real provider key), and the Finder-launch/
      `codex`-via-`nvm` leg specifically.

### M46 — Desktop: the long-lived process

The browser has been cleaning up after this app for its whole life; an Electron window that
stays open for a week never reloads. DESKTOP.md §2.3 lists what is *already* bounded — do
not spend this milestone re-bounding the job registry.

- [x] **Write the memory budget first** — idle, reading, listening — into NOTES.md, so the
      tasks below have a target rather than a direction. Anchor it on NOTES.md:2127's
      measured 214MB server RSS plus a *measured* Electron baseline, not a guess. ⚠️ Note
      the framing before optimising (DESKTOP.md §4): Electron's own overhead is ~100–200MB
      across its processes, while the ONNX session is 200–400MB — **the RAM killer is ONNX,
      not Electron**, and it is already paid today; what changes is that it is never
      released. Reaching for Electron flags before doing the idle-unload below is optimising
      the wrong number, and **disabling the sandbox or site isolation to save a process is
      out of bounds** — ~30MB for the security posture M45 gets free.
      _Done — NOTES.md's M46 entry, measured live against the built server (idle, an EPUB
      import, a synthetic ~108MB PDF import), not guessed._
- [x] **`--max-old-space-size` on the `utilityProcess`**, set from that budget, so a runaway
      server heap fails loudly instead of quietly swapping the machine. Test the cap by
      exceeding it; an untested limit is a guess with a number on it.
      _Done, but not as written — testing it by exceeding it (as this bullet itself demands)
      is what caught that `execArgv`'s `--max-old-space-size` does not actually reach the
      utility process's V8 isolate in Electron 40 (verified live under Xvfb: the flag echoes
      on `process.execArgv` but neither `v8.getHeapStatistics().heap_size_limit` nor a second
      flag's observable effect change — see NOTES.md's M46 entry for the full finding). The
      loud-failure requirement is met a different way instead: `serverProcess.ts`'s
      `watchServerMemory()` polls real RSS via `app.getAppMetrics()` and kills the child past
      a budget (`main.ts`'s `SERVER_MAX_RSS_MB`, 1536MB) — also live-verified by exceeding it,
      and arguably the more correct target given DESKTOP.md §4's own framing that ONNX's
      native allocation, outside the JS heap entirely, is the actual risk._
- [x] **LRU the three unbounded GPU texture caches** — `scene3d/spineTexture.ts:51`,
      `useCoverTexture.ts:9`, `useSpinePalette.ts:14`: module-level `Map`s keyed by book
      with no eviction anywhere. ⚠️ **Dropping the `Map` entry is not the fix** — `three`
      textures hold GPU memory released only by `.dispose()`, so an LRU without disposal
      moves the leak to VRAM where it is harder to see. `useSpinePalette` holds plain data
      and needs bounding but not disposal; do not give all three the same treatment.
      _Done: a shared `LruCache` (`scene3d/lruCache.ts`), capacity 120 for all three, with an
      `onEvict` disposal callback for the two texture caches and none for `useSpinePalette`'s
      plain-data one. `lruCache.test.ts` covers the 200-books-over-120-cap scenario this
      bullet itself describes._
- [x] **Idle unload for the Kokoro session** (`audio/kokoro.ts:18–19`) — a module-level
      promise with no unload path, so one paragraph of audio at 09:00 is still resident at
      midnight. Orthogonal to the existing model-path invalidation; the two must not fight.
      _Done: a 15-minute idle timer disposes the ONNX session (`model.model.dispose()`) and
      resets state; reset on every access so continued use never trips it. Also disposes the
      old session on a path change (the existing invalidation), which used to leak — not
      asked for explicitly, but the same one-line fix the new disposal plumbing already
      needed. 8 tests in `kokoro.test.ts` cover idle timeout, no-premature-unload, and
      path-change disposal, with fake timers._
- [x] **`multer.memoryStorage()` → `diskStorage`** (`routes/resources.ts:45–46`) into a temp
      dir under the data directory, cleaned on both success and failure. A 200MB upload
      currently spikes RSS by its full size inside the process that also holds the model.
      _Done: `paths.ts`'s new `UPLOADS_DIR`, swept on every server start. The PDF path's
      resourceId hash now streams off disk (`importPdf.ts`'s new `hashPdfFile`) instead of
      forcing an early full buffer read; the buffer extraction needs is read once, inside the
      job, right when it's used. Verified live: a real ~108MB synthetic PDF upload left RSS
      at 130.7MB immediately after the multipart upload completed (829ms) — indistinguishable
      from idle — with cleanup confirmed (`uploads/` empty) after the job finished._
- [ ] **Verify — numbers, not feelings**, written to NOTES.md against its existing 214MB RSS
      baseline (NOTES.md:2127). Opening 50 books in the shelf and returning to the Desk
      leaves GPU texture count bounded (measure both before and after). A 12-hour idle soak
      after one audio playback returns RSS to within a stated margin of its pre-playback
      value. A 150MB PDF import does not spike RSS by 150MB.
      **Partially verified, left open rather than checked off** (NOTES.md's M46 entry has the
      numbers). Live: server RSS idle/EPUB-import/PDF-import-job; the multer fix specifically
      (upload-phase RSS unaffected by a ~108MB file); the RSS watchdog firing on a real
      exceeded budget; **the 12-hour idle soak, run as a follow-up** — idle-unload fired at
      exactly t+15:01, released 168MB, then held one bit-identical RSS value across 816+
      subsequent one-minute samples with zero drift (a ~100MB residual above the pre-Kokoro
      baseline stands, investigated and deliberately not chased further — decisions.md
      2026-09-11). Still not run: the "50 books in the shelf" GPU-texture-count check as an
      actual rendered scene — needs the operator's real GPU/display, confirmed unreachable
      from this session's own container (Xvfb has no GL/DRI backend, even with real GPU
      hardware present at the OS level); `lruCache.test.ts`'s own 200-over-120 scenario covers
      the eviction *logic* DESKTOP.md §4.1 describes, not a real GPU trace. A bulk-import
      script for this check (`scripts/testing/gen-and-import-epubs.cjs`, gitignored) is built
      and verified.

### M47 — Desktop: packaging and the native matrix

- [x] **`electron-builder`**, targets `dmg` (arm64, x64) and `AppImage` (x64).
      _Done: `electron/electron-builder.yml`. Server + its dependency closure + the web SPA
      build ship as `extraResources` (a `scripts/electron-package/stage.mjs` output), not
      through `electron-builder`'s own `files`/asar packaging — see the `asarUnpack` bullet
      below for why. Linux AppImage built and run live this session; the two mac `dmg`
      targets are config-complete but unbuilt — no macOS machine in this session's
      environment, left for the operator or CI._
- [x] **Prune `onnxruntime-node`'s foreign platforms** — it ships every platform in one
      package; 208MB → 31MB (darwin/arm64) or 43MB (linux/x64). ⚠️ Express it as a target
      **list**, not a deletion, so Windows stays cheap to add later.
      _Done: `stage.mjs`'s `pruneOnnxPlatforms()`, a keep-list keyed by target platform+arch.
      Also strips `libonnxruntime_providers_cuda.so`/`_tensorrt.so` on linux/x64 — 327MB of
      the 370MB directory, dead weight since `audio/kokoro.ts` always runs `device: "cpu"` —
      which is why the doc's own 43MB figure is reachable at all; keeping the platform but not
      stripping those two files lands at ~370MB, not 43MB. Measured live: 388MB → 43MB._
- [ ] ~~`asarUnpack` + the `app.asar` → `app.asar.unpacked` rewrite~~ for
      `@napi-rs/canvas`'s `.node` and `wordnet-db`'s dataset. Unpacking without rewriting
      resolves to a path that no longer has the file.
      **Not done as written — doesn't apply.** `main.ts` (M45) already resolves the server's
      entry via `resourcesPath/server/...`, an `extraResources` path sibling to `app.asar`,
      never inside it (confirmed live: `resolveServerEntry()`'s packaged branch has no
      `app.asar` segment). Given that, the whole server and everything it requires — canvas's
      `.node`, wordnet-db's dataset included — ships as plain files on disk, never asar-packed,
      so the trap this bullet names can't occur by construction and `resolveUnpackedPath`
      (`paths.ts`) stays the no-op it already was. NOTES.md's M47 entry has the full
      reasoning. `@napi-rs/canvas` still needed its own foreign-platform prune (eleven
      `@napi-rs/canvas-<platform>-<arch>` optional packages down to one) — done in
      `stage.mjs`'s `pruneCanvasPlatforms()`, same pattern as onnx above.
- [x] **Electron-ABI rebuild for `better-sqlite3`.** N-API is ABI-stable, so
      `onnxruntime-node` (`bin/napi-v3/…`) and `@napi-rs/canvas` cross unchanged; this one
      does not. ⚠️ It fails **lazily** — `import()` resolves and only `new Database()`
      throws — so a verification that stops at "the app launched" has not tested it.
      _Done: `scripts/electron-package/rebuild-native.mjs`, `@electron/rebuild`'s
      **programmatic API** (not its CLI — see below) scoped to `better-sqlite3` only.
      Isolates it (and its real transitive closure, traced with nft rather than hand-copied —
      a one-level "copy its private pnpm scope" attempt still missed `bindings`'s own nested
      `file-uri-to-path` dependency, and nft also had to be told about `deps/common.gypi` —
      gyp reads it straight off disk, nft's JS-only trace can't see it) into a real,
      non-symlinked copy first. ⚠️ **This bullet's own warning bit twice over, the second
      time on this repo's own tooling, not on the app**: three separate times, the CLI
      (`electron-rebuild --module-dir …`) silently rebuilt the *shared pnpm store's*
      `better-sqlite3` in place as well, breaking `pnpm test` and the dev server the same
      lazy way this bullet describes — caught each time only by running the test suite
      afterward, not by the rebuild step itself reporting anything wrong. Root cause: the
      CLI computes its own "project root" via an unbounded upward directory walk from
      `process.cwd()` hunting for a lockfile, entirely independent of `--module-dir`, and a
      stray `package-lock.json` sitting directly in this machine's `$HOME` (unrelated to this
      project) kept winning that search regardless of workarounds attempted against it. The
      real fix was to stop using the CLI: `rebuild()`'s own programmatic options accept
      `projectRootPath` directly, skipping that auto-detection entirely. A hash check on the
      shared store's own binary, before and after every run, stays in as an independent
      guard — NOTES.md's M47 entry has the full incident and investigation.
      **Live-verified the failure mode this bullet warns about, both ways**: the dev-built
      binary throws `MODULE_NOT_FOUND` under Electron's own Node (`ELECTRON_RUN_AS_NODE=1`);
      the rebuilt one opens a real in-memory database and reads back a row — and, separately,
      the whole rebuild was re-run with the shared store's `better-sqlite3` directory made
      filesystem-read-only (`chmod -w`) to prove nothing in the pipeline writes there any more._
- [ ] ~~Exclude `sharp`, then re-run the license audit.~~ Zero direct imports in this
      codebase; it is an optional peer of `@huggingface/transformers` and Kokoro is
      audio-only. SHIPPING.md step 2 warns LGPL-3.0 `@img/sharp-libvips-*` stops being inert
      at Desktop because a bundle redistributes the binary — excluding it means the
      relinking obligation never attaches. ⚠️ **Check, don't assume**: confirm `transformers`
      does not lazily require it on the Kokoro path. If it does, the obligation is real and
      gets its own decisions.md entry.
      **Checked, and it does — this bullet's premise doesn't hold.** `@huggingface/transformers`'s
      Node entry points (`transformers.node.cjs` *and* `.mjs`) require `sharp`
      **unconditionally** at their own top level — not behind the runtime branch the "lazily"
      framing assumed — so merely importing the package at all, which `kokoro-js` does for
      audio regardless of any image code ever running, fails outright without it. The M47
      pre-flight note (previous commit) tested this and concluded the opposite; that test was
      a false negative from pnpm's ambient `.pnpm/node_modules/` fallback directory keeping a
      copy resolvable no matter which specific spot was hidden — re-tested against this
      session's own pruned, no-ambient-fallback stage output, both entry points threw
      `Cannot find module 'sharp'`. So **`sharp` ships**, platform-pruned exactly like the
      other two (`pruneSharpPlatforms()`) — **and the LGPL-3.0 obligation this bullet's own
      contingency names is real.** Recorded as a blocker (NOTES.md) and `decisions.md`
      2026-09-11, not decided here — a licensing call, not an implementation one.
- [x] **GitHub Actions matrix** — macOS arm64, macOS x64, Linux x64. CI work, not laptop
      work: a `better-sqlite3` built on the operator's Linux box is not a macOS artifact.
      _Done: `.github/workflows/desktop-build.yml`, three-way matrix (`macos-14`/`macos-13`/
      `ubuntu-latest`), Node pinned to 24 (this repo's `.nvmrc` — see the pre-flight note on
      why >=20 isn't enough). **Not yet run** — needs a push to `origin` to fire; this session
      had no instruction to push._
- [ ] **Verify:** an installer produced **by CI, not by the operator's laptop**, on a machine
      with no Node, no pnpm and no Claude CLI: an EPUB imports (proves `better-sqlite3`
      bound), a PDF page rasterizes (proves canvas unpacked), **Define returns a real
      WordNet definition** (proves the dictionary is alive rather than silently `null`), and
      audio plays one paragraph (proves ONNX survived pruning).
      **Left open, deliberately** — the acceptance bar names a *CI-built* installer on a
      *clean* machine, which this session's environment (no macOS, and this Linux box is the
      dev machine, not a clean one) cannot satisfy. What *was* run for real, this session,
      against the actual `electron-builder`-produced Linux AppImage (extracted, launched under
      Xvfb with a fresh, isolated `HOME`/data dir): the app boots, the GPU detector reports
      real feature status, and — via its real HTTP API — an EPUB imports and a PDF page
      rasterizes. Define and audio were verified against the identical pruned/rebuilt tree the
      AppImage ships (same files, checked via the real WordNet lookup and a real
      `KokoroTTS.generate()` call through the exact ESM path the server code uses) rather than
      through the packaged app's own HTTP routes. All four hold. What's still open: running
      this *from* CI, on *macOS*, and on a machine that never had Node/pnpm installed at all.

### M48 — Desktop: signing, notarization, keys and updates

⚠️ Gated on the Apple enrollment started in M44. ~$99/yr.

- [ ] **Developer ID Application cert, hardened runtime, `notarytool submit --wait`,
      staple.** Cert `.p12` + password + App Store Connect API key into CI secrets.
- [ ] **Entitlements.** Electron needs `com.apple.security.cs.allow-jit` and
      `allow-unsigned-executable-memory`. Spawning `claude`/`codex` may additionally need
      `allow-dyld-environment-variables` and/or `disable-library-validation` — the most
      likely surprise in this arc, and it interacts with M45's `cliPath` work. Find out by
      testing a notarized build, not by reading a table.
- [ ] **Keys move to the OS keychain.** `provider_profiles.anthropic_api_key` /
      `openai_api_key` are plaintext (`migrations.ts:330,334`) — defensible on the
      operator's own disk, not in software handed to someone else. `safeStorage` behind the
      existing settings seam, with a migration for existing rows and a fallback for a
      platform with no keyring (a headless Linux AppImage has none).
- [ ] **`electron-updater` against GitHub Releases.** Without it, shipping a bugfix means
      asking everyone to re-download.
- [ ] **A real name and icon.** SHIPPING.md makes the Desktop rung the name's deadline, and
      notes "Marginalia" is taken by at least one reading-adjacent project. **This is the
      last milestone at which the name is free** — after it, it is in an installer, a bundle
      id, a keychain entry and an update feed.
- [ ] **Verify:** `spctl -a -vvv` passes on a Mac that has never seen the source, against a
      DMG **downloaded from a GitHub Release** — by downloading and double-clicking, not by
      reading the build log. A subsequent release is picked up by `electron-updater` and
      applied. An existing profile's API key is readable after the keychain migration and is
      **no longer present in plaintext in the database**, checked by reading the row.
- [ ] **The rung, actually reached.** SHIPPING.md rule 2: *a rung is not reached until
      someone who is not the operator has used it.* Clean machine, downloaded installer,
      imports an EPUB, answers a question, publishes to a vault, survives a restart. Until
      then this arc is built, not shipped.

### M49 — 3D visual upgrades: the whole page turn, and a richer desk

**Scoped 2026-09-18 from the operator's list, and reviewed the same day (the four answers
are below and in decisions.md 2026-09-18).** **Built 2026-09-18 (later): §B and §C in full, and
§A up to its operator gate — the geometry, the harness toggle and the looming measurement —
with the reader wiring left gated on the operator's harness verdict.** Choices and deviations
are in decisions.md 2026-09-18 "M49 built"; measurements in NOTES.md "M49". **§A–§C committed
2026-12-08 (`04cb120`); §D and §E built and committed the same day (`9cc71f7`)** — choices in
decisions.md 2026-12-08 "M49 §D and §E built", evidence in NOTES.md "M49 §D and §E". Only
the Verify (an operator pass on both machines) is open. It doesn't depend on M48, which is deferred (unsigned friends alpha
first), and it doesn't touch packaging, so it can start whether or not M47's CI/clean-Mac
Verify has closed. It isn't part of the Desktop arc, so settled decision 4's "no reader
feature in M44–M48" doesn't apply. Everything here is a change to how existing objects
look. No new object gains a behaviour.

The operator's list, in their order, is §A–§E below. The suggested **build** order is
different and is given at the end with the reasons for it.

#### §0 — What the code does today (checked 2026-09-18, so each task starts from fact)

- **The turn never lifts the sheet off the page.** `pageFold.ts`'s cone is a roll that lies
  *on* the leaf: `coneLiftAt` gives each point a height from the roll profile, and the
  flat tail floats at a constant `ROLL_END.z × arcLength`. Nothing rotates the sheet about
  the spine. So the sheet reaches the facing leaf only by sliding its crease across, and
  it can land only if the roll shrinks along the way. That shrinking is the "cheat" the
  operator sees, and it has two parts: `HINGE_ARC_CURVE`'s `end: 0.4`
  (`usePageTurnAnimation.ts:101`) and `settleArc`'s `1 − t²` relax (`pageFold.ts:1216`).
  Neither is a bug. `settleArc`'s docstring explains they are the only way a roll-on-the-page
  model can land: a fixed arc floats a roll-diameter above the page and stalls ~120px short.
- **The page-turn mesh is unlit** (`PageFold3D.tsx`, `ShaderMaterial`, "hence unlit
  materials"), and it draws its own shadow triples (`foldMesh.ts` `shadows()`). §C's lighting
  changes therefore can't affect the reader.
- **The shared lights are a directional key "over the reader's left shoulder"**
  (`SceneLights.tsx:41`) plus an ambient light, calibrated so `ambient + key·cos θ ≈ π`,
  which keeps the desk plane at its CSS token colour (see the ⚠️ there). `FrontKeyLight`
  (shelf, and an opening from the shelf) is front-left "to match". DESIGN.md calls the Desk
  "warm, tactile, daylight".
- **Why the shadows pixelate:** one 1024² map stretched over the viewport + 300px each
  side comes to about 2 world px per texel. `<Canvas shadows>` gives three's default
  `PCFShadowMap`, which has hard texel steps. The map is re-rendered every frame because
  the Desk's frameloop is `"always"`. And `normalBias = 2` pulls the shadow off the
  book's edge. A 2px texel can't resolve `Book3D`'s page block, board overhang or spine
  round, which is why the shadow "doesn't match the book".
- **Nothing stops a book leaving the desk.** `BookObject.tsx` sets `drag` with no
  `dragConstraints`, and `handleDragEnd` saves `x.get()/y.get()` unchanged through
  `PUT /resources/:id/shelf`. The desk grows downward to fit its books
  (`DeskCanvas.tsx` `contentHeight`, M20.7) by design. Books are rotated ±4°
  (`shelfDefaults.ts`).
- **The desk material** is a 512×256 canvas tile of 220 sine strokes on a flat fill, with
  one `MeshStandardMaterial` at roughness 0.82 and no roughness or bump variation. The
  shelf plank shares it (`woodTexture.ts`). The edge is four 10-wide × 7-tall boxes in one
  flat material (`DeskScene3D.tsx` `DeskSurface`).
- **The notepad is DOM only** (`Notepad.tsx`, `Notepad.module.css`): a paper-noise `div`
  with a straight-down `box-shadow`, and nothing for it in 3D. The turntable, by contrast,
  is a DOM hit target (`ListeningTool`) plus a 3D object (`Turntable3D`) switched on
  `show3D`, and that is the precedent §E follows.

#### Decisions, answered at review (2026-09-18)

1. **No lamp for now, and the light keeps its direction.** The ask was for a Desk that
   looks more cinematic and rich, not for a light source. The key light stays "over the
   reader's left shoulder", so DESIGN.md, `SceneLights`' direction and `FrontKeyLight`
   don't change. The work goes into textures, the wood, the room under the desk, and
   shadow quality. **The reader's page-turn shadows are left alone.**
2. **All four edges are hard, and the bottom edge can be resized.** A book can't be
   dragged past any edge. The reader makes room for more books by dragging the desk's
   bottom edge down.
3. **A yellow legal pad**, as a 3D object on the turntable's pattern.
4. **The turning page may rise as far as looks right, provided it stays in frame.** That
   is §A's acceptance bar: the whole sheet stays inside the viewport at every point of the
   turn.

#### §A — The page turn goes all the way over

Read PAGE_CURL.md §2d, §3 and §4 and decisions.md 2026-08-26 ("A turn is a gesture")
first. **This supersedes M27's open operator sign-off**, since there's no point signing
off a shape that is about to change. M27's Verify folds into §A's, and retiring
`drawPageFold` stays gated on that sign-off as before.

- [x] **Design gate, in `harness/pageCone.html`, before any reader change.** Add a rigid
      **rotation θ about the spine**, applied on top of the existing cone. This is the
      standard page-turn model (Hong, Stein & Lorincz, "Turning pages of 3D electronic
      books", 2006: conical deformation plus rotation about the spine). θ runs from 0 at
      rest to π when turned, driven by `HingeRelease.progress`. As θ rises, the roll
      relaxes, so the rotation is what carries the sheet over and the arc no longer has to.
      The operator judges it by feel beside the current hinge, with the same gesture.
      ⚠️ **Measure the looming before choosing a θ curve.** Project a sheet at θ = 90° through
      `deskViewFrame` at the operator's two window sizes and record how big it gets on screen
      (NOTES.md). **The bar is decision 4: the sheet stays in frame.** Test it with the
      reader at its largest leaf and in immersive mode, where the leaf fills the viewport and
      there's the least room above it. If the sheet leaves the frame, there are two options
      that keep settled decision 14b.
      (a) Give the fold its own camera **distance**: `deskCameraFrame` already takes one, and
      the page plane stays 1:1 at any distance. This amends the 2026-08-26 "borrow the Desk's
      camera" ruling, and the amendment has to be recorded. (b) Flatten the rotation's
      vertical component, so the sheet rises less than a rigid page would. Don't pick
      between them before measuring.
      _Acceptance: in the harness, a drag from each anchor turns the sheet fully over with a
      roll radius that doesn't visibly narrow late in the turn; the whole sheet stays inside
      the viewport at every θ, in windowed and immersive mode; the operator prefers it to
      the current hinge; the looming measurement is in NOTES.md._
      _2026-09-18: the harness half is built and the measurement is taken; **the operator's
      verdict is the open part.** `pageCone.html?model=cone&sheet=turn` puts the turn on the
      same stage and the same gesture as the hinge (a live `sheet` toggle — only one stage can
      be the mesh), with `fit`/`rise`/`curl`/`relax` controls, and `window.__fold.theta` for
      automation. θ is **solved from the pointer**, not driven by `HingeRelease.progress` (see
      decisions.md: a progress-driven θ plus the M27 cone carries the sheet across twice), and
      progress is `θ/π`. **The looming, measured** (NOTES.md "M49 §A — the looming"): a rigid
      page at θ = 90° overflows the frame by 1,000–5,000px windowed and passes *behind the
      camera* in single-page immersive; the Desk camera leaves a spread leaf ~132px of rise
      windowed and **~24px in immersive** (the card sits 13px from the top). Today's M27 hinge
      already overflows by 38–210px. **Chosen: (b), flattening**, computed per layout
      (`maxTurnRise`, `fitTurnToFrame`), because (a) cannot help where the leaf fills the view:
      a farther camera shrinks both the looming and the growth that shows the rise, and the
      budget is the 13px margin either way. Consequence the operator should judge: in
      immersive the turn is nearly flat (15px of rise, 7% of the curl)._
      _2026-09-18 (later), **operator verdict on the turn: too rigid as a whole** — but the way
      the sheet's root leaves the gutter is right. The ask: keep the M27 cone's curl for most of
      the turn, and late (~70–80% of the way) let only the strip next to the spine hinge up.
      Built as a third candidate, `?sheet=gutter` (**"hinge + gutter"** in the panel): the M27
      hinge unchanged (travel, release, `settleArc` landing), plus `computeGutterFold` — a
      *bend*, not a rotation: each row's tangent turns by `angle · w(u/zone)`, so the root leaves
      the spine at `angle` and the roll and tail past the strip keep the cone's shape exactly,
      carried up. The angle opens from `from` (60%) to `peak` (80%) and shuts by the landing,
      so the landing is M27's. Sliders: root angle (40°), bend strip (0.30 × leaf), opens
      from, fully open at; all in the URL. Spine corners fixed and the anchor under the pointer
      (re-solved for the carry), tested in `pageCone.test.ts` "the gutter hinge". Not yet fitted
      to decision 4's frame (it adds ~20–40px of lift at the peak). **Open: the operator's
      verdict on the gutter by feel, and its tuning.**_
      _2026-09-18 (later), **operator: the gutter doesn't help — the real problem is the stall.**
      A straight mid-edge drag parks the roll ~140px short (on a 380px leaf) however far the
      hand goes, because `computeConeFold` clamps the crease at the binding and the roll keeps its
      size. **Built: `unroll`** (`computeConeFold`'s 7th argument; `ConeFold.unrolled`;
      harness checkbox "past the spine", `?unroll=1`, on by default). Past the binding the same
      roll is entered `unrolled` of the way along and moved so the spine stays on the page. The
      root leaves the spine at the roll's tangent there, the roll keeps its size, and at the
      mirror every point is on the tail at zero height, so the landing is flat without
      `settleArc` (the harness skips it with `unroll` on). Identical to M27 until the crease
      reaches the binding; anchor under the pointer to the mirror (5 tests in `pageCone.test.ts`
      "unrolling past the binding"). **Not addressed: the corner "snap"** in the operator's
      biased drag. It is the apex locking onto a spine corner (`apexY` pinned to 0 or `height`),
      after which the sheet pivots about that corner. It is continuous (no per-step jump over ~16px
      in a 4px-step sweep) but fast, and it needs its own fix._
      _2026-09-18, **gate closed: the operator approved `unroll` and asked for it in the reader.**
      The rotation about the spine (`computeTurnFold`) and the gutter hinge were not chosen. Both
      stay in the harness only._
- [x] **The geometry, in the pure half of `pageFold.ts`.** Add θ as an input to the cone
      (`computeConeFold`/`deformPointOnCone`/`coneLiftAt`). With θ = 0 it must reproduce
      today's output exactly, so today's model is the degenerate case, as the bisector was
      for the roll. Every PAGE_CURL §3 invariant keeps holding: the spine-edge corners stay
      within a pixel at every θ; the anchor stays under the pointer the hinge can honour;
      the leaf is fully covered at progress 1. **The landing is now θ = π exactly**, and it
      must be pixel-identical to the facing leaf, so unmounting stays invisible without
      depending on `settleArc`.
      ⚠️ Keep deforming in float64 and uploading positions (M27's "none of it survives
      float32" still applies).
      _Acceptance: `pageCone.test.ts` passes at θ = 0 unchanged, plus new cases at θ ∈ {π/4,
      π/2, 3π/4, π} for the three invariants and the landing._
      _Done 2026-09-18. `ConeFold` gains optional `theta` and `rise`; `deformPointOnCone`,
      `coneLiftAt` and `sampleConeAt` apply the turn after the cone (bit-identical at θ = 0,
      tested), still in float64. `computeTurnFold` solves a drag (bisection on θ, the cone
      given a virtual pointer that only curls), `turnSettlePointer` finishes or springs back
      a release, `maxTurnRise`/`turnSheetOverflow`/`fitTurnToFrame` are decision 4 as
      numbers. `pageCone.test.ts`: 34 new cases (spine corners, anchor under the pointer,
      monotone θ through every quarter, the exact landing, the in-frame bar at four measured
      layouts); `foldMesh.test.ts`: 3 (coverage, facing at the landing, shadows). The shadow
      triples follow θ (the lifted flat part joins the roll's footprint)._
- [~] **Wire it into the reader and retune.** _2026-09-18: wired as **the M27 hinge plus
      `unroll`**, not the turn (see the gate above): `HINGE_UNROLL` in
      `usePageTurnAnimation.ts` → `PageFold3D`'s `unrollPastBinding`, and a committed
      release no longer runs `settleArc` (the unrolled sheet lands flat on its own). Driven in the
      real reader (Alice, spread, swiftshader). A straight mid-edge drag follows the pointer to
      60px from the window's left edge, with the roll going into the spine rather than parking. A
      spring-back returned to page 1 of 3 at 7% with the original text, and a commit landed on page
      2 with no visible pop. **Left for the operator:** `HINGE_ARC_CURVE`'s `end: 0.4` was part of
      the stall workaround and is unchanged. Retune it by feel if the late roll now reads too
      small. The corner snap (apex locking to a spine corner) is still open. The unrolled sheet
      rises no higher than M27's did (its lift falls as it unrolls), so decision 4's frame bar is no
      worse than today's. The remaining text of this item describes the turn and is superseded
      where it conflicts._
      **Wire it into the reader and retune.** `usePageTurnAnimation.ts` drives θ from the
      drag and from `hingeRelease`/`settleArc`. `HINGE_ARC_CURVE` and `settleArc`'s relax
      get **retuned by the operator in the harness**. Don't carry `end: 0.4` or `1 − t²`
      across, because the reason they exist is gone. `HINGE_COMMIT_AT` must still match the
      shipped commit point in *travel*. `foldMesh.ts`'s shadow triples should follow θ: the
      sheet's shadow on the far leaf lengthens as the sheet rises and shrinks as it comes
      down. **Their direction and look don't change** (decision 1): they only follow the
      sheet's new pose. The back face (M27) is visible for θ > π/2 and needs no new capture.
      ⚠️ `FarLeafCover`'s three states, the spring-back CFI round-trip and the `960`
      elevation are unchanged. Re-run M27's Playwright checks rather than assuming they
      still pass.
      _Acceptance: in spread and single-page mode, a committed turn lands flat and a
      spring-back lands on byte-identical text; a pure test checks that the projected sheet
      stays inside the viewport at every θ for both leaf sizes; the p90 draw cost is reported as before and
      is no worse than today's by more than the harness measurement predicts;
      reduced motion and `slide` still mount no fold._
      _Not started — gated on the design gate's verdict, as written. Ready for it:
      `PageFold3D` takes an optional `getTurn` (absent = today's hinge, which is what the
      reader passes). Two things found on the way that this task inherits: the back face is
      always washed `BACK_LIFT` toward paper, so a landed sheet is *not* pixel-identical to
      the page under it (M27's landing has the same property); and the reader's
      `HINGE_ARC_CURVE` start of 2.2× is what makes today's hinge overflow — the turn's fit
      will cap it per layout._
- [x] **Re-read PAGE_CURL.md §2c** ("text squeezing into the curl", which M27 found comes
      free with a mesh) against the rotated sheet, and update PAGE_CURL.md §1 and §3 to
      describe the new model.
      _Partly: PAGE_CURL.md §1 and §3 now describe the turn as the candidate model and its
      invariants. The §2c re-read belongs with the verdict: under the fitted rise the sheet
      barely leaves the page in immersive, so the "see under the lifted edge" band is at most
      a few px there._

#### §B — Books stay on the desk

- [x] **A pure `clampToDesk(position, rotationDeg, deskSize)`**, next to `deskDepthMath.ts`
      and tested. It bounds the **rotated cover footprint's** bounding box, not the
      draggable element, which also contains the hover info strip. The limits are the
      rim's **inner** edge, and the rim width comes from the same constant `DeskSurface`
      uses, because §D will change it.
      _Acceptance: unit tests cover all four edges, all four corners, and ±4° rotation at
      each._
      _Done 2026-09-18: `desk/deskBounds.ts` (+ `deskBounds.test.ts`, 36 cases). The rim moved
      *inside* the desk's rect so its inner edge is the rect inset by `DESK_RIM_WIDTH` (see
      decisions.md)._
- [x] **Enforce it during the drag, not only when the drag ends.** Use `dragConstraints`
      from the clamp, with `dragElastic: 0`. ⚠️ The 3D book reads the same `x`/`y` motion
      values, so any elastic overshoot would push the 3D book through the rim. Keep the edge
      hard unless the 3D side clamps too. `handleDragEnd` saves the clamped value, and
      turntable drop detection is unchanged.
      _Acceptance: dragging a book hard into each edge and corner stops it at the rim; the
      3D book and the DOM hit target stay together the whole way; nothing out of bounds is
      ever saved._
      _Done. `dragConstraints` + `dragElastic={0}`, **and** a clamp in `onDrag` (runs after
      motion writes the value, before anything draws), and again at save. Verified live on
      the GPU: all eight pushes end flush with the rim (≤ 0.14px). Mid-drag the DOM element
      pokes 3–5px past the rim only because the drag state scales it to 1.04; the 3D book
      reads x/y, not scale. Found on the way: the cover `<img>` was inline, so the element was
      256px tall around a 252px book and rotated about a point 2px off the 3D book's — fixed
      (`.coverArt`)._
- [x] **Clamp when rendering, and never rewrite stored positions.** A saved position can be
      out of bounds today, and the two-machine setup means one arrangement is shown on two
      screen sizes. A narrower window must show the book clamped, and the saved position
      must stay untouched until the reader moves that book, so widening the window restores
      the arrangement. Re-clamp live on resize.
      _Acceptance: an existing out-of-bounds row renders inside the desk and its database
      row is unchanged; a window resize reflows books to the edge and back._
      _Done. Verified live: a row stored at x = 5000 renders at the rim and its row is
      byte-identical afterwards; a book at x = 1100 goes to 672 on a 900px window and back to
      1100 at 1440._

- [x] **The bottom edge can be resized** (decision 2). Put a grab handle on the bottom rail,
      with a `ns-resize` cursor and a hover state in the `paper` register (settled decision
      12). Dragging it sets the desk's height. Store the height as an app setting, next to
      `cursorTrailEnabled` in `shared/src/schemas.ts`. Settings live in `data/`, which is
      per-machine, so each screen keeps its own height. The desk's rendered height becomes
      `max(viewport minimum, saved height, default-layout height)`. The last term is
      `contentHeight` computed **only** from books with no saved position, so a fresh
      library still grows the desk to fit its default layout.
      ⚠️ **The handle can't be dragged above the lowest book** (its rotated footprint plus
      the rim), or the hard edge would push books around. Stop at that point instead; never
      move a book to make room.
      ⚠️ The 3D surface and rim already follow the DOM rect every frame, so they follow the
      resize without extra work. Check that the rim moves with the handle with no lag
      frame.
      ⚠️ It needs a keyboard path: the handle is focusable and ↑/↓ step the height (a larger
      step with Shift). The list view is still the accessibility floor (settled decision
      15), but a control that exists should be operable.
      _Acceptance: dragging the handle down makes room and the page scrolls to it; dragging
      it up stops at the lowest book; the height survives a restart; a book can then be
      dragged into the new space and still stops at the new bottom edge; the handle works
      from the keyboard._
      _Done. `DeskResizeHandle` (a `separator`, ↑/↓ and Shift), setting `deskHeight` (0 = never
      set). Verified live: grows with auto-scroll while held at the window's edge, stops at the
      lowest book on the way up, keyboard steps 20/120px, survives a reload. **Deviation:** a
      library arranged before M49 with no saved height keeps the height it grew to, taken once
      at load (`legacyDeskHeight`) — the spec's "default-layout books only" would have clamped
      every arranged book below the fold up into a viewport-high desk. Placed books hold the
      desk open only as far as their own footprint, so the bottom stays hard._

#### §C — A richer, more cinematic desk: shadows, fill, and the room under it

Build this with §D, because the surface, the room and the shadows are judged together and
calibrated once. **There's no lamp and no change of light direction** (decision 1): the
key light stays over the left shoulder, and DESIGN.md and `FrontKeyLight` are unchanged.

- [x] **A measurement gate before redesigning.** Record the Desk's p90 frame time with
      about 30 books, on the Linux box **and** the Mac, before any change. Every option
      below costs something per frame, and this number is what they are compared against.
      _Acceptance: numbers in NOTES.md, with the method._
      _Linux half done 2026-09-18 (RTX 3060 via headless ANGLE-Vulkan, 30 books, 1440×900):
      p90 idle 2.2ms / drag 2.0 / scroll 1.8 at DPR 1; 2.5 / 2.2 / 2.0 at DPR 2. After §C:
      1.6 / 1.8 / 1.7 and 1.9 / 1.9 / 2.0 — cheaper, because the shadow map is no longer
      redrawn on idle frames. Method: `scripts/desk-frame-probe.js`. **The Mac half
      is open** — the probe is there for it._
- [x] **A richer fill, with the key light's direction unchanged.** Replace the flat ambient
      light with a low `HemisphereLight` (warm from above, cooler from below), so the sides
      of books away from the key light have shape instead of one flat tone. Optionally add
      a faint vignette toward the desk's edges, either baked into §D's texture or as one
      transparent overlay; never as post-processing, which is a second full-screen pass.
      ⚠️ **Redo the π calibration** (`SceneLights.tsx` ⚠️) and measure the result off the
      canvas as before. The middle of the desk stays at its token colour in every theme.
      ⚠️ `SceneLights` is shared, so check the shelf and the opening still look the same.
      The fold is unlit and isn't affected (§0).
      _Acceptance: book sides and the rim show shape on their shaded faces; the colour
      measured at the desk centre is within a stated tolerance of the token; the shelf and
      the opening look unchanged or better._
      _Done. `HemisphereLight` (sky 1.5 warm, ground ~0.8 cool) and a key light **solved** per
      channel and per window size so the desk plane sums to π (`sceneLightMath.ts`, tested at
      five window shapes — the old fixed pair only held for one). Measured off the canvas:
      paper's desk centre is within 1/255 of its token (was within 2); ink sits +9…+12 above
      its token, +2 on the pre-M49 +7…+10 (the material's specular lifting a near-black —
      tolerance stated as "no more than 3/255 worse than before"). `FrontKeyLight` makes up
      what a vertical face lost; the shelf measured unchanged (mean 2.2/255 paper, 1.2 ink).
      No vignette on the desk (the floor carries the falloff)._
- [x] **Shadows that match the books.** Four changes, applied in this order and measured
      against the gate after each:
      (1) Fit the key light's shadow frustum to the desk's visible rect rather than the
      viewport plus a 300px margin, and raise the map to 2048².
      (2) **Stop re-rendering the shadow map every frame.** Set `shadow.autoUpdate = false`
      and set `needsUpdate` only while a book's position or lift is changing, while the
      bottom edge is being resized, or when the turntable's tonearm moves. This is what pays
      for (1).
      (3) Soft filtering. ⚠️ Check which shadow-map types three **r185** supports before
      choosing, because `PCFSoftShadowMap`'s status has changed across recent releases.
      Otherwise use `VSMShadowMap` with `radius`/`blurSamples`. Retune `normalBias` at the
      new resolution so the shadow meets the book.
      (4) **A contact shadow under each book**: a transparent quad with a baked soft-rect
      gradient, sized from the footprint and `bookThickness`, rotated with the book, and
      faded as it lifts. This is what makes a book look like it rests on the desk; the cast
      shadow supplies direction.
      _Acceptance: at 1× and 2× DPR, no stair-stepping is visible on a book's shadow edge;
      the shadow meets the book with no gap; lifting a book softens its shadow and moves
      it further from the book; p90 frame time is within a stated budget of the gate's
      number on both machines._
      _Done, all four: frustum fitted to the desk's x-extent × the viewport (constant through a
      scroll, so edges don't crawl), 2048² map; `manualShadows` on the Desk layer (the map is
      redrawn only on frames where a caster moved — 0 redraws idle, measured); PCF with
      `radius` 3 (r185 retired `PCFSoftShadowMap`, and `<Canvas shadows="percentage">` now
      asks for PCF by name); `normalBias` 0.6; a soft-rect contact shadow per book that
      widens, fades and slides along the light as it lifts. **Not visually judged this
      session** (see NOTES.md) — the operator's eye is still owed on stair-steps at 1×/2×._
- [x] **The room under the desk.** Today only the page's plain `--color-bg` shows around
      the desk (`DeskPage.module.css`'s `3rem 1.5rem` padding and the header row), and the
      canvas draws nothing there. Add a **floor plane below the desk** (a dark stained
      floorboard or a woven rug, chosen by eye in the harness, from theme tokens), with a
      soft falloff toward the viewport edges, and let the desk cast its shadow onto it.
      That shadow is the depth cue that makes the desk look like furniture.
      ⚠️ **The floor is further from the camera than the page**, so settled decision 14b's
      1:1 mapping doesn't hold for it: a plane at depth D must be scaled by `(d + D) / d` to
      fill the viewport. Size it with a pure function in `deskDepthMath.ts` and a test. It
      is never a hit target, so it needs no DOM counterpart.
      ⚠️ Because the floor is visible, the desk looks like it floats unless the rim reads as
      solid (§D) and the desk's shadow on the floor is there. Judge the three together.
      ⚠️ **The header row sits over the floor.** Check its contrast in every theme. If it
      fails, the floor stays quiet under the header; the header doesn't get a new panel.
      ⚠️ The 2D (lost-context) presentation gets a CSS equivalent on the page background: a
      tone and gradient, no texture needed. The fallback should still look like the same
      room.
      _Acceptance: the desk looks like a piece of furniture standing in a room, in every
      theme; the header text passes contrast; with `WEBGL_lose_context` forced, the 2D Desk
      still has a distinct surrounding._
      _Done: oak floorboards (`floorTexture.ts`, new `--desk-floor*` tokens), 220px down
      (`FLOOR_DEPTH`, sized by `depthPlaneRect`, tested), a falloff centred toward the light,
      and the desk's shadow on the floor as a soft rectangle thrown along the key light (not a
      shadow-map caster — decisions.md). Header contrast measured on the rendered floor: worst
      pixel 4.84:1 in paper (after lightening the paper floor and its seams), 9.48:1 in ink.
      The 2D presentation gets the floor tone as a radial gradient; verified with a forced
      `WEBGL_lose_context` and with reduced motion, both themes. **Floorboards were chosen
      without the operator's eye** — the rug remains the alternative._

#### §D — The wood, and a thick edge

- [x] **A better board, still painted on a 2D canvas** (the reasoning in `woodTexture.ts`
      still holds: no shader, and cheap to rebuild after a lost context). Add growth-ring
      figure from a warped coordinate, 2–4 planks with seams and a little tone variation
      between them, and pores and flecks. Use a larger tile (at least 1024 wide) and offset
      it per plank, so a wide desk doesn't show a repeat. Bake a **roughness map** (and a
      bump map if it earns its cost) from the same pass, so the key light's highlight breaks up
      along the grain. Every colour still comes from `useDeskThemeColors`, and a new
      token is added to `theme.css` where one is needed, never hard-coded.
      ⚠️ The shelf plank shares this texture, so check the shelf as well.
      _Acceptance: at 1× and 2× on a wide window, no repeat is visible; the desk reads as
      wood in every theme; the shelf still matches the desk._
      _Done 2026-12-08: `woodFigure.ts` (ring figure from a warped, cathedral-bent distance,
      four 256px boards with seams and staggered end joints, pores, flecks) on a 2048×1024
      tile, with R = height / G = roughness baked in the same pass and used as `bumpMap` +
      `roughnessMap`. **Deviation:** painted in a Web Worker (`woodWorker.ts`), not on the main
      thread — 2M px cost ~510ms per paint, ~320ms after a fused row painter, on the Desk's
      first frame and every theme toggle; now 0 long tasks on a toggle (`useWood.ts` keeps the
      old wood until the new arrives). The shelf gets one seamless board of the same figure
      (a panel's seams across a plank read as a crack). New tokens `--desk-seam`,
      `--desk-rim-grain`. Seen at 1× and 2×, both themes, desk and shelf. Desk-centre colour vs
      the pre-§D reading: paper −0.4…0, ink +1.9 (within §C's stated 3/255)._
- [x] **A chunky, detailed edge.** ⚠️ **Only material above `y = 0` can be seen.** The
      camera hangs over the middle of the desk, so any face below the desk plane that
      points outward faces away from it. A thick slab would look exactly like today's desk.
      The extra detail therefore has to be a **raised, rounded moulding**, and §C's floor
      shows the desk's outline and shadow around it. Replace the four
      boxes with one profile (bullnose or ogee, about 18–24 wide and 10–14 tall as a
      starting point, tuned by eye) swept around the rectangle with mitred corners and
      enough segments to catch the light. Give it its own material with the grain running
      along the rail. Its inner edge is §B's bound. No drei: build the sweep by hand or with
      `ExtrudeGeometry`.
      _Acceptance: the edge reads as a solid, rounded piece of wood in every theme; the
      corners are clean; books clamp to its inner edge; a moving book still makes no
      visible gap between the 3D book and its DOM hit target._
      _Done 2026-12-08: `deskMoulding.ts` — an ogee (outer face, bullnose, flat, shoulder,
      cove, 2px fillet at the inner foot) swept by hand around the inset rectangles, so the
      corners mitre on the diagonals; rebuilt only when the desk changes size. Its own
      material and rail texture, grain along each rail. `DESK_RIM_WIDTH/HEIGHT` 10×7 → 22×12,
      so the clamp moved with it; the resize grip is now the rail's full 22px. Corners seen
      clean at 2× in both themes; tests hold the inner foot on the bound, the mitre, and
      winding. Book code is unchanged (only the bound moved), but **no drag was driven** this
      session — the operator pass covers the "no gap" clause._

#### §E — A notepad that looks like a notepad: a yellow legal pad

- [x] **`Notepad3D`, on the turntable's pattern** (decision 3). It has a grey chipboard
      backing board, a sheet stack of yellow legal paper with a visible page-block edge
      (about 6–8px), and a **glued binding strip** across the top in the classic maroon or
      red tape, with a faint perforation line just under it. The top sheet has pale blue
      ruled lines, a **red double margin line** on the left, and a header band. The colours
      are new theme tokens (`--notepad-paper`, `--notepad-rule`, `--notepad-margin`,
      `--notepad-binding`). ⚠️ **Dark themes need their own yellow**: a dimmed, warm
      yellow rather than bright legal-pad yellow, with the text colour chosen to pass
      contrast on it. Check every theme, not just Paper.
      The DOM `Notepad` stays the real writing surface (typing, IME, spellcheck, screen
      readers). With `show3D`, its background and shadow drop out, as `BookObject` hides its
      cover. Publish and the save status sit on the binding strip, in the `paper` register
      (settled decision 12).
      _Acceptance: at a glance it reads as a yellow legal pad in every theme; typed text
      passes contrast on the paper._
      _Done 2026-12-08: `Notepad3D.tsx` + `legalPad.ts`; tokens `--notepad-paper/-edge/-rule/
      -margin/-binding/-binding-text/-backing/-text`, ink with a dimmed yellow (#574b27). The
      sheet is painted from the DOM's **measured** layout, so the two can't drift. Contrast
      measured on the rendered canvas: typed text 12.7:1 (paper) / 6.6:1 (ink); the binding's
      label 7.6:1 / 8.5:1. `notepadTokens.test.ts` holds AA on the tokens. Publish is a
      paper-register chip (`--control-bg`) on the tape; the outline variant alone would be
      dark text on maroon. The pad moved to 44px from the corner to clear the new moulding._
- [x] **Line the DOM text up with the 3D paper.** The top sheet sits h px above the desk.
      Near the top-right corner, perspective moves it by `perspectiveSplay(h, offset, d)`,
      which is about 9px for h = 8 on a wide window, and the text would visibly slide off
      the ruled lines. So add a pure function to `deskDepthMath.ts` that projects the rect
      of a plane at height h (a scale of `d / (d − h)` about the viewport centre), and apply
      it to the DOM pad as a CSS transform, recomputed on resize. The textarea's
      `line-height` must equal the ruled-line spacing after that scale.
      _Acceptance: typed text sits on the 3D ruled lines to within a pixel, at two window
      sizes; the textarea is still reachable by Tab and still announced by a screen reader._
      _Done 2026-12-08: `raisedPlaneScale` / `projectRaisedRect` / `raisedPlaneTransform`
      (tested against `perspectiveSplay`). Recomputed on resize **and scroll** (the camera is
      fixed to the viewport, so a scroll moves the pad relative to the centre it scales
      about), off an untransformed anchor element. Rendered rules vs the DOM's lines: worst
      0.15px at 1440×900 and 0.13px at 1920×1080. The textarea is the same native element in
      the same tab order and gained an `aria-label`; **Tab and a screen reader weren't driven**.
      Known edge: a textarea scrolled past its height scrolls the text but not the 3D rules._
- [x] **The 2D fallback gets the same look in CSS**: the yellow paper, blue rules and red
      margin line, the binding strip as a pseudo-element, and a stacked-sheet edge from
      layered shadows.
      _Acceptance: with the context lost, the pad still clearly reads as a legal pad._
      _Done 2026-12-08, seen under reduced motion (the same no-canvas path) in both themes;
      a forced `WEBGL_lose_context` wasn't run for the pad._

#### Build order (suggested)

1. **§B.** It is small, doesn't depend on anything else, and fixes a real bug. It also
   fixes the rim-inner-edge constant that §D then moves. The resize handle belongs on the
   rail, so revisit how it looks once §D's moulding lands. *(Done with §D: the handle is the
   rail's full 22px; the grip's look is unchanged.)*
2. **§C with §D.** They share one calibration and one performance gate, and the floor, the
   rim and the wood only make sense judged together.
3. **§E.** It needs §C's contact shadows and §D's surface.
4. **§A.** It is the largest item, it is gated on the harness, and it doesn't touch the
   Desk. It can run in parallel with steps 1–3 if a second session picks it up.

#### Verify

- [ ] **Operator pass on the Mac and the Linux box, in every desk theme.** Save before and
      after screenshots to NOTES.md. Things to check: books stop at every edge, and the
      bottom edge resizes; the desk looks richer and stands in a room; shadows are soft and
      meet the books; the wood and the edge look better; the notepad reads as a yellow legal
      pad; and a page turn goes all the way over and stays in frame in spread and
      single-page mode, in all three reading themes. The last one also
      settles M27's open Verify: stutter, back-of-sheet material, and the `960` company.
- [ ] **Floors that must not move:** reduced motion (no fold; the Desk is still usable);
      lost context (`WEBGL_lose_context` falls back to 2D on the Desk and to `slide` in the
      reader, and both look right); the list view is untouched (settled decision 15);
      drag and drop still hit-test 1:1 (settled decision 14b); the p90 Desk frame time is
      within budget on both machines.
      _Linux after §D+§E (30 books, 1440×900, same probe as §C): p90 idle 1.7 / scroll 2.2ms
      at DPR 1, 2.0 / 2.9 at DPR 2 — idle flat, scroll up to +0.9ms on §C's numbers. Stated
      budget: p90 ≤ 3ms at both DPRs. The Mac half is still open._

---

## iPad arc — M50–M55 (scheduled 2026-12-08)

`IPAD.md` is the spec and is binding; its I1–I6 are M50–M55 here, in order. Section
numbers (§) below refer to IPAD.md. M50 is a gate: a no on OPFS durability stops the arc
until IPAD.md §1 is amended. M50 and M53 onward need the Mac (Xcode) and the iPad; M55
needs the paid Developer account. M48 stays deferred and does not block this arc.
*Amended 2026-12-08 after M50 (decisions.md):* **M50.5** is inserted. It finishes M31's touch
work in iPad Safari and measures the reader's frame rate there. It runs alongside M51 → M52,
which are desktop-only and touch none of its files, and M53 waits for both.

### M50 — iPad I1: Gate: a spike on a real iPad (1 session + the operator's device)

A throwaway Capacitor shell, run from Xcode onto the iPad. It answers four questions, each
recorded with numbers in NOTES.md:
- [x] **OPFS durability.** Write a 50 MB SQLite database through a synchronous access
      handle, force-quit, reboot, and read it back. Then cause storage pressure and read it
      back again. If iOS evicts it, the database row of §1 changes to a native SQLite plugin
      with an async `Db`, and **I2's scope is re-estimated before it starts.**
- [x] **WASM SQLite speed** on the heaviest real queries (scan, search, context assembly),
      compared with `better-sqlite3` on the Mac.
- [x] **epub.js and pdf.js inside `WKWebView`,** loading books through a custom scheme or
      blob URLs, with highlighting, the selection callout and the page snapshot (PAGE_CURL.md
      §5's fifth failure was iPad-specific).
- [x] **Memory:** the Desk, the shelf and a page turn on the operator's iPad without a
      WebView reload.

- [x] **Verify:** run the acceptance below for real, on the app or device it names.

_Acceptance (can fail): all four have a recorded yes or no with numbers. A no on the first
stops the arc until §1 is amended._

_**Passed 2026-12-08:** four yeses, numbers in NOTES.md "M50 verdict". The rulings that came
out of it (XHR, the pool retry, M50.5) are in decisions.md 2026-12-08 (latest)._

### M50.5 — Finish M31's touch work, on the iPad in Safari (operator + device)

M31 C was built with no touch device in reach, and its own record says nothing in it was
driven on a finger (TASKS_DONE.md M31 C/D). M50 then drove it on the operator's iPad. **In
iPad Safari, not just in the app,** the selection pill never appears (only iOS's edit menu
does), and the curl does not follow the finger. The reader also ran at ~5 fps, but on the
dev server with Timelines recording, so that number is not yet trustworthy (NOTES.md "M50
verdict", decisions.md 2026-12-08 latest).

**Where it runs:** iPad Safari over Tailscale (decisions.md 2026-08-27): `pnpm dev` to
iterate, and the production build (`pnpm build && pnpm start`, or
`scripts/serve-private.sh`) for anything measured. **Not in the Capacitor app**: whatever is
fixed in Safari carries into the app for free, and what differs there is M54's job.
**Scope:** `web/src/reader/` and its CSS. Nothing in `server/`, so it runs in parallel with
M51/M52. Read PAGE_CURL.md before touching the curl, and DESIGN.md's gesture rules before
touching any gesture.

#### A. Measure first. §B's scope depends on these answers.

Record every answer, with numbers, in NOTES.md "M50.5 §A" before writing §B code.

- [x] **A1. Frame rate on a production build.** iPad Safari, production build, Web
      Inspector's Timelines with **Screenshots off** (screenshots cost real frame time;
      M50 round 4 had them on). Record median and p95 frame time for: 20 curl turns, 20
      slide turns, opening a book from the Desk, and a search. Also record the operator's
      verdict, smooth or not. **If the median during a curl is over 33 ms (under 30 fps),
      B4 is in scope.** This number also gates M53 (decisions.md).
      _Done 2026-12-08: curl median 16.6 ms (60 fps, Safari's 60 fps cap on). B4 is out of
      scope and M53's gate is met. Book-open shader freezes (2.0 s / 1.7 s) and a ~1 s Scan
      stall are recorded in NOTES.md "M50.5 §A", both outside this milestone's scope._
- [x] **A2. Does a long-press selection reach the reader at all?** M31 C3 assumed that the
      platform's long-press fires epub.js's `selected`, which reaches `handleSelected` and
      shows the pill. That was never checked. On the device, with the remote Web Inspector
      console, log the chain: `selectionchange` in the iframe document, then the
      renderer's `selected` event, then `handleSelected`, then the pill's render and its
      computed position. Record **where the chain stops**. Also record the case where it
      fires and the pill renders off-screen or underneath something. ⚠️ M50's spike used
      plain epub.js `selected` and got no callout either, so suspect the event first, not
      the pill.
      _Done 2026-12-08: the chain stops before step 1. epub.js's `sandbox="allow-same-origin"` (no
      `allow-scripts`) makes WebKit refuse to run any listener on the section document, so
      `selectionchange`, taps and in-page touch handlers are all dead in Safari. B1's options are in
      NOTES.md "M50.5 §A"._
- [x] **A3. Can web content suppress iOS's text edit menu?** C4 relied on
      `-webkit-touch-callout: none`. That property is believed to govern the long-press
      callout on links and images, not the Copy / Look Up / Share menu on selected text.
      Confirm on the device, and record **where iOS places its menu** relative to the
      selection (above, below, and when it flips). Expected answer: Safari cannot suppress
      it, so §B2 is coexistence. Suppression inside the app is native work for M54
      (`WKWebView` edit-menu customisation), not this milestone.
      _Done 2026-12-08: it cannot be suppressed. The menu sits below the selection and flips above
      on the page's last line, so B2 is coexistence (pill above by default, below when iOS flips)._
- [x] **A4. Does the snapshot hole exist in Safari?** ⚠️ _Deferred until after B3 (2026-12-08): the
      curl cannot be driven slowly enough to watch an edge until it follows the finger._ M50's automated check found 4.62%
      transparent pixels in the page snapshot inside `WKWebView` (the image looked right by
      eye). Watch curls in Safari for a hole or a missing strip at an edge, and use a dark
      background so it shows. If one is visible, it is fixed in §B5. If not, it stays with
      M54.
      _Closed 2026-12-09 (operator, on the device): after B5b, a curl and a book opening look
      like the Mac's, with no hole or missing strip. B5 is not needed. M54 re-checks the 4.62%
      inside `WKWebView`, where it was measured (NOTES.md "M50.5 Verify")._

#### B. Build

- [x] **B1. The pill appears on a touch selection.** Fix the link A2 found broken. If
      epub.js's `selected` does not fire on touch, drive selection from the iframe's
      `selectionchange`, debounced until the selection settles, through the same
      `hasLiveSelection()` / `handleSelected` path. ⚠️ M31 C3's rule stands: **no
      long-press timer**, because the platform owns the hold. Keep it to one code path:
      touch must not get a second `handleSelected`.
      _Built 2026-12-09: A2's option (a). `allow-scripts` plus a CSP meta (`sectionSandbox.ts`), so
      epub.js's own `selectionchange` → `selected` path runs in WebKit and no new path was added.
      Verified in Playwright WebKit against the real reader: the pill appears, clicks reach the
      page, and no book script runs (NOTES.md "M50.5 B1", decisions.md 2026-12-09). The long-press
      on the device belongs to the milestone's Verify._
- [x] **B2. The pill coexists with iOS's menu** (if A3 says it cannot be suppressed). Place
      the pill on the opposite side of the selection from where A3 recorded iOS's menu, and
      flip it when iOS's menu flips. Both must be fully visible and tappable at once,
      including for a selection on the first line of the page and on the last. Keep C4's
      `-webkit-touch-callout: none` (it still governs links), but correct its comment so it
      no longer claims to suppress the edit menu.
      _Built 2026-12-09 (`askPillPlacement.ts`): touch goes above, or below past 75% of the
      viewport; mouse is always above. The pill also nudges itself inside the window (the
      operator saw it run off the edge on edge-of-page selections). Verified in Playwright WebKit
      (NOTES.md "M50.5 B2"). Calibrated on the device: the flip is at 50%. With no iOS menu
      (mouse, trackpad, the app after M54) the pill stays above unless too close to the top._
- [x] **B3. The curl follows the finger.** Today a one-finger swipe commits a turn after
      24 px and then *plays* the curl. Instead, a one-finger horizontal drag drives the same
      grabbed-corner curl the mouse drives (`PageCurl.tsx`, `pageFold.ts`), from the first
      move: the page lifts at the touch point, follows the finger, and on release completes
      or falls back by the same threshold the mouse uses. A touch that lands at the page's
      outer edge lifts the corner at once (the operator's "doesn't pick up at the edge").
      ⚠️ M31's rules all still hold: a tap never turns, a selection disarms the drag for the
      rest of that touch (C5), a second finger is a pinch (C6), and a vertical drag is
      departure (C9). Reduced motion gets the slide, following the finger the same way.
      _Built 2026-12-09: one gesture, two event sources (decisions.md 2026-12-09, M50.5 B3). Driven
      with real touch input in the reader (NOTES.md "M50.5 B3"). Exception: a touch on the text
      whose turn leaves the section turns discretely. **Open:** the pane-resize handle sits inside
      the right edge band, and a finger there resizes the pane. **Device check:** the feel, and
      that a selection handle never turns. Feel passed on the device 2026-12-09._
- [x] **B3b. Cross-page selection on touch** (operator, 2026-12-09; after B3). Dragging iOS's
      selection handle past the page's last word, or before its first, dwells with the loading
      ring and turns the page, as M19.6's mouse drag does, so a highlight can span pages. The
      mouse path is fed by `mousemove`, which a handle drag never sends (NOTES.md "M50.5 B2",
      "Cross-page selection on touch"). May move to its own milestone if B3 runs long.
      _Built 2026-12-09, as a **tap** (decisions.md 2026-12-09, M50.5 B3b): the ring appears
      beside the selection's moving end once it reaches the page's last (or first) word, and a
      tap turns one page and moves the selection's end onto the new page. The 2 s dwell runs
      only while a touch is seen held down. Driven with real touch input in Chromium (NOTES.md
      "M50.5 B3b"). **Device check:** whether iOS sends touches during a handle drag (if so, the
      dwell runs too), and the feel. Both passed on the device 2026-12-09: the ring feels right, and
      holding a finger on a handle at the page's edge runs the 2 s hold._
- [x] **B4. Reader rendering (only if A1 fails).** _Not needed: A1 passed._ Profile the curl turn on the device
      first; do not guess. Fix the largest costs and record before/after frame times in
      NOTES.md. The likely suspects are what the round-4 timeline showed: near-continuous
      Layout & Rendering, and one core saturated. ⚠️ Any change to the snapshot or the fold
      follows PAGE_CURL.md §5. Four of its rules exist because the obvious fix renders a
      plausible but wrong bitmap.
- [x] **B5b. The "2x on iPad" snapshot** (operator, 2026-12-09; PAGE_CURL.md §5's open fifth
      failure, M31 §0f–0h). Curl, slide and opening drew the departing page magnified, cropped,
      out of proportion, with gaps above and below.
      _Fixed 2026-12-09: the book's CSS sized our root `<svg>` (decisions.md 2026-12-09, M50.5 B).
      Reproduced and verified in simulator Safari (NOTES.md "M50.5 B — the iPad snapshot").
      Illustrations were also missing on iOS; fixed alongside. This may also be A4's 4.62%.
      **Device check:** a curl and a book opening look like the Mac's. Passed 2026-12-09._
- [x] **B6. Operator findings, 2026-12-09** (NOTES.md "M50.5 B — theme and scrubber").
      A theme chosen in one room reverted when the next room mounted, and the book text could
      open in a different theme from the chrome. The scrub dial's chapter label stayed on the
      book's first entry. _Fixed and driven in the real app. Passed on the device 2026-12-09._
- [x] **B5. The snapshot hole (only if A4 shows it).** _Not needed: A4 showed no hole._ Locate the transparent region
      (rows or columns, which edge) and fix its cause in `pageSnapshot.ts`, per PAGE_CURL.md
      §5.

- [x] **Verify:** run the acceptance below for real, on the app or device it names.

_Acceptance (on the iPad, in Safari, production build): a long-press on a word gives a
selection, and the pill appears beside it, with iOS's menu also showing and both fully
tappable. That holds on the page's first and last lines. Highlight from the pill paints.
Dragging a selection handle adjusts the selection and never turns. A one-finger drag from the
page's outer edge lifts the page, which follows the finger; releasing past the threshold turns
exactly one page, and releasing short returns it. A tap never turns. A pinch resizes text. A
vertical drag leaves the book. A1's numbers are recorded, and if B4 ran, the median frame time
during a curl is ≤ 33 ms. **On the Mac, nothing changes:** the mouse curl, mouse selection,
the pill and the keyboard behave exactly as before, and the web suite passes._

_**Passed 2026-12-09** on the iPad in Safari; record in NOTES.md "M50.5 Verify". Deferred to
v2 iPad refinements: the vertical drag works, but should close the book faster and drop it
onto the Desk, like leaving an app._

### M51 — iPad I2: `core/` extracted (desktop only; no behaviour change)

- [x] Move everything in §2 that ports into `core/`, behind `Db`, `Files`, `Zip`, `Canvas`,
      `Secrets` and `Platform`. `server/` provides the Node implementations.
- [x] `core/` compiles without `@types/node`.
- [x] REFACTORING.md applies: it is measured before and after, and behaviour is unchanged.

- [x] **Verify:** run the acceptance below for real, on the app or device it names.

_Acceptance: the full server and web suites pass unchanged; the Electron app builds and runs
a book end to end; `core/` has zero `node:` imports._

_**Built 2026-12-08**, merged into `main` as `f6f5408`. Measurements, what was verified and
how, and what M52/M53 need to know: NOTES.md "M51"._

### M52 — iPad I3: Handlers, not Express (desktop only; no behaviour change)

- [x] Routes become `(Request) => Response` handlers; an Express adapter mounts them.
- [x] Streaming endpoints return `ReadableStream` bodies.

- [x] **Verify:** run the acceptance below for real, on the app or device it names.

_Acceptance: every existing route test passes through the adapter; a streamed thread, a
streamed Define and a jobs stream behave exactly as before in the real app._

_**Built 2026-12-09.** Handlers are in `core/api/`; audio and the CLI sign-ins stay in
`server/routes/`. What was verified and how, and what M53 needs to know: NOTES.md "M52"._

### M53 — iPad I4: The iOS host (separate libraries)

⚠️ **Do not start until M50.5 §A1's frame-rate number is recorded** (decisions.md
2026-12-08 latest). If it is poor, the reader work in M50.5 §B4 comes first.

- [x] `ios/`: the Capacitor project, the Worker running `core/`, the `/api` interceptor and
      asset serving. ⚠️ **The interceptor covers `XMLHttpRequest` as well as `fetch`**
      (IPAD.md §3.3): epub.js loads books over XHR, and M50 measured a fetch-only
      interceptor at 0 hits with a book that never opened. Both route `/api/` to the same
      Worker handler. Do not change `EpubRenderer` to suit this host.
- [x] WASM SQLite `Db`, OPFS `Files`, Keychain `Secrets`. ⚠️ **The SAH pool install retries
      with backoff** (IPAD.md §3.2): M50 saw `InvalidStateError` on 3 of 6 returns from
      another page that still held the files' locks, and a WebContent reload hits the same
      thing. After a bounded wait (a few seconds), show a designed "library is busy, retrying"
      state. **Never present an empty library.**
- [x] Capacitor 9 drops user scripts added in `webViewConfiguration(for:)`; add them in
      `capacitorDidLoad()` (NOTES.md "M50", `CAPBridgeViewController.swift:303`).
- [x] `chatgpt-signin` provider (re-read its terms first, §4); `openai-compatible` with the
      Gemini free-tier notice.
      _2026-12-09: the Gemini notice is built. `chatgpt-signin` was first blocked on a
      registered client and a domain. It was then **built on OpenAI's local-app flow**
      instead, which needs neither: `dynamic_agent_client` plus a loopback redirect the
      plugin listens for (decisions.md 2026-12-09 "M53, later"). On the device, sign-in and
      Gemini pass. ChatGPT requests failed on CORS and now go through native code; the
      operator needs to re-run that (NOTES.md "M53 Verify", second device run).
      2026-12-10: the third device run passes — ChatGPT answers through native code, and
      Gemini's 503s now retry._
- [x] Importing from the Files app and the share sheet.
- [x] The vault folder picker and security-scoped bookmark plugin, or publish hidden by
      capability until it lands. _Built; not yet driven on a device (RUNBOOK step 7)._
- [x] Development loop: the installed app points at the Vite dev server for hot reload.

- [x] **Verify:** run the acceptance below for real, on the app or device it names.

_Acceptance: on the iPad, with the Mac switched off: import an EPUB and a PDF, read, highlight,
ask with `chatgpt-signin`, ask with a Gemini key, digest a book, publish to a picked vault
folder, force-quit and find everything still there._

_**Built 2026-12-09** on `m53-ios-host`, verified in WebKit and the simulator, **not yet on
the iPad**. The device run is `ios/RUNBOOK.md`; what was checked and how is in NOTES.md
"M53"._

_**Closed 2026-12-10** by the operator after three device runs (NOTES.md "M53 Verify"):
import (EPUB and PDF), reading, highlighting, asking with `chatgpt-signin` and with Gemini,
digests, and reload/restart all passed. ⚠️ **Publishing to a picked vault folder (RUNBOOK
step 7) was not reported as driven.** It is carried into M54's device run rather than left
unstated. The reader defects that run found are M53.5._

### M53.5 — The operator's first device run: reader follow-ups (web/, both hosts)

Reported 2026-12-09 (NOTES.md "M53 Verify"). These are web reader defects, not iOS-host
ones, so they are fixed in `web/` and verified on the desktop and on the iPad. Drive the app
for each (CLAUDE.md: a reading-surface change is verified by reading).

- [x] Books open as a spread by default (`spread_mode: auto`), and page numbers are on
      (`page_number_mode: book`). _Done 2026-12-09._
- [x] **Changing single ↔ spread applies at once, in the open book.** It applies today only
      on the next open, a boundary M12 chose because epub.js's `spread` is a `renderTo`
      option. Re-create the rendition at the current location (the CFI), or use
      `rendition.spread()` if it reflows correctly. Measure which one does before choosing.
      The pane width must change in the same render, or this produces the next item.
      _Done 2026-12-13: `rendition.spread()` reflows correctly once the gap is recomputed
      with it, so no re-creation. `ResourceRenderer.setSpread`, called from a layout effect
      so the mode and the pane width land in one commit. `applyGapForWidth` now holds the
      pre-relayout CFI across its debounce, which also fixed the top of the page being lost
      (NOTES "M53.5")._
- [x] **No garbled layout when single-page mode meets a spread-width pane.** The screenshot
      shows two ~380 px heavily justified columns in a full-width pane. Reproduce it on the
      desktop by toggling the setting with a book open, then reloading. Find which of
      `spreadMode` (read once per open), `effectivePaneWidth` (`useReaderPaneWidth`) and
      epub.js's own spread decision disagree.
      _Done 2026-12-13: epub.js's own decision was the odd one out. It turns spreads off only
      for `"none"`, and `"single"` was passed to it as it is (`epubSpreadSetting`)._
- [ ] **PDF, reflowed view: a swipe turns the page**, as the arrows already do.
      _2026-12-13: does not reproduce on the desktop (Chromium CDP touch, 14 swipes across
      three section boundaries of a generated text PDF). Needs the device: NOTES "M53.5"._
- [x] **PDF, scrolling view: page numbers show, and the chapter percentage moves** (it stays
      at 0% today).
      _Done 2026-12-13, for the reflowed view (the operator's answer).
      **Percentage:** a finger could not scroll the view at all. The section theme's
      `touch-action: none` (M31 C2, for the paged swipe) covered the whole scroller. On the
      desktop the wheel scrolled it, so this only showed with touch; reproduced with Chromium
      touch gestures. Fix in `sectionTouch.ts`: `pan-y` in the scrolled flow, plus a clipped
      section root, because iOS ignores the frame's `scrolling="no"`.
      **Page numbers:** a page is a screenful, beside the chapter % (decisions.md 2026-12-13,
      amending PDF.md §7.4). Confirm the touch half on the iPad: the simulator's WebDriver
      touch scrolls nothing, not even a plain div (NOTES "M53.5")._

_Acceptance: on the iPad and the desktop, toggle single ↔ spread with a book open, and the
page re-lays out at once with clean columns and no reopen. In a PDF's reflowed view, swipe to
turn a page. In its scrolling view, page numbers show and the percentage advances._

### M54 — iPad I5: The `WKWebView` pass

- [ ] Everything that differs from M31's Safari behaviour inside an installed app: the safe
      areas without Safari's chrome, the keyboard, the selection callout, the
      reduced-motion and lost-WebGL floors, and WebGL memory.
- [ ] Hidden-by-capability states look designed (no audio controls, no Claude presets).
- [ ] **Suppress iOS's text edit menu natively, leaving only the pill** (decided 2026-12-08,
      decisions.md "M50.5 §A"). A `WKWebView` subclass returns an empty menu from
      `buildMenu(with:)`. The selection handles stay. `web/` hides B2's coexistence placement
      through a host capability, never a platform check (IPAD.md §3.4). Confirm the menu
      stays empty for a selection inside epub.js's sandboxed section iframe.
      _Built 2026-12-10: `MarginaliaWebView` (CapacitorView.swift) empties the **context**
      menu only (the iPad's menu bar is built through the same method), and keeps it in an
      editable field so Paste survives (`ios/src/main/editMenu.ts` reports focus).
      `HostCapabilities.editMenu` replaces `HOST_SHOWS_EDIT_MENU`. Simulator build passes;
      the device check is RUNBOOK M54 steps 1–2._
- [ ] The page snapshot's transparent pixels (M50: 4.62%, `WKWebView` only). M50.5 A4 saw no
      hole in Safari after B5b (the root `<svg>` fix), which may have been the cause. Re-run M50's
      automated check inside the app: if it is now ~0%, close this.
      _2026-12-10: the check is installed in the app as `__marginaliaSnapshotProbe()`
      (`ios/src/main/snapshotProbe.ts`), run from Web Inspector: RUNBOOK M54 step 4._
- [x] Nothing may detect the iPad from the user agent: `WKWebView` reports a desktop Mac
      (`Macintosh; Intel Mac OS X 10_15_7`). _Audited 2026-12-10: no `userAgent`,
      `navigator.platform` or `maxTouchPoints` read anywhere in `web/src`._
- [ ] Carried from M53: publish to a picked vault folder on the device (RUNBOOK step 7),
      and confirm the bookmark survives a force-quit.

- [ ] **Verify:** run the acceptance below for real, on the app or device it names.

_Acceptance: M31's on-device acceptance list re-run inside the app, plus the two floors._

_The device run is `ios/RUNBOOK.md` "The M54 run"._

### M55 — iPad I6: Sync (Mac and iOS; paid Developer account required)

_**Postponed 2026-12-13:** runs after the device-feedback arc (M56–M62, below) closes.
Decided by the operator: the app experience comes first (decisions.md 2026-12-13)._

- [ ] Migration: `updated_at` where missing, `deleted_at` tombstones, and deletes that write
      tombstones.
- [ ] The merge engine in `core/`, tested on both `Db` implementations.
- [ ] Per-device log files, `blobs/`, and the schema-version guard.
- [ ] Triggers: on open, on close, on backgrounding.
- [ ] The iOS ubiquity-container plugin; the Mac's `fs` path; a sync setting, off by default.

- [ ] **Verify:** run the acceptance below for real, on the app or device it names.

_Acceptance (can fail): highlight on the iPad offline, delete a highlight on the Mac, reopen
the book on each, and both converge with no resurrected highlight and no duplicate. A device
on an older schema refuses newer data and says why. Pulling the same logs twice changes
nothing._

## Device-feedback arc — M56–M62 (scheduled 2026-12-13, runs before M55)

The operator spent 30–40 minutes in the iOS app on 2026-12-13 and listed what to improve.
That list comes before sync, so **M55 waits until this arc closes** (decisions.md 2026-12-13).
Everything here is in `web/` or `core/`, so each item is verified on the desktop **and** the
iPad. M54's open device steps run alongside, and M58 takes over its keyboard item.

**The order:** M56 holds the cheap fixes whose causes are known or findable. M57 is the
interaction the reader does most, the page turn. M58 and M59 are the reader's surfaces and the
desk's. M60–M62 are features, and M61 and M60 can run in either order. **The immersive reader
chrome is not in this arc.** That is the ribbons that roll in on a tap and lie over the page.
It goes to a Claude design session first, and nothing in M56–M62 constrains it.

### M56 — Device defects, with known or findable causes

- [x] **Covers on iOS.** *Cause (confirmed by reading):* `BookCover` loads
      `<img src="/api/resources/:id/cover">`. The iOS transport (`ios/src/main/transport.ts`)
      intercepts only `fetch` and XHR. An `<img>` goes to the real network, misses, and
      `onError` shows the lettered tile. `scene3d/useCoverTexture.ts` loads through three's
      `ImageLoader`, which is also an `<img>`. → Fetch the bytes and use an object URL,
      revoked on unmount. Do it in one helper that both consumers share. ⚠️ Don't patch
      `HTMLImageElement.src` in the iOS host: that would also catch every image epub.js's
      iframe loads. A `fetch` already works on both hosts, so `web/` doesn't bend to the host.
      `useCoverTexture`'s texel cap must still apply.
      _Done 2026-12-13: `library/coverImage.ts` (fetch → shared `Blob` cache → per-consumer
      object URL). Desktop: one request per book, every cover a `blob:` URL. The iPad check is
      the runbook's M56 run, step 1._
      _Device run 2026-12-14: covers load. Follow-up asked for and done: a book with no cover
      shows its **title** near the head of the board rather than a plain board or one letter.
      That applies to the DOM tile (`BookCover`) and the 3D board
      (`scene3d/titleCoverTexture.ts`, painted only once the cover is known to be missing,
      never while it loads). The reader strip's thumbnail is too small for a title, so it keeps
      the initial._
- [x] **An open highlight hides its own text.** The active mark lifts to `hoverFillOpacity`,
      which is 0.95 on paper. `highlightKinds.ts` claims the text stays legible *because* the
      mark is multiplied. *Probable cause (unverified):* the marks are an SVG pane in the parent
      document, laid over the section `<iframe>`. If WebKit doesn't blend a parent layer with a
      composited iframe's pixels, `multiply` becomes `normal`. That leaves a 95% block of colour
      over the text. *Diagnostic:* open the same highlight in desktop Safari and in Chrome. →
      **Fix, if confirmed:** paint the *active* mark behind the glyphs, inside the section
      iframe, with the CSS Custom Highlight API (`CSS.highlights`, `::highlight(mg-active)`,
      Safari 17.2+). Build it from the same `Range` the anchor resolves to. The SVG rect drops
      to resting opacity, and resting marks are unchanged. The operator wants a strong colour
      *and* text on top, and painting behind the glyphs is the only way to get both.
      *Fallback:* cap the active opacity at 0.5 where the blend doesn't composite.
      _2026-12-13: **not confirmed, so not fixed.** The blend composites over the iframe in
      Chromium, desktop WebKit and iOS Simulator Safari (paged and scrolled, real tap-to-open),
      and nothing between the mark and the page isolates it. Forcing `normal` reproduces what
      was reported. That leaves the Capacitor `WKWebView`: the runbook's M56 run, step 3
      (NOTES "M56")._
      _Device run 2026-12-14: **confirmed in the app.** `multiply` computes and the text is
      still hidden. Fix built as specified: `epub/activeMarkBehind.ts` paints the open mark
      with `::highlight(mg-active)` inside the section document, and the SVG rect stays at
      resting. Without the API the lift is capped at 0.5. Desktop WebKit, paper and ink: the
      mark paints behind the text and clears when the panel closes. The iPad re-check is the
      runbook's M56 run, step 3._
      _Second pass 2026-12-14: on the iPad the text showed only once the panel was dragged,
      because the `WKWebView` didn't repaint the section after the registry changed. Every
      paint and clear now forces a repaint (`nudgeRepaint`, NOTES "M56 follow-up")._
- [x] **Keycap hints only when a keyboard is attached.** No web API reports a hardware
      keyboard. *Rule:* `KeyCapAnchor` (`shortcuts/KeyCap.tsx`, the one place keycaps render)
      shows a keycap in two cases:
      - `(any-pointer: coarse)` is false. This is the desktop, and nothing changes there.
      - A physical `keydown` outside a text field has been seen this session.

      A soft keyboard's keydowns fire only inside fields, so they never count. Put the rule in
      one hook beside `settings/useCoarsePointer.ts`.
      _Done 2026-12-13: `settings/useKeyCapsShown.ts`; ReaderView's iframe keydown forwarder
      reports to it, because a key pressed in the page never reaches `window`._
- [x] **Narrow margins clip a half line at the foot of the page.** The line appears in the
      turn's snapshot but not while reading. So the line is in the DOM and something clips it
      on screen: **the reader loses text**, which makes this a correctness bug. *Cause not
      established; don't guess it in the fix.* *Candidates:* the stage's clip height and the
      column height epub.js lays out disagree, or the column height at narrow margins isn't
      what `readerGeometry.ts` assumes. *Diagnostic:* reproduce on the desktop at Narrow. Log
      the `.epubContainer` rect, the iframe's height and the body's column height, then find
      the one that disagrees. M62 depends on this fix.
      _Done 2026-12-13: the box and the column disagreed. `handleContainerResize` ignored
      height-only changes, so the column overhung a box that had shrunk. Reproduced as
      described, and fullscreen leaves a 120 px dead band. Separately, epub.js's rounded
      `clientHeight` made every column 0.19 px too tall. The height is now pinned like the
      width, and a height change takes epub.js's own resize path. Static Narrow never
      reproduced; what shrinks the box on the iPad is not established (NOTES "M56")._
- [x] **A linked quote ("link another passage") sometimes doesn't show in the panel.**
      *Cause unknown.* Reproduce on the desktop first. Is the `thread_anchors` row written but
      not shown (a refetch or render problem), or never written? Record which in NOTES.md
      before fixing it.
      _2026-12-13: **not reproduced on the desktop.** Both entries, same page, next page and
      next chapter, Chromium and WebKit: the row is written and shown every time. The panel
      only ever shows the primary quote, with a new link appearing in the count. The device
      check that tells "not shown" from "never written" is the runbook's M56 run, step 5
      (NOTES "M56")._
      _Device run 2026-12-14: building a new linked set works (written **and** shown, counted,
      numbered in book order). What failed was linking to an **existing** annotation, both
      ways. The panel hid "Add additional quotes" on a bare highlight, and a tap on another
      annotation's quote was refused by the 2026-09-01 no-merge rule. → Annotations now
      **merge** (decisions.md 2026-12-14). Tapping another annotation's quote merges the one
      being built into it. The reader is asked first when that annotation has a note or a
      conversation; otherwise it just merges. The button shows on every open annotation.
      Core `mergeThreads` + `POST /threads/:id/merge`; `reader/linkQuoteClick.ts` holds the
      tap rule. Driven in desktop WebKit: a bare add, a silent merge, and an asked merge
      through a linked anchor all end with every quote under the surviving annotation, its
      note kept. The iPad re-check is the runbook's M56 run, step 5._
      _Second pass 2026-12-14: the select/add banner left the page. It takes the reader
      strip's slot while the strip's controls stand down, and floats above the turning page
      in fullscreen. It no longer hides the page's top line or gets cut by a turn._

_Acceptance (iPad):_
- _Covers show on the Desk, the shelf and the list. A book with no cover shows its title._
- _An open highlight's text reads as clearly as plain text._
- _No keycap shows until a hardware keyboard is used, and one keypress brings them in._
- _The margin sweep passes. Page through a whole chapter at every margin and at the smallest
  and largest font size, in single and spread mode. Every page ends on a whole line, and the
  next page starts on the line after it._
- _A quote links to an existing annotation from either entry. A tap on another annotation's
  quote merges into it, asking first only when it has a note or a conversation._

### M57 — The page turn: instant start, sharp text, flicks

*Premise check on "use Metal":* WebKit's WebGL on iPadOS already runs on Metal (ANGLE's
Metal backend), and the curl is already a WebGL mesh (`PageFold3D`). The GPU isn't the
problem. The costs found so far are CPU work at the start of each gesture, and the capture
resolution.

- [ ] **No flash when a turn starts.** *Cause (by reading):* the snapshot is captured *when
      the gesture begins*. `usePageTurnAnimation.ts`'s `captureCardParts` calls
      `capturePageSnapshot`, then a foreignObject decode and a compose run, each under a
      timeout. Until that finishes the stage has nothing to show, which is the black frame
      (curl) and the soft bitmap (slide). *Not yet established:* which layer the black comes
      from, an untextured mesh or the raised canvas over a hidden live page. → **(1) Capture
      ahead.** When a turn settles and the page is idle, capture the current page and keep
      it. A relayout, a change of highlight, theme or font, or a resize throws it away.
      **(2) The live page stays visible until the turn's first textured frame has drawn.**
      With a cached capture, that is the gesture's first frame.
      ⚠️ PAGE_CURL.md §5 lists four lines in the capture that each exist because of a
      plausible but wrong bitmap. A cached capture must go through the same
      `capturePageSnapshot`, not a cheaper copy of it.
      ⚠️ NOTES "M54 long session" measured 1.26 GB held, and the jetsam limit is unknown. One
      2× spread on the largest iPad is about 22 MB. Keep **exactly one** capture, and drop it
      on `pagehide`.
- [ ] **Text stays sharp mid-slide.** *Cause:* `MAX_CAPTURE_SCALE = 1.5`
      (`pageSnapshot.ts:76`). On a 2× screen the slide shows a bitmap scaled up from 1.5×. →
      Capture at `devicePixelRatio`, capped at 2. Then re-run M54's
      `__marginaliaSnapshotProbe()`.
- [ ] **Frame rate: measure before changing anything** (OPUS.md, "measure the layer you're
      blaming"). On the iPad, record one curl and one slide in Web Inspector's Timelines. In
      NOTES.md, record where frames over 16.7 ms spend their time: script, React renders,
      layout or texture upload. Then fix the largest. *Hypotheses only:* allocation in
      `pageFold.ts`'s per-frame mesh update, and React state set on every pointer move.
- [ ] **A flick turns the page.** Today a turn commits only past a position
      (`HINGE_COMMIT_AT = 0.271` for the curl, 0.35 for the slide). → Compute release
      velocity from the last ~80 ms of pointer samples. A release commits when it passes the
      position threshold **or** when it moves at ≥ 0.6 px/ms in the turn's direction with at
      least 4% progress. Both numbers are starting points: tune them on the device and write
      the final values here. A fast flick also shortens the settle, so it never lands in slow
      motion. Write one pure function in `readerGeometry.ts` with unit tests. The curl, the
      slide and M59's scrubbed close all use it.

_Acceptance (iPad, screen-recorded at 60 fps and stepped through):_
- _20 turns in each mode show no black or soft frame when the turn starts._
- _Text mid-slide is as sharp as at rest._
- _A 2 cm flick turns the page in both modes, and a slow 2 cm drag doesn't._
- _Timelines shows no frame over 16.7 ms while the page is being dragged._

### M58 — The annotation panel, and fullscreen on the iPad

- [x] **The panel always opens inside the page.** It sometimes opens across the page edge,
      and sometimes can't be dragged. *Cause not established.* It corrects itself after a
      screenshot, which suggests the opening position is computed from a stale rect and only
      fixed by the next resize or `visualViewport` event. *Diagnostic:* on the device, log the
      opening position's inputs and where each one came from. → *Rule:* the opening position
      is clamped to the roam bounds when the panel mounts **and on every `visualViewport`
      resize**. Dragging is never disabled while the panel is open. The operator has two
      screenshots of a bad and a good opening; ask for them when this starts.
      _Built 2026-12-15; cause found by reading and confirmed by an A/B in WebKit and Chromium.
      The mount clamp measured the panel with `getBoundingClientRect()` while motion's
      `initial` pose (`scaleY: 0.06` about the top edge) was applied, so it saw a box ~6% of
      its height, decided it fit, and the panel then unfolded past the bounds. Low enough,
      the header (the only drag handle) went off the page too, which is "can't be dragged".
      Reduced motion never showed it. On `main`, highlights 82% and 95% down an 834px window
      opened with the panel's bottom at 968px. Now the clamp reads the untransformed box
      (`untransformedPanelRect`, offsets plus the drag offset), insets by 8px for the tilt,
      and re-runs on every window and `visualViewport` resize. Driven: four anchors × two
      browsers all open inside and drag; a window shrunk to 600px pulls an open panel in.
      Screenshots not yet asked for. They would confirm the device case is this one._
- [x] **Wider by default, and the whole panel scrolls when it is short.** Raise the default
      width by one step; choose the number against a spread leaf on an 11" iPad in landscape.
      When the panel's height is capped (keyboard up, or a small window), the panel body
      scrolls as one piece. The Ask button and the composer keep the `paper` register's
      minimum touch size (DESIGN.md, "The control system").
      _Built 2026-12-15: `min(24rem, …)` (384px, from 340). On an 11" spread leaf the text
      column measured 454px, so the panel covers one page and none of the other. The header
      and the composer are pinned, and `.body` (meta, note, conversation) is the one scroller
      and the part that gives up height. Send and Stop lost their `min-height: 0` and keep
      `sm`'s 32px, and the composer's field keeps two lines. Off the device the capped case
      was only exercised by shrinking the window. The keyboard case is the runbook's M58
      step 2._
- [x] **The quote opens collapsed to two lines.** A tap expands it, and another tap collapses
      it. This also frees height for the composer, which solves most of the keyboard problem.
      _Built 2026-12-15. The CSS already said two lines, but two things defeated it on the
      iPad. (1) The clamp was on the `<button>` itself, and WebKit does not lay a button's
      own box out as `-webkit-box`. It is on an inner `.quoteText` span now. (2) A touch drag
      started on the quote often ends with no click, which left `quoteDraggedRef` set, so the
      next plain tap was swallowed. The flag is now cleared at every pointerdown. Expanded, a
      long quote is capped at nine lines and scrolls; a touch there scrolls, not drags.
      Driven in WebKit: a 400-character quote opens at 2 lines, and tap/tap toggles it._
- [ ] **Keyboard fit**, taken over from M54. It is built but uncommitted, in
      `threads/keyboardFit.ts`. Verify it on the device with the three items above, since all
      four share the panel's bounds.
      _It was committed with M54 after all (on `main` before this arc). M58 changed only two
      inputs: the lift is measured from the untransformed box too, since the keyboard can rise
      mid-unfold, and the part that shrinks is `.body` now. Device-only: runbook M58 step 2._
- [ ] **Fullscreen becomes focus mode on hosts without real fullscreen.** *Premise check:*
      `WKWebView` doesn't enable element fullscreen, so on the iPad
      `document.documentElement.requestFullscreen` doesn't exist and the call does nothing
      (`useFullscreenChrome.ts:132`). The only thing that runs there is the **in-page layout
      change**, so the crash comes from that relayout, not from the API. *Cause not
      established.* *Leading candidate:* the system killing WebContent for memory, while the
      rendition, the snapshot and the 3D layers rebuild for the new pane width (NOTES "M54
      long session": 1.26 GB held). *Diagnostic:* reproduce it with the Xcode console
      attached, and tell "WebContent process terminated" (a jetsam kill) apart from a native
      exception. → **Decided:** a host capability `fullscreen`, true on the desktop and false
      in the iOS app. Where it is false, the button and its shortcut turn on **focus mode**,
      the existing `f` mode that hides marks without changing the layout. That is the lighter
      mode the operator asked for. ⚠️ If the cause is memory, fix it anyway: the immersive
      chrome the operator plans will relayout the same way.
      _Built 2026-12-15. `HostCapabilities.fullscreen`: true from the Node host, false from the
      iOS worker. A server that predates it omits it and is read as true. ReaderView routes the
      button, `f` in the window and `f` in the section iframe through one
      `handleFullscreenControl`. Without the capability it is focus mode, and the button reads
      "Hide notes" / "Show notes", pressed while on. **Premise corrected:** focus mode (it is
      `n`, not `f`) did change the layout. It unmounted the margin rail, which widened the stage
      from 1118 to 1162px and repaginated the book, the very relayout being avoided. The rail is
      now hidden and inert in focus mode, keeping its space (decisions.md 2026-12-15). Driven,
      Chromium and WebKit, with `/api/capabilities` answered as the iPad: the button and `f`
      toggle focus mode and the stage rect does not move. As the desktop: real fullscreen.
      **Open:** the crash's cause. The Xcode-attached diagnostic is the runbook's M58 step 4._

_Acceptance:_
- _Open 20 highlights at different places on the page, in single and spread mode, with the
  keyboard up and down. Every panel opens fully inside the page, can be dragged, and shows
  both the quote's first two lines and the composer._
- _On the iPad, the fullscreen button hides marks and changes no layout._
- _On the Mac, the button still enters real fullscreen._

### M59 — Desk, book and shelf: one object, one continuous motion

The spec is settled decision 14's continuity rules: "object permanence is a property of the
handoff, not of the animation."

- [x] **No duplicate book when it opens or closes.** Sometimes the opening book and its resting
      copy on the desk show at the same time. *Cause not established.* *Candidate:* the desk
      hides its copy on state that is set after the opening's first frame, or on a
      texture-ready event that races the opening. → *Rule:* the desk copy is hidden **in the
      same frame** in which the opening copy first draws. It is shown again only after the
      close's last frame. The handoff is one state change, not two effects. *Acceptance:* 30
      opens and closes recorded at 60 fps, and no frame shows both copies.
      _Built 2026-12-15; the candidate was right by reading. The opening set `departedBook`
      from a DOM `useEffect`, and the Desk *unmounted* its copy through a re-render in the
      canvas's own React root. Neither was tied to the frame in which the opening first drew,
      and showing the copy again was a remount (a frame with neither). Now `departedBook.ts`
      holds **claims**. `BookOpening3D` claims the book inside its first `useFrame` and
      releases it in a layout-effect cleanup, the commit that removes its copy. The put-down
      also claims from its mount, because its bridge picture already is the book. Surface
      copies are never unmounted: `useDepartedVisibility` writes `visible` (and asks for a
      shadow update) from a synchronous listener, so it lands before that frame's
      `gl.render`. Unit-tested. The 60 fps recording is the runbook's M59 step 1._
- [x] **Warm up before the tap.** `reader/preload.ts` already fetches the code chunk on the
      gesture before the tap. Extend it to the opening's textures (the cover and the spread
      capture), so the opening's first frame uploads nothing. Measure first, as in M57: record
      one opening in Timelines and name the slow frames.
      _Measured 2026-12-15 on the Mac's GPU (Chromium through ANGLE/Metal; headless SwiftShader
      spends ~210ms compositing every frame and can't name anything). NOTES "M59" has the
      table. **The premise didn't hold:** the first frame uploads nothing already, because
      the cover, the palette and the spine are cached and resident from the surface that drew
      them. The costs were elsewhere. (1) **Two shader links**, which were the largest costs:
      17ms at the landing, when the room's fade flips `transparent` on every material, and
      3–10ms when the printed spread first shows. Both are compiled ahead now: `FadingLayer`
      compiles its transparent variants in idle time 600ms after mount, and `BookOpening3D`
      compiles the spread's program at mount. Re-measured, ~1ms. (2) The spread's upload
      moved into its decode callback (`gl.initTexture`, 4.5ms, off any frame). (3) Not
      changed: the first frame is ~34ms of React committing `ReaderView`'s mount in the same
      commit as the overlay, and the landing capture rasterizes for ~20ms during the hold.
      `preload.ts` is unchanged: nothing it could warm was cold. The marks
      `marginalia:opening`, `marginalia:book3d:first-frame` and `marginalia:spread-upload` name
      the frames in Web Inspector's Timelines in any build. The iPad recording is the runbook's
      M59 step 2._
- [x] **Swiping down scrubs the close.** Today `isDepartureSwipe` (`readerGeometry.ts`)
      recognises the swipe and then plays a fixed animation. → The close becomes **one
      timeline**, driven by finger progress (`dy` over the swipe's travel) while the finger is
      down, and by the clock after release. Moving the finger back up opens the book again. On
      release, M57's position-or-velocity rule decides close or reopen. With reduced motion
      there is no scrubbing, only a crossfade on release.
      _Built 2026-12-15. A steep downward drag (24px, within 30° of vertical) declares a
      departure, and the reading pane follows the finger: `.stage` moves down and shrinks to
      55%, written per frame, never through React. The chrome fades with it. Progress is `dy`
      over two thirds of the page, so the commit position (0.5) is where the old discrete
      trigger fired. On a commit the pane is left where the finger put it, and `startPutDown`
      measures it there, so the put-down's bridge and 3D landing start from that rect (driven:
      the bridge's first frame is at the released pane's exact rect). On a reopen the clock
      springs it back. The capture starts at the declaration, so it is usually ready by
      release. **M57's rule is restated, not imported:** it lives on the unmerged M57 branch,
      so `departureScrub.ts` carries it on the vertical axis with M57's tuned numbers. When M57
      merges it should call `decideTurnRelease` (NOTES "M59"). The stage's own departure used
      to `navigate("/")` with no put-down. Both attachments now scrub. Driven with CDP touch in
      Chromium: down and back up reopens, a held drag past the threshold closes, a 120px flick
      at 1.85 px/ms closes, a short slow drag reopens. Reduced motion uses the old position
      test on release._
- [ ] **Desk ↔ shelf.** "The Desk" and "The Shelf" titles sit at the same screen position;
      today the shelf's sits too far right. The switch becomes a camera move or a crossfade
      instead of a cut. One screen in Claude design picks which.
      _Titles built 2026-12-15, measured: the Desk's page is full width and the shelf's was
      centred in 1100px, so the shelf's title sat at x=71 against the Desk's 24 on an 11"
      iPad, and at 230 on a 1512px Mac. The shelf is now full width like the Desk (both are
      rooms), and the list stays centred. Driven: Desk and Shelf both at x=24 in both browsers
      at both widths. **The switch is not built.** It waits on the design screen. A true
      crossfade would put two `CameraRig`s on the one canvas at once, and a dip would make a
      second caller of `useScene3DFade`, whose docstring limits it to the opening's handoff.
      Both are seam decisions, not implementation ones._

_Acceptance: the per-item criteria above. In addition, stopping a finger mid-swipe holds the
book half-closed, and moving it back up reopens the book._

### M60 — Publish: progress you can see, and more to publish

- [x] **The tasks tray shows what happened.** A publish row in `jobs/TasksTray.tsx` shows:
      - its stage (extracting concepts, then writing notes)
      - a count of notes written so far, out of the total
      - on failure, the `detail` the routes already return (added in M54), shown until the
        row is dismissed

      Every other job that fails shows its reason the same way.
      _Built 2026-12-15. Publish is now a registry job (`kind: "publish"`), so it has a tray row
      and a toast like a digest. Progress reads "Extracting concepts · 2 of 7", then "Writing
      notes · 5 of 7". A finished job carries a `summary`. Every failure goes through core's
      `jobFailureReason`, so a provider error reads as a sentence, followed by the provider's
      own words. A finished row has × and stays until dismissed; the dismissal is remembered in
      localStorage. Found live: `registerStarted`'s stub overwrote a job the stream had already
      finished, so a fast publish read "Working…" for up to 15s. The stub now never replaces a
      known job. Device check: runbook M60 step 1._
- [x] **Choose what to publish.** A publish sheet sets what goes to the vault, remembered per
      book:
      - annotations (what publishes today)
      - **quotes**, optionally only some highlight kinds (publishing "by colour" means by kind
        slot, decision 16)
      - the **digest**, for the book and for each chapter
      - the **thematic** layer

      Each one is a deterministic projection the compiler writes from stored rows (decisions 2
      and 6). Raw thread transcripts are still never published (decision 7). Write the shapes
      of the quote and digest notes into SPEC.md before writing code.
      _Built 2026-12-15. The shapes went into SPEC "What to publish" first: `Quotes.md`, `Digest.md`
      plus `Chapters/NN - <label>.md`, and `Themes.md`, all under the book's Readings folder, with
      `_Book.md` linking them under "Also published". One sheet (`library/PublishSheet.tsx`)
      serves all five Publish controls. Its choice is stored as it's made, on
      `resource_ai_settings.publish_options` (migration 46). Four calls this entry left open were
      made in decisions.md 2026-12-15, for review: the projections take the spoiler mask; a note
      edited in the vault is skipped, not overwritten (`vault_projections` ledger); the reader's
      own note isn't published; and a book with no choice still publishes annotations only._

_Acceptance:_
- _Publish a digested book with each option on its own and with all of them, and diff the
  vault each time._
- _Publishing twice in a row changes nothing._
- _A forced failure shows its reason in the tray._

### M61 — Settings, laid out for the iPad (and the Mac)

- [x] On the iPad the sheet is wider and laid out for landscape first. The sidebar stays in
      place while a tab's content scrolls.
      _Built 2026-12-15. The sheet is 60rem wide (960px; the whole width less 3rem on a narrower
      screen) and never scrolls itself. Only the page area beside the dividers does._
- [x] **No Save button.** Every control applies when it changes; a text field applies on blur
      or after a debounce. The Reading tab previews live in the open book. ⚠️ *The exception:*
      a provider's key or endpoint is validated before it applies, and the field says so.
      _Built 2026-12-15. `update` PUTs each change at once, serialised; the vault path waits for a
      600ms pause or for its blur. A quiet "Saved" line replaces the bar. The book re-lays out
      behind the sheet (measured: iframe 674 → 562 → 706px wide across Normal → Generous →
      Narrow), and on Reading and Highlights the backdrop clears so that can be seen. Provider
      profiles: "Check & save" runs the test call first. A failure keeps the old profile and
      offers "Save anyway", for a local server that isn't up yet._
- [x] **Highlight kinds become four squircle tiles** in each kind's colour. A long-press (touch)
      or a double-click opens the rename. Per decision 16 the label can be renamed and the hue
      can't, so a tile never offers a colour picker.
      _Built 2026-12-15 as a Highlights divider of its own, since the acceptance names one.
      Enter/F2 also renames, so the keyboard isn't left out. Escape cancels the rename without
      closing the sheet. Long-press is device-only: Playwright's WebKit can't hold a touch.
      Runbook M61 step 2._
- [x] **A denser layout.** The query and digest model selects sit side by side. Any two related
      controls go on one row when both fit at the sheet's width.
      _Built 2026-12-15. Pairs: layout | page turn, margins | page numbers, cursor | ink trail, and
      query | digest. A role whose profile editor is open takes the whole row. The CLI accounts
      block moved below the roles: it's once per machine, and it was pushing both selects below
      the fold._

_Acceptance:_
- _Every setting takes effect without a Save._
- _On an 11" iPad in landscape, the Reading and Highlights tabs fit without scrolling._
- _The sidebar stays visible at the bottom of the longest tab._

### M62 — Type and margins by touch

Depends on M56's half-line fix: continuous margins multiply the page geometries that bug
lives in.

- [ ] Lower the font scale's minimum to **0.70**.
- [ ] **One two-finger gesture, two axes.** Spreading or closing the fingers sets the text size,
      with a live preview, as it does today. While both fingers stay down, moving them up or
      down together sets the margins, and an overlay draws the edges of the text column. The
      gesture locks to whichever axis moves past a dead zone first; after that, either axis
      can still change. The math is pure and lives in `readerGeometry.ts`, as
      `pinchFontScale` does.
- [ ] **Margins become a value instead of four presets**, quantised to steps.
      `computeReaderGap` still keeps the outer margin and the spread gutter separate. The
      stored setting migrates: each preset maps to the width it has today. In the Reading tab,
      a slider replaces the four buttons.

_Acceptance:_
- _M56's margin sweep passes at font scale 0.70 and at every margin step._
- _One touch can change both size and margins, and it never starts a page turn or a
  selection._
- _Relaunching the app restores both values._

## Parked (post-v1.5) — recorded so they aren't relitigated

- LLM note supplementation: a pass that reviews highlight notes/tags, responds
  inline with supplementary detail, and proposes concept tags (persisted in SQLite)
  to power concept-level search across the library. "LLM proposes, code disposes."
  (decisions.md 2026-07-19)
- Vault-concept filtering on the scan (depends on the above).
- Notepad v2 "drift" brainstorm surface; sound design; Markdown format.
  _(PDF was parked here until 2026-09-03, when it was scoped as **M39–M41** — see
  decisions.md that date and `docs/marginalia/PDF.md`. No longer parked. Markdown
  remains parked and is unrelated to that arc.)_
  _(The `claudeAgent` subscription provider was parked here on 2026-07-17 but was
  un-parked and shipped on 2026-07-19 — see that decisions.md entry and
  `server/src/llm/claudeAgent.ts`. No longer parked.)_

## Future arcs (v2+) — shape decided, not scheduled

Recorded 2026-07-27 so the shape is settled before anyone starts and the real gate on
each is visible. Full reasoning: decisions.md 2026-07-27, "Future arcs". **These are
not milestones — do not start them from this list.**

- **Drawing on pages.** Strokes anchor to a **spine section in that section's own flow
  coordinates**, never to a page — pages aren't durable (font size, window width, the
  M14 margin setting, and spread mode all repaginate), so a page-anchored stroke is
  guaranteed to rot. Stored per section as simplified, quantized, gzipped SVG path data,
  one row per section that has drawings, fetched on section load exactly as highlights
  already are — so drawing on one page cannot grow the rest of the book's metadata.
  Explicitly **rejected**: rendering pages as images to draw on, which would destroy
  selection, highlighting, search, and reflow. Split into two independent projects:
  pointer-drawing on the desktop is buildable today; the iPad/Pencil version waits for the
  iPad app (`IPAD.md`, which needs no native drawing shell: Pencil arrives as Pointer Events
  with pressure and tilt). The old gate here, undoing the loopback binding, was stale
  (decisions.md 2026-08-27).
- **Notebook chat.** Must be framed as "**the notepad is the prompt**" — a chat scoped
  to the notepad's contents (plus, optionally, the book behind it), anchored to
  something the reader wrote. A free-floating chat box contradicts a standing discipline
  ("the highlight is the prompt") and would need that rule overturned deliberately in
  CLAUDE.md, not by drift.
- **The spotlight as a literal torch** (decisions.md 2026-07-29). A cartoon flashlight
  beam on the scan, aimed by click-drag along the timeline and widened/narrowed by
  up/down — iOS-18-flashlight-style, drawn for the VHS/CRT aesthetic. However it looks,
  it is still a *range picker* and must resolve to whole chapters (M17's storage unit),
  with the numeric readout remaining the canonical keyboard path. Trap: a torch drawn
  inside M18's warped base layer must be positioned through the **same barrel mapping**
  as the heat bands, or the beam points somewhere other than where it lands.
- **A scrolling manuscript mode** — **scheduled 2026-09-03 as M40 §C.** No longer a
  future arc. The analysis recorded here still stands and moved to `docs/marginalia/PDF.md`
  §7.4: it reopens PRODUCT.md's "pagination won", it is a second reading mode rather than a
  toggle because every reader effect since M10 assumes pages, and highlights/anchoring carry
  over while almost nothing else does. The question this entry left open — per-section
  `flow: "scrolled-doc"` versus the continuous cross-chapter manager — **is now decided in
  favour of per-section**, on the grounds that the app is chapter-shaped in four places that
  infinite scroll would dissolve. What changed to make it buildable is M40's renderer seam:
  in July this meant another branch inside `ReaderView`; now it is a capability profile.
- **A speed reader (RSVP)**, framed as accessibility (decisions.md 2026-07-29). Must
  reuse M21's sentence/word segmenter rather than growing a second chunker, and must save
  position through the existing reading-position path so reading, listening, and
  speed-reading never lose each other's place. Comes with requirements, not just a WPM
  slider: instant pause-to-annotate, rewind by sentence, wide speed range, and a
  lower-intensity alternative in the same feature (moving line-guide or bionic-style
  emphasis) since RSVP helps some readers and harms others. "Lines per minute" is a
  teleprompter and depends on the scrolling mode above.
- **The evidence board.** Corkboard, pins, physics ropes, tabs. Two rulings: it is an
  **extension of the Desk, not a fourth room** (it hangs on the wall above the desk,
  keeping "three rooms, one building" intact), and it is a **view over data that already
  exists** — nodes are concepts from the vault compiler, highlights, books, and notepad
  fragments; edges are the concept links code already computes at distill time. A board
  with no data behind it would encode nothing, which DESIGN.md's anti-goals rule out.
  Rope physics is verlet integration on canvas 2D — no engine, no WebGL, following the
  page fold's precedent.

// M49 §C measurement gate: per-frame cost of the Desk, CPU + GPU.
//
// How to use (any machine, including the Mac):
//   1. Open the app on the Desk with ~30 books (an isolated library is safest:
//      `MARGINALIA_DATA_DIR=/tmp/m49 pnpm dev`, then
//      `COUNT=30 node ../scripts/testing/gen-and-import-epubs.cjs` from server/, which is
//      local-only — any 30 books will do).
//   2. Paste it into the DevTools console once the Desk is showing (or inject
//      it before load with Playwright's `context.addInitScript`, which is how
//      the Linux numbers were taken). Either works: R3F looks up
//      `requestAnimationFrame` afresh every frame, and `start()` picks up the
//      WebGL contexts that already exist.
//   3. `__frameProbe.start()`, do the thing (sit idle 4s / drag a book in
//      circles / scroll up and down), `__frameProbe.stop()`,
//      `__frameProbe.report()` → { frames, p50, p90, max, intervalP90 } in ms.
//
// It times every rAF callback, grouped by frame, and calls gl.finish() inside
// the timed region so the number includes the GPU draining its queue — not
// just command submission. `intervalP90` is the display cadence, which a fast
// frame cannot beat (16.7ms at 60Hz); `p90` is the cost that the budget is
// about. Numbers and method: NOTES.md "M49 §C".
(() => {
  const FINISH = true;
  const gls = [];
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = origGetContext.call(this, type, ...rest);
    if (ctx && (type === "webgl2" || type === "webgl") && !gls.includes(ctx)) gls.push(ctx);
    return ctx;
  };
  const frames = new Map();
  let recording = false;
  const origRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) =>
    origRaf((ts) => {
      if (!recording) return cb(ts);
      const t0 = performance.now();
      try { cb(ts); } finally {
        if (FINISH) for (const gl of gls) if (!gl.isContextLost()) gl.finish();
        frames.set(ts, (frames.get(ts) ?? 0) + performance.now() - t0);
      }
    });
  const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
  window.__frameProbe = {
    start() {
      for (const canvas of document.querySelectorAll("canvas")) {
        // Asking an existing canvas for its own context type returns that
        // context; asking for the other type returns null.
        const ctx = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
        if (ctx && !gls.includes(ctx)) gls.push(ctx);
      }
      frames.clear();
      recording = true;
    },
    stop() { recording = false; },
    report() {
      const xs = [...frames.values()];
      const ts = [...frames.keys()].sort((a, b) => a - b);
      const gaps = ts.slice(1).map((t, i) => t - ts[i]);
      return { frames: xs.length, p50: +pct(xs, 50).toFixed(2), p90: +pct(xs, 90).toFixed(2), max: +Math.max(...xs).toFixed(2), intervalP90: gaps.length ? +pct(gaps, 90).toFixed(2) : null };
    },
  };
})();

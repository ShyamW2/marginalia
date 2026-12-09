/**
 * What the page shows while the Worker opens the library, before React exists.
 * Plain DOM in theme.css's paper and ink colours, because the app's own
 * stylesheet has not loaded yet.
 *
 * - `opening`: nothing at all. It normally takes milliseconds, and a flash of a
 *   splash is worse than none.
 * - `busy`: the SAH pool's files are still locked by a page that is going away
 *   (decisions.md 2026-12-08 latest). The library is waited for, never shown
 *   empty, and the reader is told why.
 * - `failed`: storage is unavailable for a reason retrying will not fix.
 */
import type { BootState } from "../shared/protocol.js";

const STYLE = `
#marginalia-boot {
  position: fixed; inset: 0; z-index: 2000;
  display: grid; place-items: center;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  background: #faf7f0; color: #2a2620;
  font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
  opacity: 0; transition: opacity 240ms ease;
}
#marginalia-boot[data-shown] { opacity: 1; }
#marginalia-boot .card { max-width: 26rem; text-align: center; line-height: 1.5; }
#marginalia-boot h1 { font-size: 1.35rem; font-weight: 500; margin: 0 0 0.5rem; }
#marginalia-boot p { margin: 0; color: #6b6559; font-size: 1rem; }
#marginalia-boot .dots { display: inline-flex; gap: 0.35rem; margin-top: 1.1rem; }
#marginalia-boot .dots span {
  width: 0.4rem; height: 0.4rem; border-radius: 50%; background: #8a5a3b; opacity: 0.25;
  animation: marginalia-boot-pulse 1.4s ease-in-out infinite;
}
#marginalia-boot .dots span:nth-child(2) { animation-delay: 0.2s; }
#marginalia-boot .dots span:nth-child(3) { animation-delay: 0.4s; }
@keyframes marginalia-boot-pulse { 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  #marginalia-boot, #marginalia-boot .dots span { transition: none; animation: none; opacity: 0.6; }
  #marginalia-boot[data-shown] { opacity: 1; }
}
@media (prefers-color-scheme: dark) {
  #marginalia-boot { background: #1c1a17; color: #e8e2d4; }
  #marginalia-boot p { color: #9a9284; }
  #marginalia-boot .dots span { background: #d9a56c; }
}
`;

let root: HTMLElement | undefined;

function ensureRoot(): HTMLElement {
  if (root) return root;
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.appendChild(style);
  root = document.createElement("div");
  root.id = "marginalia-boot";
  root.setAttribute("role", "status");
  root.setAttribute("aria-live", "polite");
  document.body.appendChild(root);
  requestAnimationFrame(() => root?.setAttribute("data-shown", ""));
  return root;
}

export function showBootState(state: BootState): void {
  if (state.phase === "opening") return;
  if (state.phase === "ready") {
    if (!root) return;
    const leaving = root;
    root = undefined;
    leaving.removeAttribute("data-shown");
    setTimeout(() => leaving.remove(), 260);
    return;
  }
  const el = ensureRoot();
  if (state.phase === "busy") {
    el.innerHTML = `<div class="card"><h1>Your library is busy</h1>
      <p>Marginalia is still closing it from a moment ago. It will open by itself in a few seconds.</p>
      <div class="dots" aria-hidden="true"><span></span><span></span><span></span></div></div>`;
  } else {
    el.innerHTML = `<div class="card"><h1>Your library could not be opened</h1>
      <p>Nothing has been lost or replaced. Close Marginalia from the app switcher and open it again.</p></div>`;
    const detail = document.createElement("p");
    detail.style.cssText = "margin-top:1rem;font:12px ui-monospace,monospace;opacity:.6";
    detail.textContent = state.error;
    el.querySelector(".card")?.appendChild(detail);
  }
}

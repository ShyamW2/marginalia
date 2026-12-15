import { useCallback, useRef, type RefObject } from "react";
import { animate } from "motion/react";
import { capturePageSnapshot } from "./pageSnapshot.js";
import { isDepartureSwipe } from "./readerGeometry.js";
import type { DepartureDrag } from "./touchGesture.js";
import {
  DEPARTURE_REOPEN_MS,
  decideDepartureRelease,
  departurePose,
  departureProgress,
  pushVerticalSample,
  releaseVelocityY,
  type VerticalSample,
} from "./departureScrub.js";

interface DepartureScrubOptions {
  /** The reading pane: what follows the finger, and what the put-down then
   * measures its starting rect from. */
  stageRef: RefObject<HTMLDivElement | null>;
  /** The reader's root. Carries `--departure-fade` for the chrome. */
  wrapperRef: RefObject<HTMLDivElement | null>;
  /** The page card's height in viewport px: the scale the travel is read on. */
  getPageHeight: () => number;
  /** Read at the start of each gesture. */
  reducedMotion: () => boolean;
  /** Whether the reader may be left right now (no selection, no field being
   * edited, no turn running). */
  canDepart: () => boolean;
  /** Close. `capture` is the pane's snapshot, started when the departure was
   * declared so that it is usually ready by release; null under reduced
   * motion, where there is no picture to carry. */
  onCommit: (capture: Promise<string | null> | null) => void;
}

/**
 * M59 "swiping down scrubs the close": the DOM half of the scrubbed departure.
 * `departureScrub.ts` has the arithmetic and the reasoning.
 *
 * While the finger is down the reading pane itself moves: a transform written
 * straight to `.stage` on each animation frame, never a React render, the same
 * rule the turn's slide follows. On a commit the pane is left exactly where
 * the finger put it, and `startPutDown` measures it there, so the put-down's
 * bridge picture and its 3D landing start from that rect rather than from the
 * open pane. Finger and clock are one timeline. On a reopen the clock springs
 * the pane back to 0.
 *
 * Reduced motion: nothing moves under the finger. On release the old position
 * test (`isDepartureSwipe`) decides, and the put-down is then its own reduced
 * motion crossfade.
 */
export function useDepartureScrub(options: DepartureScrubOptions): (down: { x: number; y: number }) => DepartureDrag | null {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  return useCallback((down: { x: number; y: number }): DepartureDrag | null => {
    const { stageRef, wrapperRef, getPageHeight, reducedMotion, canDepart, onCommit } = optionsRef.current;
    const stage = stageRef.current;
    if (!stage || !canDepart()) return null;
    const wrapper = wrapperRef.current;
    const pageHeight = getPageHeight();
    const reduced = reducedMotion();
    const samples: VerticalSample[] = [];
    let dx = 0;
    let dy = 0;
    let progress = 0;
    let frame = 0;
    let finished = false;
    let reopen: { stop: () => void } | null = null;

    // Started now, while the pane is still almost at rest, so a quick flick
    // does not land on blank paper. A capture reads the section's own layout
    // (`clientWidth`/`offsetWidth`), so the transform does not distort it.
    const capture = reduced ? null : capturePageSnapshot(stage);

    function apply(p: number) {
      const pose = departurePose(p, pageHeight);
      if (!stage) return;
      stage.style.transform = p > 0 ? `translateY(${pose.translateY}px) scale(${pose.scale})` : "";
      wrapper?.style.setProperty("--departure-fade", String(pose.chromeFade));
    }

    function clear() {
      cancelAnimationFrame(frame);
      if (stage) {
        stage.style.transform = "";
        stage.style.willChange = "";
        stage.style.transformOrigin = "";
      }
      if (wrapper) {
        wrapper.style.removeProperty("--departure-fade");
        delete wrapper.dataset.departing;
      }
    }

    if (!reduced) {
      stage.style.willChange = "transform";
      stage.style.transformOrigin = "50% 50%";
      if (wrapper) wrapper.dataset.departing = "";
    }

    function reopenFrom(p: number, settleScale: number) {
      if (p <= 0) {
        clear();
        return;
      }
      reopen = animate(p, 0, {
        duration: (DEPARTURE_REOPEN_MS * settleScale) / 1000,
        ease: [0.2, 0.8, 0.2, 1],
        onUpdate: apply,
        onComplete: clear,
      });
    }

    return {
      move(x, y) {
        if (finished) return;
        dx = x - down.x;
        dy = y - down.y;
        pushVerticalSample(samples, { y, t: performance.now() });
        if (reduced) return;
        progress = departureProgress(dy, pageHeight);
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => apply(progress));
      },
      end() {
        if (finished) return;
        finished = true;
        cancelAnimationFrame(frame);
        if (reduced) {
          if (isDepartureSwipe(dx, dy, pageHeight) && canDepart()) onCommit(null);
          return;
        }
        const velocityY = releaseVelocityY(samples, performance.now());
        const decision = decideDepartureRelease({ progress, velocityY });
        if (import.meta.env.DEV) {
          console.info(
            `departure release: v=${velocityY.toFixed(2)} progress=${progress.toFixed(3)} → ${decision.commit ? "close" : "reopen"}`,
          );
        }
        if (decision.commit && canDepart()) {
          // The pane stays where the finger left it. The put-down measures it
          // there, and the route change takes this reader away underneath.
          apply(progress);
          onCommit(capture);
          return;
        }
        reopenFrom(progress, decision.settleScale);
      },
      cancel() {
        if (finished) {
          reopen?.stop();
          clear();
          return;
        }
        finished = true;
        reopenFrom(progress, 1);
      },
    };
  }, []);
}

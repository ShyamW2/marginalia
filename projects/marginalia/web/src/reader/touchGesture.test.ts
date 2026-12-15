import { describe, expect, it, vi } from "vitest";
import {
  freshTouchGestureState,
  handleTouchCancel,
  handleTouchEnd,
  handleTouchMove,
  handleTouchStart,
  type TouchGestureCallbacks,
} from "./touchGesture.js";
import { DECLARE_SWIPE_PX, DECLARE_TOUCH_DRAG_PX } from "./readerGeometry.js";

type Pt = { id?: number; x: number; y: number };

function touches(...pts: Pt[]): TouchList {
  const list = pts.map((p, i) => ({ identifier: p.id ?? i, clientX: p.x, clientY: p.y }) as Touch);
  return Object.assign(list, { item: (i: number) => list[i] ?? null }) as unknown as TouchList;
}

function setup(overrides: Partial<TouchGestureCallbacks> = {}) {
  const drag = { move: vi.fn(), end: vi.fn(), cancel: vi.fn() };
  const departure = { move: vi.fn(), end: vi.fn(), cancel: vi.fn() };
  const callbacks: TouchGestureCallbacks = {
    hasLiveSelection: () => false,
    allowTurnGestures: () => true,
    isEditingSomewhere: () => false,
    isMidTurn: () => false,
    getPageHeight: () => 900,
    toViewport: (x, y) => ({ x, y }),
    fontScale: () => 1,
    scaleMin: () => 0.5,
    scaleMax: () => 2,
    beginDrag: vi.fn(() => drag),
    isOuterEdge: () => false,
    canTrackTurn: () => true,
    onCommitTurn: vi.fn(),
    beginDeparture: vi.fn(() => departure),
    onTap: vi.fn(),
    onPinchPreview: vi.fn(),
    onPinchCommit: vi.fn(),
    onPinchEnd: vi.fn(),
    ...overrides,
  };
  return { state: freshTouchGestureState(), callbacks, drag, departure };
}

describe("touch state machine (M31 C, M50.5 B3)", () => {
  it("a tap never turns: no drag, and onTap fires", () => {
    const { state, callbacks } = setup();
    handleTouchStart(state, touches({ x: 400, y: 400 }), callbacks);
    handleTouchEnd(state, callbacks);
    expect(callbacks.beginDrag).not.toHaveBeenCalled();
    expect(callbacks.onTap).toHaveBeenCalledOnce();
  });

  it("on the text, a few px of settling does not lift the page", () => {
    const { state, callbacks } = setup();
    handleTouchStart(state, touches({ x: 400, y: 400 }), callbacks);
    handleTouchMove(state, touches({ x: 400 - (DECLARE_TOUCH_DRAG_PX - 1), y: 401 }), callbacks);
    expect(callbacks.beginDrag).not.toHaveBeenCalled();
  });

  it("a declared horizontal drag starts the grab-drag at the touch point, then the page follows the finger", () => {
    const { state, callbacks, drag } = setup();
    handleTouchStart(state, touches({ x: 400, y: 300 }), callbacks);
    expect(handleTouchMove(state, touches({ x: 388, y: 302 }), callbacks)).toBe(true);
    expect(callbacks.beginDrag).toHaveBeenCalledWith("next", { x: 400, y: 300 }, { x: 388, y: 302 });

    expect(handleTouchMove(state, touches({ x: 250, y: 310 }), callbacks)).toBe(true);
    expect(handleTouchMove(state, touches({ x: 120, y: 330 }), callbacks)).toBe(true);
    expect(drag.move).toHaveBeenNthCalledWith(1, 250, 310);
    expect(drag.move).toHaveBeenNthCalledWith(2, 120, 330);

    handleTouchEnd(state, callbacks);
    expect(drag.end).toHaveBeenCalledOnce();
    expect(drag.cancel).not.toHaveBeenCalled();
    expect(callbacks.onTap).not.toHaveBeenCalled();
    expect(callbacks.beginDrag).toHaveBeenCalledOnce();
  });

  it("dragging right turns back", () => {
    const { state, callbacks } = setup();
    handleTouchStart(state, touches({ x: 100, y: 300 }), callbacks);
    handleTouchMove(state, touches({ x: 112, y: 300 }), callbacks);
    expect(callbacks.beginDrag).toHaveBeenCalledWith("prev", expect.anything(), expect.anything());
  });

  it("at the outer edge the corner lifts on the first few px", () => {
    const { state, callbacks } = setup({ isOuterEdge: () => true });
    handleTouchStart(state, touches({ x: 800, y: 300 }), callbacks);
    handleTouchMove(state, touches({ x: 797, y: 300 }), callbacks);
    expect(callbacks.beginDrag).toHaveBeenCalledWith("next", { x: 800, y: 300 }, { x: 797, y: 300 });
  });

  it("points reach the gesture in viewport px (the section iframe's offset added)", () => {
    const { state, callbacks, drag } = setup({ toViewport: (x, y) => ({ x: x + 100, y: y + 50 }) });
    handleTouchStart(state, touches({ x: 300, y: 200 }), callbacks);
    handleTouchMove(state, touches({ x: 280, y: 200 }), callbacks);
    handleTouchMove(state, touches({ x: 200, y: 210 }), callbacks);
    expect(callbacks.beginDrag).toHaveBeenCalledWith("next", { x: 400, y: 250 }, { x: 380, y: 250 });
    expect(drag.move).toHaveBeenCalledWith(300, 260);
  });

  it("a live selection disarms the drag for the rest of that touch (C5)", () => {
    let selected = false;
    const { state, callbacks } = setup({ hasLiveSelection: () => selected });
    handleTouchStart(state, touches({ x: 400, y: 300 }), callbacks);
    selected = true;
    expect(handleTouchMove(state, touches({ x: 399, y: 300 }), callbacks)).toBe(false);
    expect(handleTouchMove(state, touches({ x: 300, y: 300 }), callbacks)).toBe(false);
    handleTouchEnd(state, callbacks);
    expect(callbacks.beginDrag).not.toHaveBeenCalled();
    expect(callbacks.onTap).not.toHaveBeenCalled();
  });

  it("a second finger cancels a live drag and becomes a pinch (C6)", () => {
    const { state, callbacks, drag } = setup();
    handleTouchStart(state, touches({ id: 1, x: 400, y: 300 }), callbacks);
    handleTouchMove(state, touches({ id: 1, x: 380, y: 300 }), callbacks);
    handleTouchStart(state, touches({ id: 1, x: 380, y: 300 }, { id: 2, x: 500, y: 500 }), callbacks);
    expect(drag.cancel).toHaveBeenCalledOnce();
    handleTouchMove(state, touches({ id: 1, x: 360, y: 280 }, { id: 2, x: 540, y: 540 }), callbacks);
    expect(callbacks.onPinchPreview).toHaveBeenCalled();
    expect(drag.move).not.toHaveBeenCalled();
    handleTouchEnd(state, callbacks);
    expect(drag.end).not.toHaveBeenCalled();
  });

  it("a steep downward drag scrubs the close, and never starts a turn (C9, M59)", () => {
    const { state, callbacks, departure } = setup();
    handleTouchStart(state, touches({ x: 400, y: 100 }), callbacks);
    handleTouchMove(state, touches({ x: 405, y: 200 }), callbacks);
    expect(callbacks.beginDeparture).toHaveBeenCalledWith({ x: 400, y: 100 });
    expect(departure.move).toHaveBeenLastCalledWith(405, 200);
    // Back up, then down again: every move goes to the scrub.
    handleTouchMove(state, touches({ x: 405, y: 120 }), callbacks);
    handleTouchMove(state, touches({ x: 410, y: 420 }), callbacks);
    expect(departure.move).toHaveBeenLastCalledWith(410, 420);
    expect(departure.end).not.toHaveBeenCalled();
    handleTouchEnd(state, callbacks);
    expect(departure.end).toHaveBeenCalledOnce();
    expect(callbacks.beginDrag).not.toHaveBeenCalled();
    expect(callbacks.onTap).not.toHaveBeenCalled();
  });

  it("a short downward drag is not a departure yet", () => {
    const { state, callbacks } = setup();
    handleTouchStart(state, touches({ x: 400, y: 100 }), callbacks);
    handleTouchMove(state, touches({ x: 401, y: 118 }), callbacks);
    expect(callbacks.beginDeparture).not.toHaveBeenCalled();
  });

  it("an upward drag never departs", () => {
    const { state, callbacks } = setup();
    handleTouchStart(state, touches({ x: 400, y: 500 }), callbacks);
    handleTouchMove(state, touches({ x: 400, y: 300 }), callbacks);
    expect(callbacks.beginDeparture).not.toHaveBeenCalled();
  });

  it("no departure while a field is being edited", () => {
    const { state, callbacks } = setup({ isEditingSomewhere: () => true });
    handleTouchStart(state, touches({ x: 400, y: 100 }), callbacks);
    handleTouchMove(state, touches({ x: 400, y: 300 }), callbacks);
    expect(callbacks.beginDeparture).not.toHaveBeenCalled();
  });

  it("a second finger or a system cancel reopens a scrubbed close", () => {
    const first = setup();
    handleTouchStart(first.state, touches({ x: 400, y: 100 }), first.callbacks);
    handleTouchMove(first.state, touches({ x: 400, y: 200 }), first.callbacks);
    handleTouchStart(first.state, touches({ id: 0, x: 400, y: 200 }, { id: 1, x: 600, y: 300 }), first.callbacks);
    expect(first.departure.cancel).toHaveBeenCalledOnce();

    const second = setup();
    handleTouchStart(second.state, touches({ x: 400, y: 100 }), second.callbacks);
    handleTouchMove(second.state, touches({ x: 400, y: 200 }), second.callbacks);
    handleTouchCancel(second.state, second.callbacks);
    expect(second.departure.cancel).toHaveBeenCalledOnce();
    expect(second.departure.end).not.toHaveBeenCalled();
  });

  it("a system cancel during a drag lets the page fall back", () => {
    const { state, callbacks, drag } = setup();
    handleTouchStart(state, touches({ x: 400, y: 300 }), callbacks);
    handleTouchMove(state, touches({ x: 380, y: 300 }), callbacks);
    handleTouchCancel(state, callbacks);
    expect(drag.cancel).toHaveBeenCalledOnce();
    expect(state.drag).toBeNull();
  });

  it("when no turn can start (one is running), the rest of the touch is inert", () => {
    const { state, callbacks } = setup({ beginDrag: vi.fn(() => null) });
    handleTouchStart(state, touches({ x: 400, y: 300 }), callbacks);
    handleTouchMove(state, touches({ x: 380, y: 300 }), callbacks);
    expect(handleTouchMove(state, touches({ x: 200, y: 300 }), callbacks)).toBe(false);
    handleTouchEnd(state, callbacks);
    expect(callbacks.beginDrag).toHaveBeenCalledOnce();
    expect(callbacks.onTap).not.toHaveBeenCalled();
  });

  it("does nothing on a scrolling surface (allowTurnGestures false)", () => {
    const { state, callbacks } = setup({ allowTurnGestures: () => false });
    handleTouchStart(state, touches({ x: 400, y: 300 }), callbacks);
    expect(handleTouchMove(state, touches({ x: 300, y: 300 }), callbacks)).toBe(false);
    expect(callbacks.beginDrag).not.toHaveBeenCalled();
  });

  it("a turn the attachment cannot follow (leaving the section) is discrete, at the swipe threshold", () => {
    const { state, callbacks } = setup({ canTrackTurn: () => false });
    handleTouchStart(state, touches({ x: 400, y: 300 }), callbacks);
    expect(handleTouchMove(state, touches({ x: 400 - (DECLARE_SWIPE_PX - 1), y: 300 }), callbacks)).toBe(true);
    expect(callbacks.onCommitTurn).not.toHaveBeenCalled();
    handleTouchMove(state, touches({ x: 400 - DECLARE_SWIPE_PX, y: 300 }), callbacks);
    handleTouchMove(state, touches({ x: 200, y: 300 }), callbacks);
    expect(callbacks.onCommitTurn).toHaveBeenCalledOnce();
    expect(callbacks.onCommitTurn).toHaveBeenCalledWith("next");
    expect(callbacks.beginDrag).not.toHaveBeenCalled();
  });
});

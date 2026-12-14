import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeyCapAnchor } from "../shortcuts/KeyCap.js";
import { resetKeyCapsShownForTest } from "./useKeyCapsShown.js";

function stubPointer(coarse: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: coarse && query === "(any-pointer: coarse)",
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

const keycaps = (container: HTMLElement) => container.querySelectorAll("[aria-hidden='true']").length;

describe("keycaps only when a keyboard can press them (M56)", () => {
  beforeEach(() => resetKeyCapsShownForTest());
  afterEach(() => vi.unstubAllGlobals());

  it("shows them on the desktop, as before", () => {
    stubPointer(false);
    const { container } = render(<KeyCapAnchor shortcutKey="s"><button>Settings</button></KeyCapAnchor>);
    expect(keycaps(container)).toBe(1);
  });

  it("hides them on a touch device until a key is pressed outside a text field", () => {
    stubPointer(true);
    const { container } = render(
      <>
        <input aria-label="field" />
        <KeyCapAnchor shortcutKey="s"><button>Settings</button></KeyCapAnchor>
      </>,
    );
    expect(keycaps(container)).toBe(0);

    // A soft keyboard types into a field — never counts.
    const input = container.querySelector("input")!;
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    });
    expect(keycaps(container)).toBe(0);

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(keycaps(container)).toBe(1);
  });
});

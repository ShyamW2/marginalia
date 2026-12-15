import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { setHostCapabilitiesForTest, type HostCapabilities } from "./hostCapabilities.js";
import { LibraryGrid } from "../library/LibraryGrid.js";

// IPAD.md §3.4: a feature the host lacks is hidden, never shown and failed.
const IPAD: HostCapabilities = { audio: false, cliProviders: false, vault: false, vaultPicker: false, editMenu: false, fullscreen: false, providers: ["openai-compatible"] };

const resource = {
  id: "r1",
  title: "A Book",
  author: null,
  format: "epub",
  kind: "prose",
  textLayer: true,
  metadata: {},
  importedAt: "2026-12-09T00:00:00.000Z",
  highlightCount: 0,
  threadCount: 0,
  lastReadAt: null,
  shelf: null,
} as never;

afterEach(() => cleanup());

describe("a host without audio or a vault (the iPad)", () => {
  it("offers neither Listen nor Publish in the library list", () => {
    setHostCapabilitiesForTest(IPAD);
    render(
      <MemoryRouter>
        <LibraryGrid resources={[resource]} onPublish={() => {}} onDelete={() => {}} publishingId={null} />
      </MemoryRouter>,
    );
    expect(screen.getByText("A Book")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Listen" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Publish/ })).toBeNull();
  });
});

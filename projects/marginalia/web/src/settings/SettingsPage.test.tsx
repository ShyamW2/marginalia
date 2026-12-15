import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type {
  ProviderProfile,
  ProviderRoleAssignment,
  Settings,
  UsageSummary,
} from "@marginalia/shared";
import { SettingsPage } from "./SettingsPage.js";
import { setHostCapabilitiesForTest } from "../app/hostCapabilities.js";

const SETTINGS: Settings = {
  vaultPath: "",
  cursorStyle: "custom",
  cursorTrailEnabled: true,
  deskHeight: 0,
  spreadMode: "single",
  pageTransition: "slide",
  readerMargin: "normal",
  readerFontScale: 1,
  scanCrtIntensity: 0.6,
  pageNumberMode: "off",
  readerPaneWidth: 0,
  digestTokenBudget: 0,
  ttsEngine: "kokoro",
  ttsModelPath: "",
  audioDefaultVoice: "af_heart",
  audioAutoTurnPages: true,
  kindLabelRose: "Regular annotation",
  kindLabelSage: "Define",
  kindLabelHoney: "Key quote",
  kindLabelSlate: "Thematic Question",
  uiTheme: "",
  uiAccent: "",
  uiPaperTintHue: "",
  uiDeskViewMode: "",
};

const DEFAULT_PROFILE: ProviderProfile = {
  id: "default",
  name: "Default",
  provider: "anthropic",
  anthropicModel: "claude-opus-4-8",
  anthropicApiKey: "",
  claudeAgentModel: "claude-sonnet-5",
  codexModel: "",
  chatgptModel: "",
  openaiBaseUrl: "",
  openaiModel: "",
  openaiApiKey: "",
  openaiContextTokens: 32768,
  createdAt: "2026-07-29T00:00:00.000Z",
  updatedAt: "2026-07-29T00:00:00.000Z",
};

const ROLES: ProviderRoleAssignment[] = [
  { role: "query", profileId: "default", profile: DEFAULT_PROFILE, configured: false, maxResponseTokens: 8192 },
  { role: "digest", profileId: "default", profile: DEFAULT_PROFILE, configured: false, maxResponseTokens: 8192 },
];

const USAGE_SUMMARY: UsageSummary = {
  today: {
    inputTokens: 0,
    outputTokens: 0,
    billedCostUsd: 0,
    notionalCostUsd: 0,
    callCount: 0,
    provenance: "estimated",
    byBookAndOperation: [],
  },
  last7Days: {
    inputTokens: 0,
    outputTokens: 0,
    billedCostUsd: 0,
    notionalCostUsd: 0,
    callCount: 0,
    provenance: "estimated",
    byBookAndOperation: [],
  },
  lastDigest: null,
  planLimits: [],
};

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

// This project's vitest.config.ts doesn't set `globals: true`, so
// @testing-library/react's import-time auto-cleanup (which checks for a
// *global* `afterEach`) never registers — every other test file here either
// doesn't use RTL or renders distinguishable content per test, so the leak
// went unnoticed. This file renders the same SettingsPage repeatedly, so
// leftover DOM from a prior test directly collides with the next query.
afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/settings")) return jsonResponse(SETTINGS);
      if (url.includes("/api/provider-profiles")) return jsonResponse([DEFAULT_PROFILE]);
      if (url.includes("/api/provider-roles")) return jsonResponse(ROLES);
      if (url.includes("/api/usage/summary")) return jsonResponse(USAGE_SUMMARY);
      if (url.includes("/api/audio/voices")) return jsonResponse([]);
      return jsonResponse({});
    }),
  );
});

describe("SettingsPage binder", () => {
  it("renders a real tablist with all eight dividers", async () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
    );

    const tablist = await screen.findByRole("tablist", { name: "Settings sections" });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([
      "Reading",
      "Highlights",
      "LLM",
      "Usage",
      "Scan",
      "Audio",
      "Desk",
      "Appearance",
    ]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs[0].getAttribute("tabIndex") ?? tabs[0].tabIndex).not.toBe(-1);
  });

  it("switching to the LLM tab shows both provider roles", async () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
    );

    const tablist = await screen.findByRole("tablist", { name: "Settings sections" });
    fireEvent.click(within(tablist).getByRole("tab", { name: "LLM" }));

    expect(await screen.findByRole("heading", { name: "Query" })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Digest" })).toBeTruthy();
  });

  it("arrow keys move focus and selection across the tablist (WAI-ARIA tabs pattern)", async () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
    );

    const tablist = await screen.findByRole("tablist", { name: "Settings sections" });
    const readingTab = within(tablist).getByRole("tab", { name: "Reading" });
    const highlightsTab = within(tablist).getByRole("tab", { name: "Highlights" });

    readingTab.focus();
    fireEvent.keyDown(readingTab, { key: "ArrowRight" });

    expect(highlightsTab.getAttribute("aria-selected")).toBe("true");
    expect(readingTab.getAttribute("aria-selected")).toBe("false");
    expect(document.activeElement).toBe(highlightsTab);
  });

  it("opens directly to the LLM divider when location.state requests it (the reader/scan pickers' click-through)", async () => {
    render(
      <MemoryRouter
        initialEntries={[{ pathname: "/settings", state: { settingsTab: "llm" } }]}
      >
        <SettingsPage />
      </MemoryRouter>,
    );

    const tablist = await screen.findByRole("tablist", { name: "Settings sections" });
    expect(within(tablist).getByRole("tab", { name: "LLM" }).getAttribute("aria-selected")).toBe("true");
  });

  it("M61: no tab has a Save button, and a change applies the moment it's made", async () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
    );
    const tablist = await screen.findByRole("tablist", { name: "Settings sections" });
    for (const tab of within(tablist).getAllByRole("tab")) {
      fireEvent.click(tab);
      expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    }

    fireEvent.click(within(tablist).getByRole("tab", { name: "Reading" }));
    fireEvent.click(await screen.findByRole("button", { name: "Slide" }));
    fireEvent.click(screen.getByRole("button", { name: "Curl" }));
    await vi.waitFor(() => {
      const puts = putBodies();
      expect(puts).toEqual([{ pageTransition: "slide" }, { pageTransition: "curl" }]);
    });
    expect(await screen.findByText("Saved")).toBeTruthy();
  });
});

function putBodies(): unknown[] {
  const calls = (fetch as unknown as { mock: { calls: [RequestInfo | URL, RequestInit | undefined][] } }).mock.calls;
  return calls
    .filter(([url, init]) => String(url).includes("/api/settings") && init?.method === "PUT")
    .map(([, init]) => JSON.parse(String(init?.body)));
}

describe("M61 text fields and highlight tiles", () => {
  it("the vault path applies after a pause in typing, once, not per keystroke", async () => {
    setHostCapabilitiesForTest({ audio: true, cliProviders: true, vault: true, vaultPicker: false, editMenu: true, providers: ["openai-compatible"] });
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "Desk" }));
    const field = await screen.findByLabelText("Obsidian vault path");
    fireEvent.change(field, { target: { value: "/v" } });
    fireEvent.change(field, { target: { value: "/vault" } });
    expect(putBodies()).toEqual([]);
    await vi.waitFor(() => expect(putBodies()).toEqual([{ vaultPath: "/vault" }]), { timeout: 1500 });
  });

  it("a tile renames on double-click and offers no colour control", async () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "Highlights" }));
    const tiles = within(await screen.findByRole("list", { name: "Highlight kinds" })).getAllByRole("button");
    expect(tiles).toHaveLength(4);
    expect(document.querySelector('input[type="color"]')).toBeNull();

    fireEvent.doubleClick(screen.getByRole("button", { name: /^Key quote\./ }));
    const input = await screen.findByLabelText("Rename the honey highlight");
    fireEvent.change(input, { target: { value: "Treasure" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByRole("button", { name: /^Treasure\./ })).toBeTruthy();
    await vi.waitFor(() => expect(putBodies()).toEqual([{ kindLabelHoney: "Treasure" }]));
  });

  it("Escape cancels a rename without applying it", async () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "Highlights" }));
    fireEvent.keyDown(await screen.findByRole("button", { name: /^Define\./ }), { key: "Enter" });
    const input = await screen.findByLabelText("Rename the sage highlight");
    fireEvent.change(input, { target: { value: "Nope" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(await screen.findByRole("button", { name: /^Define\./ })).toBeTruthy();
    expect(putBodies()).toEqual([]);
  });
});

// IPAD.md §3.4: on a host with no audio there is no Audio divider at all, and
// the LLM divider offers no CLI sign-in.
describe("SettingsPage on a host without audio or CLI providers (the iPad)", () => {
  it("drops the Audio divider and the CLI sign-ins", async () => {
    setHostCapabilitiesForTest({ audio: false, cliProviders: false, vault: false, vaultPicker: false, editMenu: true, providers: ["openai-compatible"] });
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );
    const tabs = (await screen.findAllByRole("tab")).map((t) => t.textContent);
    expect(tabs).not.toContain("Audio");
    fireEvent.click(screen.getByRole("tab", { name: "LLM" }));
    expect(screen.queryByText(/Sign in once per machine/)).toBeNull();
  });
});

describe("the provider picker on the iPad (IPAD.md §4: no Claude, no CLI)", () => {
  it("offers only openai-compatible tiles, and says what Gemini's free tier does with what is sent", async () => {
    setHostCapabilitiesForTest({ audio: false, cliProviders: false, vault: false, vaultPicker: false, editMenu: true, providers: ["openai-compatible"] });
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "LLM" }));
    const [edit] = await screen.findAllByRole("button", { name: "Edit" });
    fireEvent.click(edit);
    const billing = within(screen.getAllByRole("group", { name: "Billing" })[0]);
    expect(billing.queryByRole("button", { name: /Subscription/i })).toBeNull();
    const providers = within(screen.getAllByRole("group", { name: "Provider" })[0]);
    expect(providers.queryByRole("button", { name: "Anthropic" })).toBeNull();
    expect(providers.queryByRole("button", { name: /Codex/ })).toBeNull();
    fireEvent.click(providers.getByRole("button", { name: "Google Gemini" }));
    expect(screen.getByRole("note").textContent).toMatch(/free tier/);
  });
});

describe("M61: a provider's key is checked before it applies", () => {
  it("a failed check keeps the old profile, says why, and offers Save anyway", async () => {
    setHostCapabilitiesForTest({ audio: true, cliProviders: false, vault: true, vaultPicker: false, editMenu: true, providers: ["openai-compatible"] });
    const base = fetch as unknown as (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith("/test")) return jsonResponse({ ok: false, error: "401 invalid key" });
        return base(input, init);
      }),
    );
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "LLM" }));
    const [edit] = await screen.findAllByRole("button", { name: "Edit" });
    fireEvent.click(edit);
    fireEvent.click(await screen.findByRole("button", { name: "Check & save" }));

    expect(await screen.findByText("401 invalid key")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save anyway" })).toBeTruthy();
    const calls = (fetch as unknown as { mock: { calls: [RequestInfo | URL, RequestInit | undefined][] } }).mock.calls;
    expect(calls.some(([url, i]) => String(url) === "/api/provider-profiles/default" && i?.method === "PUT")).toBe(false);
  });
});

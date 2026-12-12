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
      return jsonResponse({});
    }),
  );
});

describe("SettingsPage binder", () => {
  it("renders a real tablist with all seven dividers", async () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
    );

    const tablist = await screen.findByRole("tablist", { name: "Settings sections" });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([
      "Reading",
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
    const llmTab = within(tablist).getByRole("tab", { name: "LLM" });

    readingTab.focus();
    fireEvent.keyDown(readingTab, { key: "ArrowRight" });

    expect(llmTab.getAttribute("aria-selected")).toBe("true");
    expect(readingTab.getAttribute("aria-selected")).toBe("false");
    expect(document.activeElement).toBe(llmTab);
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

  it("the Usage tab has no Save bar (read-only), unlike Reading/Scan/Desk", async () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
    );

    const tablist = await screen.findByRole("tablist", { name: "Settings sections" });
    expect(screen.queryByRole("button", { name: "Save" })).toBeTruthy(); // default Reading tab

    fireEvent.click(within(tablist).getByRole("tab", { name: "Usage" }));
    await screen.findByText(/Loading usage|Couldn't load usage|Today/);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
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

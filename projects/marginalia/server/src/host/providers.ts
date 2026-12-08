import type { Host } from "@marginalia/core/platform/host.js";
import { AnthropicProvider } from "../llm/anthropic.js";
import { ClaudeAgentProvider } from "../llm/claudeAgent.js";
import { CodexCliProvider } from "../llm/codexCli.js";

/** The providers that need Node: the Anthropic SDK and the two CLI-backed ones. */
export const nodeProviders: Host["providers"] = {
  anthropic: (profile, maxResponseTokens) =>
    profile.anthropicApiKey
      ? {
          provider: new AnthropicProvider(profile.anthropicApiKey, profile.anthropicModel, maxResponseTokens),
          model: profile.anthropicModel,
        }
      : null,
  // No key needed — the Agent SDK uses the machine's Claude Code login.
  // A missing/expired login surfaces as an LLMError("auth") at call time.
  "claude-agent": (profile, maxResponseTokens) => ({
    provider: new ClaudeAgentProvider(profile.claudeAgentModel, maxResponseTokens),
    model: profile.claudeAgentModel,
  }),
  // No key needed — the CLI uses the machine's `codex login` (ChatGPT
  // subscription). A missing/expired login surfaces as an LLMError("auth")
  // at call time, same convention as claude-agent above.
  "codex-cli": (profile, maxResponseTokens) => ({
    provider: new CodexCliProvider(profile.codexModel, maxResponseTokens),
    model: profile.codexModel,
  }),
};

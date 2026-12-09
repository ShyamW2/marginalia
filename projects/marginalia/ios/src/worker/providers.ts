/**
 * The LLM providers only this host registers (IPAD.md §4). `openai-compatible`
 * is built into core and needs nothing here. **No Claude on iOS**: `anthropic`,
 * `claude-agent` and `codex-cli` are simply not registered, and the settings
 * UI hides them by capability.
 *
 * `chatgpt-signin` is not registered yet: see TASKS.md M53 and NOTES.md "M53".
 */
import type { Host } from "@marginalia/core/platform/host.js";

export const iosProviders: Host["providers"] = {};

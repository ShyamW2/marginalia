/**
 * The LLM providers only this host registers (IPAD.md §4). `openai-compatible`
 * is built into core and needs nothing here. **No Claude on iOS**: `anthropic`,
 * `claude-agent` and `codex-cli` are simply not registered, and the settings
 * UI hides them by capability.
 *
 * `chatgpt-signin` is registered only when the native sign-in plugin is
 * present (the installed app, not a desktop browser driving this build), so
 * the settings never offer a tile whose "Sign in" could not open.
 */
import type { Host } from "@marginalia/core/platform/host.js";
import { ChatGPTSigninProvider } from "@marginalia/core/llm/chatgptSignin.js";
import type { ChatGPTHost } from "./chatgpt.js";

/** `upstreamFetch` makes ChatGPT's requests in native code (upstream.ts). */
export function iosProviders(chatgpt: ChatGPTHost | null, upstreamFetch: typeof fetch): Host["providers"] {
  if (!chatgpt) return {};
  return {
    "chatgpt-signin": (profile) =>
      profile.chatgptModel
        ? {
            provider: new ChatGPTSigninProvider({
              model: profile.chatgptModel,
              getAccessToken: chatgpt.getAccessToken,
              fetch: upstreamFetch,
            }),
            model: profile.chatgptModel,
          }
        : null,
  };
}

/**
 * The Worker's half of `chatgpt-signin` (IPAD.md §4). The sign-in and the
 * refresh token live in native code (ChatGPTPlugin.swift), reached through the
 * page. The Worker holds only the current one-hour access token, in memory, so
 * a book's questions do not each cross to native code.
 *
 *   GET    /api/chatgpt/session  → ChatGPTSession
 *   POST   /api/chatgpt/session  → presents the sign-in; ChatGPTSession
 *   DELETE /api/chatgpt/session  → signs out (revokes); ChatGPTSession
 *   GET    /api/chatgpt/models   → ChatGPTModels, or 401 when signed out
 *
 * Not core's routes, for the reason `/api/vault/folder` is not: only a host
 * that can run the sign-in has them, and only that host registers the provider.
 */
import { json } from "@marginalia/core/api/http.js";
import { LLMError } from "@marginalia/core/llm/provider.js";
import type { ChatGPTModels, ChatGPTSession } from "@marginalia/shared";
import type { ChatGPTAccessToken, ChatGPTStatus, PageCall } from "../shared/protocol.js";

type CallPage = <T>(call: PageCall) => Promise<T>;

/** A token this close to expiry is refreshed instead of used. */
const EXPIRY_MARGIN_MS = 2 * 60 * 1000;
const MODELS_URL = "https://api.openai.com/v1/models";

export interface ChatGPTHost {
  getAccessToken(options: { refresh: boolean }): Promise<string>;
  response(request: Request): Promise<Response | null>;
}

/** `fetchImpl` is upstream.ts's on the device: OpenAI's API refuses the
 * Worker's own `fetch` cross-origin. */
export function createChatGPTHost(
  callPage: CallPage,
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
): ChatGPTHost {
  let cached: ChatGPTAccessToken | null = null;
  // Concurrent callers (a digest's parallel chapters) share one refresh: the
  // refresh token rotates, so two refreshes at once would spend it twice.
  let inFlight: Promise<ChatGPTAccessToken> | null = null;

  async function getAccessToken({ refresh }: { refresh: boolean }): Promise<string> {
    if (!refresh && cached && cached.expiresAt - EXPIRY_MARGIN_MS > now()) return cached.accessToken;
    if (refresh) cached = null;
    inFlight ??= callPage<ChatGPTAccessToken>({ op: "chatgpt.token", refresh }).finally(() => {
      inFlight = null;
    });
    try {
      cached = await inFlight;
      return cached.accessToken;
    } catch (err) {
      cached = null;
      if ((err as { code?: string }).code === "signed_out") {
        throw new LLMError("auth", "Sign in with ChatGPT first: Settings → LLM.");
      }
      throw new LLMError("network", `ChatGPT sign-in could not be refreshed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function session(op: "chatgpt.status" | "chatgpt.signIn" | "chatgpt.signOut"): Promise<ChatGPTSession> {
    try {
      const status = await callPage<ChatGPTStatus>({ op });
      if (op !== "chatgpt.status") cached = null;
      return { signedIn: status.signedIn, email: status.email, error: null };
    } catch (err) {
      if (op === "chatgpt.signIn" && (err as { code?: string }).code === "cancelled") {
        return { signedIn: false, email: null, error: null };
      }
      return { signedIn: false, email: null, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async function models(): Promise<Response> {
    let token: string;
    try {
      token = await getAccessToken({ refresh: false });
    } catch (err) {
      return json({ error: "signed_out", message: err instanceof Error ? err.message : String(err) }, 401);
    }
    const response = await fetchImpl(MODELS_URL, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
    if (!response?.ok) return json({ error: "models_unavailable" }, 502);
    return json({ models: parseModels(await response.json()) } satisfies ChatGPTModels);
  }

  return {
    getAccessToken,
    async response(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/api/chatgpt/models" && request.method === "GET") return models();
      if (pathname !== "/api/chatgpt/session") return null;
      if (request.method === "GET") return json(await session("chatgpt.status"));
      if (request.method === "POST") return json(await session("chatgpt.signIn"));
      if (request.method === "DELETE") return json(await session("chatgpt.signOut"));
      return null;
    },
  };
}

/**
 * The flow's model list is `models[]`, offered where `visibility` is "list"
 * (models-and-inference). The public API's `data[].id` shape is accepted too,
 * so a change on OpenAI's side degrades to "type a model", not to nothing.
 */
export function parseModels(body: unknown): ChatGPTModels["models"] {
  const b = body as {
    models?: { slug?: string; display_name?: string; visibility?: string }[];
    data?: { id?: string }[];
  } | null;
  if (Array.isArray(b?.models)) {
    return b.models
      .filter((m) => m.visibility === "list" && typeof m.slug === "string")
      .map((m) => ({ slug: m.slug!, displayName: m.display_name || m.slug! }));
  }
  if (Array.isArray(b?.data)) {
    return b.data.filter((m) => typeof m.id === "string").map((m) => ({ slug: m.id!, displayName: m.id! }));
  }
  return [];
}

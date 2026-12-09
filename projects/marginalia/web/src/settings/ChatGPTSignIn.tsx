/**
 * The `chatgpt-signin` profile's fields (IPAD.md §4): the device's ChatGPT
 * sign-in, and the model to use on it. Shown only where the host registers
 * the provider (the tile is hidden by capability everywhere else), so its
 * routes always exist when this mounts.
 *
 * The sign-in is per device, like the CLI sign-ins on the desktop: signing
 * out here signs out every profile that uses it.
 */
import { useEffect, useState } from "react";
import { ChatGPTModelsSchema, ChatGPTSessionSchema, type ChatGPTModels, type ChatGPTSession } from "@marginalia/shared";
import { Button } from "../controls/Button.js";
import styles from "./ProviderPicker.module.css";

const USAGE_SETTINGS_URL = "https://chatgpt.com/settings/usage";

async function sessionRequest(method: "GET" | "POST" | "DELETE"): Promise<ChatGPTSession> {
  try {
    const res = await fetch("/api/chatgpt/session", { method });
    const parsed = ChatGPTSessionSchema.safeParse(await res.json());
    if (parsed.success) return parsed.data;
  } catch {
    /* falls through */
  }
  return { signedIn: false, email: null, error: "Couldn't reach the sign-in." };
}

async function fetchModels(): Promise<ChatGPTModels["models"]> {
  try {
    const res = await fetch("/api/chatgpt/models");
    if (!res.ok) return [];
    const parsed = ChatGPTModelsSchema.safeParse(await res.json());
    return parsed.success ? parsed.data.models : [];
  } catch {
    return [];
  }
}

interface ChatGPTSignInProps {
  model: string;
  onModelChange: (model: string) => void;
  idPrefix: string;
}

export function ChatGPTSignIn({ model, onModelChange, idPrefix }: ChatGPTSignInProps) {
  const [session, setSession] = useState<ChatGPTSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [models, setModels] = useState<ChatGPTModels["models"]>([]);

  useEffect(() => {
    let live = true;
    void sessionRequest("GET").then((s) => live && setSession(s));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!session?.signedIn) {
      setModels([]);
      return;
    }
    let live = true;
    void fetchModels().then((list) => {
      if (!live) return;
      setModels(list);
      // A new profile lands on a real model rather than an empty field.
      if (!model && list.length > 0) onModelChange(list[0].slug);
    });
    return () => {
      live = false;
    };
    // `model`/`onModelChange` deliberately omitted: this runs per sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.signedIn]);

  async function run(method: "POST" | "DELETE") {
    setBusy(true);
    try {
      setSession(await sessionRequest(method));
    } finally {
      setBusy(false);
    }
  }

  const known = models.some((m) => m.slug === model);

  return (
    <>
      <div className={styles.field}>
        <span className={styles.label}>Account</span>
        <div className={styles.selectRow}>
          <span className={styles.hint} aria-live="polite">
            {session === null
              ? "Checking…"
              : session.signedIn
                ? `Signed in${session.email ? ` as ${session.email}` : ""}`
                : "Not signed in"}
          </span>
          {session?.signedIn ? (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void run("DELETE")}>
              Sign out
            </Button>
          ) : (
            <Button variant="solid" size="sm" disabled={busy || session === null} onClick={() => void run("POST")}>
              {busy ? "Signing in…" : "Sign in with ChatGPT"}
            </Button>
          )}
        </div>
        {session?.error && <p className={styles.statusError}>{session.error}</p>}
        <p className={styles.hint}>
          Uses your ChatGPT plan instead of an API key. On Plus, this app shares the plan's
          five-hour limit with everything else; you can cap what it may use at{" "}
          <a href={USAGE_SETTINGS_URL} target="_blank" rel="noreferrer">
            chatgpt.com/settings/usage
          </a>
          . Asking about a passage can send the whole book.
        </p>
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor={`${idPrefix}-chatgpt-model`}>
          Model
        </label>
        {models.length > 0 ? (
          <select
            id={`${idPrefix}-chatgpt-model`}
            className={styles.input}
            value={known ? model : ""}
            onChange={(e) => onModelChange(e.target.value)}
          >
            {!known && <option value="">{model ? `${model} (not offered to this account)` : "Choose a model"}</option>}
            {models.map((m) => (
              <option key={m.slug} value={m.slug}>
                {m.displayName}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={`${idPrefix}-chatgpt-model`}
            className={styles.input}
            type="text"
            value={model}
            placeholder={session?.signedIn ? "Model name" : "Sign in to list your models"}
            onChange={(e) => onModelChange(e.target.value)}
          />
        )}
      </div>
    </>
  );
}

import { useEffect, useState } from "react";
import { Button } from "../controls/Button.js";
import styles from "./SettingsPage.module.css";

interface VaultFolderPickerProps {
  /** The picked folder becomes the vault path; the form must hold it, or Save would clear it. */
  onPicked: (vaultPath: string) => void;
}

/**
 * The vault on a host that picks a folder instead of taking a typed path
 * (`vaultPicker`, IPAD.md §1: the iPad's Files app, held by a security-scoped
 * bookmark). Talks to the host's `/api/vault/folder`.
 */
export function VaultFolderPicker({ onPicked }: VaultFolderPickerProps) {
  const [name, setName] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/vault/folder")
      .then((res) => (res.ok ? (res.json() as Promise<{ name: string | null }>) : { name: null }))
      .then((body) => !cancelled && setName(body.name))
      .catch(() => !cancelled && setName(null));
    return () => {
      cancelled = true;
    };
  }, []);

  async function choose() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/vault/folder", { method: "POST" });
      const body = (await res.json()) as { name?: string | null; vaultPath?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't open the folder picker");
      if (body.name) {
        setName(body.name);
        if (body.vaultPath) onPicked(body.vaultPath);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open the folder picker");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.field}>
      <span className={styles.label}>Obsidian vault</span>
      <p className={styles.hint}>
        {name === undefined
          ? "…"
          : name
            ? `Publishing to the folder “${name}”.`
            : "Choose your vault's folder in Files — usually Obsidian's folder in iCloud Drive."}
      </p>
      <div>
        <Button variant="outline" size="sm" onClick={() => void choose()} disabled={busy}>
          {name ? "Choose a different folder…" : "Choose folder…"}
        </Button>
      </div>
      {error && (
        <p className={styles.hint} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

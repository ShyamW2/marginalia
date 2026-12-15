import type { CursorStyleChoice, Settings } from "@marginalia/shared";
import { Button } from "../../controls/Button.js";
import styles from "../SettingsPage.module.css";
import { useHostCapabilities } from "../../app/hostCapabilities.js";
import { VaultFolderPicker } from "../VaultFolderPicker.js";
import type { UpdateSetting } from "../SettingsPage.js";

interface DeskTabProps {
  form: Settings;
  update: UpdateSetting;
  /** Applies a debounced text field now — the vault path's blur. */
  onTextBlur: () => void;
}

export function DeskTab({ form, update, onTextBlur }: DeskTabProps) {
  const host = useHostCapabilities();
  return (
    <>
      <div className={styles.pair}>
        <div className={styles.field}>
          <label className={styles.label}>Cursor</label>
          <div className={styles.providerToggle} role="group" aria-label="Cursor style">
            {(
              [
                { value: "custom", label: "Custom (grab · nib · reticle)" },
                { value: "system", label: "System" },
              ] satisfies { value: CursorStyleChoice; label: string }[]
            ).map((option) => (
              <Button
                key={option.value}
                variant="outline"
                size="sm"
                className={styles.providerButton}
                pressed={form.cursorStyle === option.value}
                onClick={() => update("cursorStyle", option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>
        <div className={styles.field}>
          <div className={styles.checkboxRow}>
            <input
              id="cursor-trail"
              type="checkbox"
              checked={form.cursorTrailEnabled}
              onChange={(e) => update("cursorTrailEnabled", e.target.checked)}
            />
            <label className={styles.checkboxLabel} htmlFor="cursor-trail">
              Ink trail on the desk
            </label>
          </div>
        </div>
      </div>
      {/* IPAD.md §3.4: a host without a vault has no vault setting; a host
          that picks folders gets its picker rather than a path field. */}
      {host?.vaultPicker ? (
        <VaultFolderPicker onPicked={(vaultPath) => update("vaultPath", vaultPath)} />
      ) : host?.vault ? (
        <div className={styles.field}>
          <label className={styles.label} htmlFor="vault-path">
            Obsidian vault path
          </label>
          <input
            id="vault-path"
            className={styles.input}
            type="text"
            value={form.vaultPath}
            placeholder="/path/to/vault"
            onChange={(e) => update("vaultPath", e.target.value, "debounce")}
            onBlur={onTextBlur}
          />
          <p className={styles.fieldNote}>Applies when you stop typing.</p>
        </div>
      ) : null}
    </>
  );
}

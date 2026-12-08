"use client";

import { useEffect, useRef } from "react";
import type { Settings } from "@/lib/settings";
import styles from "./confirm-dialog.module.css";

type SettingsDialogProps = {
  open: boolean;
  settings: Settings;
  canClear: boolean;
  onChange: (next: Partial<Settings>) => void;
  onClearChat: () => void;
  onClose: () => void;
};

/**
 * Settings: the bear's name, live or recorded agent runs, and a way to
 * clear the chat session.
 */
export function SettingsDialog({ open, settings, canClear, onChange, onClearChat, onClose }: SettingsDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} className={styles.dialog} onCancel={onClose} onClose={onClose}>
      <p className={styles.title}>Settings</p>
      <label className={styles.field}>
        <span className={styles.label}>Bear name</span>
        <input
          className={styles.input}
          defaultValue={settings.bearName}
          maxLength={24}
          onBlur={(event) => onChange({ bearName: event.target.value })}
        />
      </label>
      <fieldset className={styles.field}>
        <legend className={styles.label}>Agent runs</legend>
        <div className={styles.segmented}>
          {([false, true] as const).map((replay) => (
            <button
              key={String(replay)}
              type="button"
              className={settings.replay === replay ? styles.segmentActive : styles.segment}
              aria-pressed={settings.replay === replay}
              onClick={() => onChange({ replay })}
            >
              {replay ? "Recorded" : "Live"}
            </button>
          ))}
        </div>
        <p className={styles.hint}>Recorded plays back a real run of the agents for The Bronx, without a network call.</p>
      </fieldset>
      <div className={styles.field}>
        <span className={styles.label}>Chat session</span>
        <button type="button" className={styles.cancel} disabled={!canClear} onClick={onClearChat}>
          Clear chat
        </button>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.confirm} onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  );
}

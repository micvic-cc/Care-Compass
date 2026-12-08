"use client";

import { useId, type FormEvent } from "react";
import { SendIcon } from "@/components/icons/icons";
import styles from "./composer.module.css";

export const offlineText = "You are offline. Send is off until you reconnect.";

type ComposerProps = {
  draft: string;
  error?: string;
  online: boolean;
  pending: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
};

export function Composer({ draft, error, online, pending, onChange, onSubmit }: ComposerProps) {
  const errorId = useId();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <div className={styles.footer}>
      {!online && (
        <p className={styles.offline} role="status">
          {offlineText}
        </p>
      )}
      <form className={styles.composer} onSubmit={handleSubmit}>
        <input
          className={styles.input}
          value={draft}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Ask the nurse bear"
          aria-label="Message"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        <button type="submit" className={styles.send} disabled={!online || pending} aria-label="Send">
          <SendIcon size={18} />
        </button>
      </form>
      {error && (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}

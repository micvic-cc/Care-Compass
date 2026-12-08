"use client";

import { useEffect, useState } from "react";
import { Bear } from "@/components/bear/bear";
import styles from "./thread.module.css";
import type { RetryableErrorCode } from "./thread-items";

export const slowReplyAfterMs = 20_000;
export const sessionNoteText = "Started a new session. Earlier messages are not in this session.";
export const slowReplyText = "This is taking longer than usual.";

const errorCopy: Record<RetryableErrorCode, { text: string; stillBear: boolean }> = {
  agent_unreachable: { text: "The agents did not answer. Your message is safe.", stillBear: true },
  agent_error: { text: "The agents did not answer. Your message is safe.", stillBear: true },
  timeout: { text: "The agents took too long.", stillBear: false },
  empty_reply: { text: "The agents finished without a reply.", stillBear: false },
};

type ErrorNoticeProps = {
  code: RetryableErrorCode;
  onRetry: () => void;
  disabled: boolean;
};

export function ErrorNotice({ code, onRetry, disabled }: ErrorNoticeProps) {
  const copy = errorCopy[code];
  return (
    <div className={styles.notice} role="alert">
      <Bear animation="idle" size={64} still={copy.stillBear} />
      <div className={styles.noticeBody}>
        <p>{copy.text}</p>
        <button type="button" className={styles.retry} onClick={onRetry} disabled={disabled}>
          Retry
        </button>
      </div>
    </div>
  );
}

export function SessionNote() {
  return (
    <p className={styles.sessionNote} role="status">
      {sessionNoteText}
    </p>
  );
}

/**
 * Shows the bear with the map while the agents work. After 20 seconds
 * the line changes, so the user knows the app did not stop.
 */
export function PendingLine({ slowAfterMs = slowReplyAfterMs }: { slowAfterMs?: number }) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), slowAfterMs);
    return () => window.clearTimeout(timer);
  }, [slowAfterMs]);

  return (
    <div className={styles.pending}>
      <Bear animation="map" size={64} />
      <p className={styles.pendingText} role="status">
        {slow ? slowReplyText : "The bears are working on it."}
      </p>
    </div>
  );
}

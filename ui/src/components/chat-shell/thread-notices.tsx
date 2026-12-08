"use client";

import { useEffect, useState } from "react";
import { Bear, BearAvatar } from "@/components/bear/bear";
import styles from "./thread.module.css";
import type { RetryableErrorCode } from "./thread-items";

export const slowReplyAfterMs = 20_000;
export const sessionNoteText = "Started a new session. Earlier messages are not in this session.";
export const slowReplyText = "This is taking longer than usual.";

const errorText: Record<RetryableErrorCode, string> = {
  agent_unreachable: "The agents did not answer. Your message is safe.",
  agent_error: "The agents did not answer. Your message is safe.",
  timeout: "The agents took too long.",
  empty_reply: "The agents finished without a reply.",
};

type ErrorNoticeProps = {
  code: RetryableErrorCode;
  onRetry: () => void;
  disabled: boolean;
};

/**
 * Shows a failed reply as a bear turn with one next step. The Paper mock
 * shows the bear portrait here, not an animation, so the turn stays calm.
 */
export function ErrorNotice({ code, onRetry, disabled }: ErrorNoticeProps) {
  return (
    <div className={styles.notice} role="alert">
      <span className={styles.avatar}>
        <BearAvatar size={36} />
      </span>
      <div className={styles.noticeBody}>
        <p className={styles.noticeText}>{errorText[code]}</p>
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
      <p className={styles.noticeText} role="status">
        {slow ? slowReplyText : "The bears are working on it."}
      </p>
    </div>
  );
}

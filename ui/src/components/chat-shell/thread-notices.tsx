"use client";

import { useEffect, useState } from "react";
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
 * Shows a failed reply with one next step on one row: the text on the
 * left and the Retry button on the right. The bear shows only at the top
 * center of the chat, so the notice has no avatar.
 */
export function ErrorNotice({ code, onRetry, disabled }: ErrorNoticeProps) {
  return (
    <div className={styles.notice} role="alert">
      <p className={styles.noticeText}>{errorText[code]}</p>
      <button type="button" className={styles.retry} onClick={onRetry} disabled={disabled}>
        Retry
      </button>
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

export const pendingTitleText = "The cubs are working";
export const pendingSteps = [
  "Planner cub is ranking tracts",
  "Auditor cub is checking who the plan reaches",
  "Explainer cub is writing it up",
];
const stepIntervalMs = 2_400;

/**
 * Shows a title while the agents work, with a step line that crossfades to the next helper every 2.4 seconds. After 20 seconds
 * the slow text takes the place of the steps, so the user knows the app
 * did not stop. Only the title and the slow text are in the status
 * region, so a screen reader does not read every step.
 */
export function PendingLine({ slowAfterMs = slowReplyAfterMs }: { slowAfterMs?: number }) {
  const [slow, setSlow] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), slowAfterMs);
    return () => window.clearTimeout(timer);
  }, [slowAfterMs]);

  useEffect(() => {
    if (slow) {
      return;
    }
    const timer = window.setInterval(() => setStepIndex((index) => (index + 1) % pendingSteps.length), stepIntervalMs);
    return () => window.clearInterval(timer);
  }, [slow]);

  return (
    <div className={styles.pending} role="status">
      <p className={styles.pendingTitle}>
        {pendingTitleText}
        <span className={styles.ellipsis} aria-hidden="true">
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </span>
      </p>
      <p className={styles.pendingStep}>
        {pendingSteps.map((step, index) => (
          <span key={step} className={!slow && index === stepIndex ? styles.stepLayerActive : styles.stepLayer} aria-hidden="true">
            {step}
          </span>
        ))}
        <span className={slow ? styles.stepLayerActive : styles.stepLayer} aria-hidden={slow ? undefined : true}>
          {slow ? slowReplyText : ""}
        </span>
      </p>
    </div>
  );
}

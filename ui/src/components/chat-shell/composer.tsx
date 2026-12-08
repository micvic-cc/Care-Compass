"use client";

import { useEffect, useId, useRef, type FormEvent } from "react";
import { MicIcon, SendIcon, StopIcon } from "@/components/icons/icons";
import styles from "./composer.module.css";
import { useAudioLevel } from "./use-audio-level";
import { useVoiceInput } from "./use-voice-input";
import { Waveform } from "./waveform";

export const offlineText = "You are offline. Send is off until you reconnect.";

type ComposerProps = {
  draft: string;
  error?: string;
  online: boolean;
  pending: boolean;
  listeningPreview?: () => number;
  onChange: (value: string) => void;
  onSubmit: () => void;
};

function appendTranscript(draft: string, transcript: string): string {
  return [draft.trimEnd(), transcript].filter(Boolean).join(" ");
}

/**
 * The message bar with Send and, where the browser has speech to text, a
 * mic button. While the user talks, a waveform takes the place of the
 * input. The review page passes `listeningPreview`, a fake level, to show
 * the listening bar without a mic.
 */
export function Composer({ draft, error, online, pending, listeningPreview, onChange, onSubmit }: ComposerProps) {
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const wasListening = useRef(false);
  const voice = useVoiceInput({
    blocked: !online || pending,
    onTranscript: (transcript) => onChange(appendTranscript(draft, transcript)),
  });
  const micLevel = useAudioLevel(voice.stream);
  const listening = voice.listening || listeningPreview !== undefined;
  const shownError = voice.error ?? error;

  useEffect(() => {
    const input = inputRef.current;
    if (wasListening.current && !voice.listening && input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
    wasListening.current = voice.listening;
  }, [voice.listening]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!listening) {
      onSubmit();
    }
  }

  function changeDraft(value: string) {
    voice.clearError();
    onChange(value);
  }

  function toggleVoice() {
    if (voice.listening) {
      voice.stop();
    } else if (!listeningPreview) {
      void voice.start();
    }
  }

  return (
    <div className={styles.footer}>
      {!online && (
        <p className={styles.offline} role="status">
          {offlineText}
        </p>
      )}
      <form className={styles.composer} onSubmit={handleSubmit}>
        {listening ? (
          <Waveform readLevel={listeningPreview ?? micLevel} />
        ) : (
          <input
            ref={inputRef}
            className={styles.input}
            value={draft}
            onChange={(event) => changeDraft(event.target.value)}
            placeholder="Ask Cubby"
            aria-label="Message"
            aria-invalid={shownError ? true : undefined}
            aria-describedby={shownError ? errorId : undefined}
          />
        )}
        {(voice.supported || listeningPreview) && (
          <>
            <span className="visually-hidden" role="status">
              {listening ? "Listening" : ""}
            </span>
            <button
              type="button"
              className={styles.mic}
              disabled={!listening && (!online || pending)}
              aria-label={listening ? "Stop voice input" : "Start voice input"}
              aria-pressed={listening}
              onClick={toggleVoice}
            >
              {listening ? <StopIcon size={18} /> : <MicIcon size={18} />}
            </button>
          </>
        )}
        <button type="submit" className={styles.send} disabled={!online || pending || listening} aria-label="Send">
          <SendIcon size={18} />
        </button>
      </form>
      {shownError && (
        <p id={errorId} className={styles.error}>
          {shownError}
        </p>
      )}
    </div>
  );
}

"use client";

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { speechRecognizerConstructor, transcriptOf, voiceInputSupported, type SpeechRecognizer } from "./speech-recognition";

export const micDeniedText = "Allow the mic to talk to Cubby.";
export const noSpeechText = "Cubby did not hear anything. Try again.";
export const voiceStoppedText = "Voice input stopped. Try again or type.";

type VoiceSession = {
  recognizer?: SpeechRecognizer;
  stream?: MediaStream;
  transcript: string;
};

let stopActiveSession: (() => void) | undefined;

function subscribeToNothing() {
  return () => {};
}

function mediaErrorText(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  return name === "NotAllowedError" || name === "SecurityError" ? micDeniedText : voiceStoppedText;
}

function speechErrorText(code: string): string | undefined {
  if (code === "aborted") {
    return undefined;
  }
  if (code === "not-allowed" || code === "service-not-allowed") {
    return micDeniedText;
  }
  return code === "no-speech" ? noSpeechText : voiceStoppedText;
}

function releaseStream(stream: MediaStream | undefined) {
  stream?.getTracks().forEach((track) => track.stop());
}

type VoiceInputOptions = {
  blocked: boolean;
  onTranscript: (text: string) => void;
};

/**
 * Turns speech into text with the Web Speech API. The hook also holds the
 * mic stream, so the waveform can show the loudness. Each session ends on
 * Stop, on an error, when the recognizer ends by itself, when the tab is
 * hidden, when the device goes offline, when `blocked` turns true, and on
 * unmount. Every end releases the mic and gives the words heard so far,
 * the last interim words included, to `onTranscript`. Only one session
 * runs at a time in the page.
 */
export function useVoiceInput({ blocked, onTranscript }: VoiceInputOptions) {
  const supported = useSyncExternalStore(subscribeToNothing, voiceInputSupported, () => false);
  const [listening, setListening] = useState(false);
  const [stream, setStream] = useState<MediaStream | undefined>();
  const [error, setError] = useState<string | undefined>();
  const sessionRef = useRef<VoiceSession | undefined>(undefined);
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  });

  function finish(session: VoiceSession, errorText?: string) {
    if (sessionRef.current !== session) {
      return;
    }
    sessionRef.current = undefined;
    stopActiveSession = undefined;
    const recognizer = session.recognizer;
    if (recognizer) {
      recognizer.onresult = null;
      recognizer.onerror = null;
      recognizer.onend = null;
      try {
        recognizer.abort();
      } catch {}
    }
    releaseStream(session.stream);
    setStream(undefined);
    setListening(false);
    if (errorText) {
      setError(errorText);
    }
    if (session.transcript) {
      onTranscriptRef.current(session.transcript);
    }
  }

  function stop() {
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    // Release the mic hardware stream immediately so the browser recording indicator turns off
    releaseStream(session.stream);
    session.stream = undefined;
    setStream(undefined);
    setListening(false);

    const recognizer = session.recognizer;
    if (recognizer) {
      try {
        // recognizer.stop() tells the engine to finish processing audio and fire final onresult & onend
        recognizer.stop();
        const fallbackTimer = setTimeout(() => {
          finish(session);
        }, 1200);
        recognizer.onend = () => {
          clearTimeout(fallbackTimer);
          finish(session);
        };
      } catch {
        finish(session);
      }
    } else {
      finish(session);
    }
  }

  function listen(session: VoiceSession) {
    const Recognizer = speechRecognizerConstructor();
    if (!Recognizer) {
      finish(session, voiceStoppedText);
      return;
    }
    const recognizer = new Recognizer();
    recognizer.continuous = true;
    recognizer.interimResults = true;
    recognizer.lang = navigator.language || "en-US";
    recognizer.onresult = (event) => {
      session.transcript = transcriptOf(event.results);
    };
    recognizer.onerror = (event) => {
      // If we already received words, "no-speech" or "aborted" is just trailing silence / stop, not an error
      if ((event.error === "no-speech" && session.transcript) || event.error === "aborted") {
        finish(session);
        return;
      }
      finish(session, speechErrorText(event.error));
    };
    recognizer.onend = () => finish(session);
    session.recognizer = recognizer;
    try {
      recognizer.start();
    } catch {
      try {
        recognizer.continuous = false;
        recognizer.start();
      } catch {
        finish(session, voiceStoppedText);
      }
    }
  }

  async function start() {
    if (!supported || blocked || sessionRef.current) {
      return;
    }
    stopActiveSession?.();
    const session: VoiceSession = { transcript: "" };
    sessionRef.current = session;
    stopActiveSession = () => finish(session);
    setError(undefined);
    setListening(true);
    let micStream: MediaStream;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (mediaError) {
      finish(session, mediaErrorText(mediaError));
      return;
    }
    if (sessionRef.current !== session) {
      releaseStream(micStream);
      return;
    }
    session.stream = micStream;
    setStream(micStream);
    listen(session);
  }

  const stopOnBlock = useEffectEvent(stop);

  useEffect(() => {
    if (blocked) {
      stopOnBlock();
    }
  }, [blocked]);

  useEffect(() => {
    if (!listening) {
      return;
    }
    function stopWhenHidden() {
      if (document.visibilityState === "hidden") {
        stopOnBlock();
      }
    }
    function stopWhenOffline() {
      stopOnBlock();
    }
    document.addEventListener("visibilitychange", stopWhenHidden);
    window.addEventListener("offline", stopWhenOffline);
    return () => {
      document.removeEventListener("visibilitychange", stopWhenHidden);
      window.removeEventListener("offline", stopWhenOffline);
    };
  }, [listening]);

  useEffect(() => () => stopOnBlock(), []);

  return {
    supported,
    listening,
    stream,
    error,
    start,
    stop,
    clearError: () => setError(undefined),
  };
}

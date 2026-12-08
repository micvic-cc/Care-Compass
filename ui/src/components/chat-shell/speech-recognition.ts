export type SpeechResultEvent = Event & {
  resultIndex: number;
  results: SpeechRecognitionResultList;
};

export type SpeechErrorEvent = Event & {
  error: string;
};

export interface SpeechRecognizer extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognizerConstructor = new () => SpeechRecognizer;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognizerConstructor;
    webkitSpeechRecognition?: SpeechRecognizerConstructor;
  }
}

/**
 * Finds the Web Speech API recognizer. Chrome and Safari have it, with the
 * webkit prefix in some versions. Firefox does not have it.
 */
export function speechRecognizerConstructor(): SpeechRecognizerConstructor | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

export function voiceInputSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  return speechRecognizerConstructor() !== undefined && typeof navigator.mediaDevices?.getUserMedia === "function";
}

export function transcriptOf(results: SpeechRecognitionResultList): string {
  return Array.from(results, (result) => result[0]?.transcript ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

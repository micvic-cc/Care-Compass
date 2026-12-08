"use client";

import { useEffect, useRef } from "react";

const noiseFloor = 0.01;
const levelGain = 8;

function silence() {
  return 0;
}

/**
 * Measures the loudness of a mic stream. The level is the RMS (root mean
 * square) of the time domain samples above a small noise floor, scaled to
 * the range 0 to 1. It follows loudness only, not the words. The hook
 * closes its `AudioContext` when the stream changes or goes away.
 */
export function useAudioLevel(stream: MediaStream | undefined): () => number {
  const readRef = useRef<() => number>(silence);

  useEffect(() => {
    if (!stream || typeof window === "undefined" || !stream.getAudioTracks().length) {
      return;
    }
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) {
      return;
    }
    const context = new AudioContextClass();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    const samples = new Float32Array(analyser.fftSize);
    const source = context.createMediaStreamSource(stream);
    source.connect(analyser);
    void context.resume().catch(() => {});
    readRef.current = () => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) {
        sum += sample * sample;
      }
      const rms = Math.sqrt(sum / samples.length);
      return Math.min(1, Math.max(0, rms - noiseFloor) * levelGain);
    };
    return () => {
      readRef.current = silence;
      try {
        source.disconnect();
      } catch {}
      void context.close().catch(() => {});
    };
  }, [stream]);

  return () => readRef.current();
}

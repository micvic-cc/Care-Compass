"use client";

import { useSyncExternalStore } from "react";

export type Settings = { bearName: string; replay: boolean };

export const defaultSettings: Settings = { bearName: "Cubby", replay: false };

const storageKey = "care-compass.settings";
const changeEvent = "care-compass:settings";
const maxBearNameLength = 24;

let cachedRaw: string | null = null;
let cachedSettings: Settings = defaultSettings;

function parse(raw: string | null): Settings {
  if (!raw) return defaultSettings;
  try {
    const value = JSON.parse(raw) as Partial<Settings>;
    const bearName = typeof value.bearName === "string" && value.bearName.trim() ? value.bearName.trim() : defaultSettings.bearName;
    return { bearName: bearName.slice(0, maxBearNameLength), replay: value.replay === true };
  } catch {
    return defaultSettings;
  }
}

function read(): Settings {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(storageKey);
  } catch {
    raw = null;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedSettings = parse(raw);
  }
  return cachedSettings;
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}

/**
 * The user's settings (the bear name, and live or recorded agent runs), kept in localStorage so
 * they stay after a reload.
 */
export function useSettings(): [Settings, (next: Partial<Settings>) => void] {
  const settings = useSyncExternalStore(subscribe, read, () => defaultSettings);
  function update(next: Partial<Settings>) {
    const merged = parse(JSON.stringify({ ...read(), ...next }));
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(merged));
    } catch {
      return;
    }
    window.dispatchEvent(new Event(changeEvent));
  }
  return [settings, update];
}

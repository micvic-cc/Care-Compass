"use client";

import { useSyncExternalStore } from "react";

const storageKey = "clinic-plan.panel-open";
const changeEvent = "clinic-plan:panel-open";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}

function readPanelOpen(): boolean {
  try {
    return window.localStorage.getItem(storageKey) !== "false";
  } catch {
    return true;
  }
}

/**
 * Keeps the open state of the side panel in localStorage, so it stays
 * the same after a reload. The panel is open when nothing is stored.
 */
export function usePanelOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(subscribe, readPanelOpen, () => true);
  function setOpen(next: boolean) {
    try {
      window.localStorage.setItem(storageKey, String(next));
    } catch {
      return;
    }
    window.dispatchEvent(new Event(changeEvent));
  }
  return [open, setOpen];
}

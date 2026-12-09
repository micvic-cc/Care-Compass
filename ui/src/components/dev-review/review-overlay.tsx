"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReviewNote } from "@/lib/review-note";
import styles from "./review-overlay.module.css";

type Target = { element: Element; rect: DOMRect };
type SaveState = "idle" | "saving" | "saved" | "failed";

const popoverWidth = 320;
const margin = 12;

function describeElement(element: Element): string {
  const parts: string[] = [];
  let node: Element | null = element;
  while (node && node !== document.body && parts.length < 4) {
    const label = node.getAttribute("aria-label");
    const className = typeof node.className === "string" ? node.className.split(" ")[0] : "";
    const readableClass = className.replace(/^.*?_(.+?)__.*$/, "$1");
    parts.unshift(label ? `${node.tagName.toLowerCase()}[${label}]` : readableClass ? `${node.tagName.toLowerCase()}.${readableClass}` : node.tagName.toLowerCase());
    node = node.parentElement;
  }
  return parts.join(" > ");
}

function activeScreen(): string {
  const current = document.querySelector('nav[aria-label="Main"] [aria-current="page"]');
  return current?.getAttribute("aria-label") ?? "unknown";
}

function popoverPosition(rect: DOMRect): { left: number; top: number } {
  const left = Math.min(Math.max(margin, rect.left), window.innerWidth - popoverWidth - margin);
  const below = rect.bottom + margin;
  const top = below + 180 < window.innerHeight ? below : Math.max(margin, rect.top - 180 - margin);
  return { left, top };
}

/**
 * Local comment mode. Hold Alt and click any element, write a note and
 * press Enter. The note and the element's location go to
 * docs/ui-review.md through /api/dev-review. Only mounted in `next dev`.
 */
export function ReviewOverlay() {
  const [altHeld, setAltHeld] = useState(false);
  const [hover, setHover] = useState<DOMRect | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [note, setNote] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [count, setCount] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const popoverRef = useRef<HTMLFormElement>(null);

  const close = useCallback(() => {
    setTarget(null);
    setNote("");
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      setAltHeld(event.altKey);
      if (event.key === "Escape") close();
    };
    const onBlur = () => setAltHeld(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, [close]);

  useEffect(() => {
    if (!altHeld) return;
    const onMove = (event: MouseEvent) => {
      const element = document.elementFromPoint(event.clientX, event.clientY);
      if (!element || popoverRef.current?.contains(element)) return;
      setHover(element.getBoundingClientRect());
    };
    const onClick = (event: MouseEvent) => {
      if (!event.altKey) return;
      const element = event.target instanceof Element ? event.target : null;
      if (!element || popoverRef.current?.contains(element)) return;
      event.preventDefault();
      event.stopPropagation();
      setTarget({ element, rect: element.getBoundingClientRect() });
      setSaveState("idle");
    };
    window.addEventListener("mousemove", onMove, true);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("mousemove", onMove, true);
      window.removeEventListener("click", onClick, true);
    };
  }, [altHeld]);

  useEffect(() => {
    if (target) inputRef.current?.focus();
  }, [target]);

  const save = async () => {
    if (!target || !note.trim()) return;
    const payload: ReviewNote = {
      note: note.trim(),
      screen: activeScreen(),
      element: describeElement(target.element),
      text: (target.element.textContent ?? "").trim().slice(0, 160),
      path: window.location.pathname,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
    };
    setSaveState("saving");
    const response = await fetch("/api/dev-review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => null);
    if (response?.ok) {
      setSaveState("saved");
      setCount((value) => value + 1);
      close();
    } else {
      setSaveState("failed");
    }
  };

  const position = target ? popoverPosition(target.rect) : null;

  return (
    <>
      {altHeld && hover && !target && (
        <div className={styles.highlight} style={{ left: hover.left, top: hover.top, width: hover.width, height: hover.height }} />
      )}
      {target && <div className={styles.selected} style={{ left: target.rect.left, top: target.rect.top, width: target.rect.width, height: target.rect.height }} />}
      {target && position && (
        <form
          ref={popoverRef}
          className={styles.popover}
          style={{ left: position.left, top: position.top, width: popoverWidth }}
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <textarea
            ref={inputRef}
            className={styles.input}
            value={note}
            rows={3}
            placeholder="What should change here?"
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void save();
              }
            }}
          />
          <div className={styles.actions}>
            <span className={styles.hint}>{saveState === "failed" ? "Not saved. Try again." : "Enter saves. Esc cancels."}</span>
            <button type="button" className={styles.secondary} onClick={close}>
              Cancel
            </button>
            <button type="submit" className={styles.primary} disabled={!note.trim() || saveState === "saving"}>
              Save
            </button>
          </div>
        </form>
      )}
      <div className={styles.badge} aria-live="polite">
        {altHeld ? "Click an element to comment" : `Alt + click to comment · ${count} saved`}
      </div>
    </>
  );
}

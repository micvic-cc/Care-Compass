import type { CSSProperties } from "react";
import { splitWords } from "./reveal-timing";
import styles from "./thread.module.css";

type RevealTextProps = {
  text: string;
  startMs: number;
  wordGapMs: number;
};

/**
 * Shows text that appears word by word. The animated words are hidden
 * from screen readers, and a visually hidden copy gives them the full
 * text at once.
 */
export function RevealText({ text, startMs, wordGapMs }: RevealTextProps) {
  const parts = splitWords(text);
  const firstWordOffset = parts[0].length === 0 ? 1 : 0;
  return (
    <>
      <span aria-hidden="true">
        {parts.map((part, index) => {
          if (index % 2 === 1 || part.length === 0) {
            return part;
          }
          const delay = startMs + (index / 2 - firstWordOffset) * wordGapMs;
          return (
            <span key={index} className={styles.word} style={{ "--reveal-delay": `${delay}ms` } as CSSProperties}>
              {part}
            </span>
          );
        })}
      </span>
      <span className="visually-hidden">{text}</span>
    </>
  );
}

"use client";

import { useState } from "react";
import { Bear, BearAvatar } from "@/components/bear/bear";
import styles from "./bear-review.module.css";

const reviewSize = 200;

export function BearReview() {
  const [clipboardRun, setClipboardRun] = useState(0);
  const [clipboardFinished, setClipboardFinished] = useState(false);

  function replayClipboard() {
    setClipboardFinished(false);
    setClipboardRun((run) => run + 1);
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <span className={styles.label}>Mascot review</span>
        <h1 className={styles.title}>Bear animations</h1>
      </header>

      <section className={styles.row}>
        <figure className={styles.item}>
          <Bear animation="idle" size={reviewSize} />
          <figcaption className={styles.label}>Idle, loops</figcaption>
        </figure>
        <figure className={styles.item}>
          <Bear animation="map" size={reviewSize} />
          <figcaption className={styles.label}>Map, loops</figcaption>
        </figure>
        <figure className={styles.item}>
          <Bear
            key={clipboardRun}
            animation="clipboard"
            size={reviewSize}
            onFinish={() => setClipboardFinished(true)}
          />
          <figcaption className={styles.label}>
            Clipboard, {clipboardFinished ? "finished" : "playing"}
          </figcaption>
          <button type="button" className={styles.button} onClick={replayClipboard}>
            Replay clipboard
          </button>
        </figure>
      </section>

      <section className={styles.row}>
        <figure className={styles.item}>
          <BearAvatar size={36} />
          <figcaption className={styles.label}>Avatar, 36 px</figcaption>
        </figure>
        <figure className={styles.item}>
          <BearAvatar size={120} />
          <figcaption className={styles.label}>Avatar, 120 px</figcaption>
        </figure>
      </section>
    </main>
  );
}

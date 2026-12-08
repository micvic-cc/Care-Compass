import styles from "./cards.module.css";

export const cardFallbackText = "Could not show this part. The text above still has the answer.";

export function CardFallback() {
  return <p className={styles.fallback}>{cardFallbackText}</p>;
}

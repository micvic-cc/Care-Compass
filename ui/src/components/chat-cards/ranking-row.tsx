import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { ArrowDownIcon, ArrowUpIcon, GripIcon } from "@/components/icons/icons";
import type { RankingItem } from "@/lib/chat-types";
import styles from "./ranking.module.css";

export type RowPart = "row" | "up" | "down";

type RankingRowProps = {
  item: RankingItem;
  stopNumber: number;
  position: number;
  count: number;
  moved: boolean;
  dragging: boolean;
  shift: number;
  keysHintId: string;
  rowRef: (part: RowPart, element: HTMLElement | null) => void;
  handleProps: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    onPointerUp: (event: PointerEvent<HTMLElement>) => void;
    onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  };
  onStep: (step: -1 | 1, part: RowPart) => void;
};

export function RankingRow({
  item,
  stopNumber,
  position,
  count,
  moved,
  dragging,
  shift,
  keysHintId,
  rowRef,
  handleProps,
  onStep,
}: RankingRowProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLLIElement>) {
    if (!event.altKey || event.target !== event.currentTarget) {
      return;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      onStep(event.key === "ArrowUp" ? -1 : 1, "row");
    }
  }

  const rowClassName = [styles.rankRow, dragging ? styles.rankRowDragging : ""].filter(Boolean).join(" ");
  const style = dragging ? ({ "--drag-shift": `${shift}px` } as CSSProperties) : undefined;

  return (
    <li
      ref={(element) => rowRef("row", element)}
      className={rowClassName}
      style={style}
      tabIndex={0}
      aria-label={`Position ${position} of ${count}: stop ${stopNumber}, ${item.label}. ${moved ? "Moved by you." : item.detail}`}
      aria-describedby={keysHintId}
      onKeyDown={handleKeyDown}
    >
      <span className={styles.grip} {...handleProps} aria-hidden="true">
        <GripIcon />
      </span>
      <span className={item.flagged ? styles.badgeFlagged : styles.badge} aria-hidden="true">
        {stopNumber}
      </span>
      <span className={styles.rankText} aria-hidden="true">
        <span>{item.label}</span>
        <span className={styles.rankDetail}>{moved ? "Moved by you" : item.detail}</span>
      </span>
      <span className={styles.stepButtons}>
        <button
          type="button"
          ref={(element) => rowRef("up", element)}
          className={styles.iconButton}
          aria-label={`Move ${item.label} up`}
          disabled={position === 1}
          onClick={() => onStep(-1, "up")}
        >
          <ArrowUpIcon size={18} />
        </button>
        <button
          type="button"
          ref={(element) => rowRef("down", element)}
          className={styles.iconButton}
          aria-label={`Move ${item.label} down`}
          disabled={position === count}
          onClick={() => onStep(1, "down")}
        >
          <ArrowDownIcon size={18} />
        </button>
      </span>
    </li>
  );
}

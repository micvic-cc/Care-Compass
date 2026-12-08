"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { RankingComponent } from "@/lib/chat-types";
import cardStyles from "./cards.module.css";
import styles from "./ranking.module.css";
import { RankingRow, type RowPart } from "./ranking-row";
import { moveItem } from "./reorder";
import { useFlip } from "./use-flip";
import { useRankingDrag } from "./use-ranking-drag";

type RankingCardProps = {
  component: RankingComponent;
  onUseOrder: (order: number[]) => void;
  disabled?: boolean;
};

type FocusRequest = { id: string; part: RowPart };

/**
 * Shows the suggested order of stops. The user has the final say: drag a
 * row by its handle, use the up and down buttons, or focus a row and
 * press Alt with an arrow key. "Use this order" sends the stop numbers
 * in the new order as a chat message.
 */
export function RankingCard({ component, onUseOrder, disabled = false }: RankingCardProps) {
  const keysHintId = useId();
  const [order, setOrder] = useState(() => component.items.map((item) => item.id));
  const [movedIds, setMovedIds] = useState<ReadonlySet<string>>(new Set());
  const [announcement, setAnnouncement] = useState("");
  const elements = useRef(new Map<string, HTMLElement>());
  const focusRequest = useRef<FocusRequest | null>(null);

  const itemsById = new Map(component.items.map((item, index) => [item.id, { item, stopNumber: index + 1 }]));

  function markMoved(id: string, newOrder: string[]) {
    setMovedIds((current) => new Set(current).add(id));
    setAnnouncement(`Assigned ${itemsById.get(id)?.item.label} to Day ${newOrder.indexOf(id) + 1}.`);
  }

  const drag = useRankingDrag({
    order,
    rowElement: (id) => elements.current.get(`${id}:row`) ?? null,
    onReorder: (newOrder) => {
      captureRows();
      setOrder(newOrder);
    },
    onDrop: (id, moved) => {
      captureRows();
      if (moved) {
        markMoved(id, order);
      }
    },
  });
  const captureRows = useFlip(order, drag.draggingId, elements);

  function step(id: string, direction: -1 | 1, part: RowPart) {
    const from = order.indexOf(id);
    const to = from + direction;
    if (to < 0 || to >= order.length) {
      return;
    }
    const newOrder = moveItem(order, from, to);
    const atEdge = to === 0 || to === order.length - 1;
    focusRequest.current = { id, part: part !== "row" && atEdge ? "row" : part };
    captureRows();
    setOrder(newOrder);
    markMoved(id, newOrder);
  }

  useEffect(() => {
    const request = focusRequest.current;
    if (request) {
      focusRequest.current = null;
      elements.current.get(`${request.id}:${request.part}`)?.focus();
    }
  }, [order]);

  function sendOrder() {
    onUseOrder(order.map((id) => itemsById.get(id)?.stopNumber ?? 0));
  }

  return (
    <section className={styles.rankingBlock} aria-label="Choose one clinic location per Saturday">
      <div className={styles.rankingIntro}>
        <span className={styles.rankingEyebrow}>Daily Location Selection · 1 Neighborhood = 1 Saturday</span>
        <p className={cardStyles.prompt}>
          {component.prompt ||
            "Each row sets where the mobile van parks for that Saturday (9 AM – 2 PM). Drag rows or tap arrows to change which day visits which location."}
        </p>
      </div>
      <ol className={`${cardStyles.card} ${styles.rankList}`}>
        {order.map((id, index) => {
          const entry = itemsById.get(id);
          if (!entry) {
            return null;
          }
          return (
            <RankingRow
              key={id}
              item={entry.item}
              stopNumber={entry.stopNumber}
              position={index + 1}
              count={order.length}
              moved={movedIds.has(id)}
              dragging={drag.draggingId === id}
              shift={drag.shift}
              keysHintId={keysHintId}
              rowRef={(part, element) => {
                const key = `${id}:${part}`;
                if (element) {
                  elements.current.set(key, element);
                } else {
                  elements.current.delete(key);
                }
              }}
              handleProps={drag.handleProps(id)}
              onStep={(direction, part) => step(id, direction, part)}
            />
          );
        })}
      </ol>
      <p id={keysHintId} className="visually-hidden">
        Press Alt and the up or down arrow to move a stop.
      </p>
      <p className="visually-hidden" role="status">
        {announcement}
      </p>
      <div className={styles.useOrder}>
        <button type="button" className={cardStyles.primaryPill} onClick={sendOrder} disabled={disabled}>
          Confirm 4-Day Locations
        </button>
        <span className={cardStyles.hint}>Each row sets that Saturday’s clinic location</span>
      </div>
    </section>
  );
}

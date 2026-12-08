"use client";

import { useRef, useState, type PointerEvent } from "react";
import { dragShift, dropIndex, moveItem, type RowBox } from "./reorder";

type DragSession = {
  id: string;
  pointerId: number;
  startY: number;
  from: number;
  to: number;
  baseOrder: string[];
  boxes: RowBox[];
};

type RankingDragOptions = {
  order: string[];
  rowElement: (id: string) => HTMLElement | null;
  onReorder: (order: string[]) => void;
  onDrop: (id: string, moved: boolean) => void;
};

/**
 * Lets the user drag a row by its handle with pointer events, so mouse,
 * pen and touch all work. The list reorders while the row moves, and the
 * row stays under the pointer.
 */
export function useRankingDrag({ order, rowElement, onReorder, onDrop }: RankingDragOptions) {
  const session = useRef<DragSession | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [shift, setShift] = useState(0);

  function start(id: string, event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || session.current) {
      return;
    }
    const boxes = order.map((rowId) => {
      const rect = rowElement(rowId)?.getBoundingClientRect();
      return { top: rect?.top ?? 0, height: rect?.height ?? 0 };
    });
    const from = order.indexOf(id);
    event.currentTarget.setPointerCapture(event.pointerId);
    session.current = { id, pointerId: event.pointerId, startY: event.clientY, from, to: from, baseOrder: order, boxes };
    setDraggingId(id);
    setShift(0);
  }

  function move(event: PointerEvent<HTMLElement>) {
    const current = session.current;
    if (!current || current.pointerId !== event.pointerId) {
      return;
    }
    const offsetY = event.clientY - current.startY;
    const to = dropIndex(current.boxes, current.from, offsetY);
    if (to !== current.to) {
      current.to = to;
      onReorder(moveItem(current.baseOrder, current.from, to));
    }
    setShift(dragShift(current.boxes, current.from, to, offsetY));
  }

  function end(event: PointerEvent<HTMLElement>) {
    const current = session.current;
    if (!current || current.pointerId !== event.pointerId) {
      return;
    }
    session.current = null;
    setDraggingId(null);
    setShift(0);
    onDrop(current.id, current.to !== current.from);
  }

  return {
    draggingId,
    shift,
    handleProps: (id: string) => ({
      onPointerDown: (event: PointerEvent<HTMLElement>) => start(id, event),
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: end,
    }),
  };
}

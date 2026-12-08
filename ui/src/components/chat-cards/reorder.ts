export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export type RowBox = { top: number; height: number };

/**
 * Finds the slot for a dragged row. The row goes after every other row
 * whose middle is above the middle of the dragged row.
 */
export function dropIndex(boxes: readonly RowBox[], from: number, offsetY: number): number {
  const draggedMiddle = boxes[from].top + boxes[from].height / 2 + offsetY;
  return boxes.filter((box, index) => index !== from && box.top + box.height / 2 < draggedMiddle).length;
}

/**
 * Returns how far the dragged row must shift so that it stays under the
 * pointer after the list puts it in its new slot.
 */
export function dragShift(boxes: readonly RowBox[], from: number, to: number, offsetY: number): number {
  const newTop = to > from ? boxes[to].top + boxes[to].height - boxes[from].height : boxes[to].top;
  return offsetY - (newTop - boxes[from].top);
}

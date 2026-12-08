/**
 * Agent text arrives as Markdown. The app shows plain text, so the
 * emphasis and heading marks are removed.
 */
export function plainText(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\s)\*(\S.*?)\*(?=\s|$|[.,;:])/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

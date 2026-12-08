import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { ReviewNote } from "@/lib/review-note";

const reviewFile = path.join(process.cwd(), "docs", "ui-review.md");
const maxFieldLength = 2_000;

function field(value: unknown): string {
  return typeof value === "string" ? value.slice(0, maxFieldLength).replace(/\s+/g, " ").trim() : "";
}

function toEntry(note: ReviewNote, savedAt: Date): string {
  const lines = [
    `## ${savedAt.toISOString()} · ${note.screen || "unknown screen"}`,
    "",
    note.note,
    "",
    `- Element: \`${note.element}\``,
    ...(note.text ? [`- Text: "${note.text}"`] : []),
    `- Page: ${note.path} at ${note.viewport}`,
    "- Status: open",
  ];
  return `${lines.join("\n")}\n\n`;
}

/**
 * Saves one review note from the local comment mode to docs/ui-review.md.
 * It answers 404 outside `next dev`, so a deployed app never writes files.
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") {
    return new Response(null, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as Partial<ReviewNote> | null;
  const note: ReviewNote = {
    note: field(body?.note),
    screen: field(body?.screen),
    element: field(body?.element),
    text: field(body?.text),
    path: field(body?.path),
    viewport: field(body?.viewport),
  };
  if (!note.note) {
    return Response.json({ ok: false, error: "empty_note" }, { status: 400 });
  }
  await mkdir(path.dirname(reviewFile), { recursive: true });
  await appendFile(reviewFile, toEntry(note, new Date()), "utf8");
  return Response.json({ ok: true });
}

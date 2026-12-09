import { BookIcon, CalendarIcon, ChatIcon, MapIcon } from "@/components/icons/icons";

export type TabId = "map" | "chat" | "schedule" | "guide";

/**
 * The app tabs. Map comes first because the demo opens there.
 */
export const tabs = [
  { id: "map", label: "Map", Icon: MapIcon },
  { id: "chat", label: "Chat", Icon: ChatIcon },
  { id: "schedule", label: "Schedule", Icon: CalendarIcon },
  { id: "guide", label: "Guide", Icon: BookIcon },
] as const satisfies readonly { id: TabId; label: string; Icon: unknown }[];

export function tabLabel(tab: TabId): string {
  return tabs.find(({ id }) => id === tab)?.label ?? "";
}

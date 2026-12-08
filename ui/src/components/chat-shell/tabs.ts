import { CalendarIcon, ChatIcon, CheckShieldIcon, MapIcon } from "@/components/icons/icons";

export type TabId = "chat" | "map" | "schedule" | "check";

/**
 * The app tabs. Only Chat works now. "Check" is a placeholder name until
 * the team picks the final one.
 */
export const tabs = [
  { id: "chat", label: "Chat", Icon: ChatIcon },
  { id: "map", label: "Map", Icon: MapIcon },
  { id: "schedule", label: "Schedule", Icon: CalendarIcon },
  { id: "check", label: "Check", Icon: CheckShieldIcon },
] as const satisfies readonly { id: TabId; label: string; Icon: unknown }[];

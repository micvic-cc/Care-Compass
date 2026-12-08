import { CalendarIcon, ChatIcon, CheckShieldIcon, FlyerIcon, MapIcon } from "@/components/icons/icons";

export type TabId = "chat" | "map" | "schedule" | "check" | "flyers";

/**
 * The app tabs. Only Chat works now. "Check" is a placeholder name until
 * the team picks the final one. The Paper mocks show Flyers only in the
 * desktop rail, so the phone tab bar leaves it out.
 */
export const tabs = [
  { id: "chat", label: "Chat", Icon: ChatIcon },
  { id: "map", label: "Map", Icon: MapIcon },
  { id: "schedule", label: "Schedule", Icon: CalendarIcon },
  { id: "check", label: "Check", Icon: CheckShieldIcon },
] as const satisfies readonly { id: TabId; label: string; Icon: unknown }[];

export const railTabs = [...tabs, { id: "flyers", label: "Flyers", Icon: FlyerIcon }] as const;

export function tabLabel(tab: TabId): string {
  return railTabs.find(({ id }) => id === tab)?.label ?? "";
}

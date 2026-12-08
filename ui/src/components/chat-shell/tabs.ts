import { CalendarIcon, ChatIcon, CheckShieldIcon, FlyerIcon, MapIcon } from "@/components/icons/icons";

export type TabId = "map" | "chat" | "schedule" | "check" | "flyers";

/**
 * The app tabs, with Map first as the primary home workspace.
 * Both desktop NavRail and mobile BottomNav expose all five screens.
 */
export const tabs = [
  { id: "map", label: "Map", Icon: MapIcon },
  { id: "chat", label: "Chat", Icon: ChatIcon },
  { id: "schedule", label: "Schedule", Icon: CalendarIcon },
  { id: "check", label: "Check", Icon: CheckShieldIcon },
] as const satisfies readonly { id: TabId; label: string; Icon: unknown }[];

export const railTabs = [...tabs, { id: "flyers", label: "Flyers", Icon: FlyerIcon }] as const;

export function tabLabel(tab: TabId): string {
  return railTabs.find(({ id }) => id === tab)?.label ?? "";
}

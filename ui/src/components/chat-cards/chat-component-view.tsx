import type { ChatComponent } from "@/lib/chat-types";
import type { MapDataResponse } from "@/lib/map-types";
import { CardBoundary } from "./card-boundary";
import { MapCard } from "./map-card";
import { RankingCard } from "./ranking-card";
import { ScheduleCard } from "./schedule-card";

export type CardActions = {
  onUseOrder: (order: number[]) => void;
  onRetrySave: () => void;
  mapData?: MapDataResponse | null;
  onOpenMap?: (tractId?: string) => void;
  onOpenSchedule?: () => void;
  onOpenFlyers?: () => void;
  disabled: boolean;
};

function CardForKind({ component, actions }: { component: ChatComponent; actions: CardActions }) {
  switch (component.kind) {
    case "map":
      return <MapCard component={component} mapData={actions.mapData} onOpenMap={actions.onOpenMap} />;
    case "ranking":
      return <RankingCard component={component} onUseOrder={actions.onUseOrder} disabled={actions.disabled} />;
    case "schedule":
      return (
        <ScheduleCard
          component={component}
          onRetrySave={actions.onRetrySave}
          onOpenSchedule={actions.onOpenSchedule}
          onOpenFlyers={actions.onOpenFlyers}
          disabled={actions.disabled}
        />
      );
    default:
      throw new Error(`Unknown chat component ${JSON.stringify(component)}`);
  }
}

export function ChatComponentView({ component, actions }: { component: ChatComponent; actions: CardActions }) {
  return (
    <CardBoundary>
      <CardForKind component={component} actions={actions} />
    </CardBoundary>
  );
}

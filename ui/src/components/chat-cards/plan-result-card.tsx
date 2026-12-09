"use client";

import dynamic from "next/dynamic";
import type { MapComponent } from "@/lib/chat-types";
import type { AgentPlan, CountyKey, MapDataResponse, TractProperties } from "@/lib/map-types";
import styles from "./cards.module.css";

const ChatMapPreview = dynamic(() => import("./chat-map-preview").then((mod) => mod.ChatMapPreview), {
  ssr: false,
  loading: () => <div className={styles.chatMapLoading}>Loading the map</div>,
});

type PlanResultCardProps = {
  plan: AgentPlan;
  county: CountyKey;
  mapData: MapDataResponse | null;
  tractIndex: Map<string, TractProperties>;
  onOpenMap: (geoid?: string) => void;
  onEditPlan: () => void;
};

function stopLabel(geoid: string, tractIndex: Map<string, TractProperties>): string {
  const tract = tractIndex.get(geoid);
  return tract?.neighborhood || tract?.tract_name || `Census tract ${geoid}`;
}

/**
 * The result of a plan run in the chat: the stops on a small map and as
 * a list. The map opens the full map; "Edit plan" opens the draft plan
 * where the user reorders or removes stops.
 */
export function PlanResultCard({ plan, county, mapData, tractIndex, onOpenMap, onEditPlan }: PlanResultCardProps) {
  const title = county === "fulton" ? "Draft plan, Fulton County" : "Draft plan, The Bronx";
  const component: MapComponent = {
    kind: "map",
    title,
    stops: plan.stops.map((stop) => ({
      rank: stop.saturday,
      tractId: stop.tract_geoid,
      label: stopLabel(stop.tract_geoid, tractIndex),
      x: 0,
      y: 0,
    })),
  };
  return (
    <figure className={styles.card} aria-label={title}>
      <ChatMapPreview component={component} mapData={mapData} onSelectStop={(geoid) => onOpenMap(geoid)} />
      <figcaption className={styles.planResult}>
        <span className={styles.mapCaptionTitle}>{title}</span>
        <ol className={styles.planResultList}>
          {component.stops.map((stop) => (
            <li key={stop.rank}>
              <span className={styles.planResultDay}>Saturday {stop.rank}</span>
              <span>{stop.label}</span>
            </li>
          ))}
        </ol>
        <div className={styles.planResultActions}>
          <button type="button" className={styles.primaryPill} onClick={onEditPlan}>
            Edit plan
          </button>
          <button type="button" className={styles.pill} onClick={() => onOpenMap()}>
            Open map
          </button>
        </div>
      </figcaption>
    </figure>
  );
}

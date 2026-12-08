"use client";

import dynamic from "next/dynamic";
import type { MapComponent } from "@/lib/chat-types";
import type { MapDataResponse } from "@/lib/map-types";
import styles from "./cards.module.css";

const ChatMapPreview = dynamic(
  () => import("./chat-map-preview").then((mod) => mod.ChatMapPreview),
  {
    ssr: false,
    loading: () => <div className={styles.chatMapLoading}>Loading county map…</div>,
  },
);

type MapCardProps = {
  component: MapComponent;
  mapData?: MapDataResponse | null;
  onOpenMap?: (tractId?: string) => void;
};

/**
 * Renders the proposed 4 Saturday mobile clinic locations on a live Leaflet
 * choropleth map (USGS Public Domain basemap + 2020 Census tracts), with a
 * numbered day legend and a one-tap link into the full interactive Map screen.
 */
export function MapCard({ component, mapData, onOpenMap }: MapCardProps) {
  return (
    <figure className={styles.card} aria-label={component.title}>
      <ChatMapPreview
        component={component}
        mapData={mapData}
        onSelectStop={onOpenMap ? (geoid) => onOpenMap(geoid) : undefined}
      />
      <figcaption className={styles.mapCaptionRow}>
        <div>
          <span className={styles.mapCaptionTitle}>{component.title}</span>
          <span className={styles.mapCaptionSub}>
            Each pin (1–4) shows one Saturday clinic location. Darker shading indicates higher uninsured need.
          </span>
        </div>
        {onOpenMap && (
          <button type="button" className={styles.pill} onClick={() => onOpenMap()}>
            Open full map →
          </button>
        )}
      </figcaption>
      <ol className="visually-hidden">
        {component.stops.map((stop) => (
          <li key={stop.rank}>
            Day {stop.rank}: {stop.label}, tract {stop.tractId}.{stop.flagged ? " Flagged by Equity Auditor." : ""}
          </li>
        ))}
      </ol>
    </figure>
  );
}

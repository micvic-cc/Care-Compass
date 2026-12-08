"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { colorForMetric, getTractMetricValue } from "@/components/map-workspace/metric-config";
import type { MapComponent } from "@/lib/chat-types";
import type { CountyKey, MapDataResponse, TractProperties } from "@/lib/map-types";
import styles from "./cards.module.css";

type ChatMapPreviewProps = {
  component: MapComponent;
  mapData?: MapDataResponse | null;
  onSelectStop?: (geoid: string) => void;
};

function inferCounty(component: MapComponent): CountyKey {
  const firstId = component.stops[0]?.tractId ?? "";
  if (firstId.startsWith("13121")) return "fulton";
  if (firstId.startsWith("36005")) return "bronx";
  if (component.title.toLowerCase().includes("fulton") || component.title.toLowerCase().includes("atlanta")) {
    return "fulton";
  }
  return "bronx";
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function ChatMapPreview({ component, mapData, onSelectStop }: ChatMapPreviewProps) {
  const county = inferCounty(component);
  const [fetchedData, setFetchedData] = useState<MapDataResponse | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectStop);

  useEffect(() => {
    onSelectRef.current = onSelectStop;
  }, [onSelectStop]);

  const activeData = mapData?.county === county ? mapData : fetchedData?.county === county ? fetchedData : null;

  useEffect(() => {
    if (mapData?.county === county) return;
    let alive = true;
    const ctrl = new AbortController();
    fetch(`/api/map-data?county=${county}`, { signal: ctrl.signal })
      .then((res) => res.json() as Promise<MapDataResponse>)
      .then((json) => {
        if (alive) setFetchedData(json);
      })
      .catch(() => {
        // Non-fatal: map still renders USGS basemap
      });
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [county, mapData?.county]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const defaultCenter: [number, number] = county === "fulton" ? [33.76, -84.42] : [40.8448, -73.8648];
    const map = L.map(containerRef.current, {
      center: defaultCenter,
      zoom: county === "fulton" ? 10 : 12,
      zoomControl: true,
      scrollWheelZoom: false,
      preferCanvas: true,
    });
    L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}", {
      attribution: "USGS The National Map",
      maxNativeZoom: 16,
      maxZoom: 18,
    }).addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [county]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (layersRef.current) {
      layersRef.current.remove();
      layersRef.current = null;
    }

    const group = L.layerGroup();
    const stopIds = new Set(component.stops.map((s) => s.tractId));
    const tractById = new Map<string, TractProperties>();

    if (activeData && activeData.tracts.features.length > 0) {
      for (const feat of activeData.tracts.features) {
        tractById.set(feat.properties.geo_id, feat.properties);
      }
      const geoLayer = L.geoJSON(activeData.tracts as unknown as GeoJSON.GeoJsonObject, {
        style: (feature) => {
          const props = (feature?.properties ?? {}) as TractProperties;
          const val = getTractMetricValue(props, "pct_uninsured");
          const isStop = stopIds.has(props.geo_id);
          return {
            fillColor: colorForMetric("pct_uninsured", val),
            fillOpacity: isStop ? 0.82 : 0.56,
            color: isStop ? "#15171c" : "#64748b",
            weight: isStop ? 2.2 : 0.6,
          };
        },
      });
      geoLayer.addTo(group);
    }

    const pinCoords: [number, number][] = [];
    for (const stop of component.stops) {
      const tract = tractById.get(stop.tractId);
      if (!tract || tract.latitude === null || tract.longitude === null) continue;
      pinCoords.push([tract.latitude, tract.longitude]);

      const borderStyle = stop.flagged ? "3px dashed #dc2626" : "3px solid #15171c";
      const bgColor = stop.flagged ? "#ffffff" : "#f5c400";
      const icon = L.divIcon({
        className: "",
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        html:
          `<div style="width:32px;height:32px;border-radius:50%;` +
          `background:${bgColor};border:${borderStyle};` +
          `box-shadow:0 2px 6px rgba(0,0,0,0.3);` +
          `display:flex;align-items:center;justify-content:center;` +
          `font-weight:800;font-size:13px;color:#15171c;cursor:pointer;">` +
          `${stop.rank}` +
          `</div>`,
      });
      const marker = L.marker([tract.latitude, tract.longitude], { icon, zIndexOffset: 500 });
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4">` +
          `<strong>Day ${stop.rank} · ${escapeHtml(stop.label)}</strong><br/>` +
          `<span>Tract ${escapeHtml(stop.tractId)}</span>` +
          `${stop.flagged ? `<br/><strong style="color:#b91c1c">Flagged by Equity Auditor</strong>` : ""}` +
          `</div>`,
      );
      marker.on("click", () => {
        onSelectRef.current?.(stop.tractId);
      });
      marker.addTo(group);
    }

    group.addTo(map);
    layersRef.current = group;

    if (pinCoords.length >= 2) {
      map.fitBounds(L.latLngBounds(pinCoords), { padding: [36, 36], maxZoom: 13 });
    } else if (activeData) {
      map.setView(activeData.center, activeData.zoom);
    }
  }, [activeData, component]);

  return (
    <div
      ref={containerRef}
      className={styles.chatMapCanvas}
      aria-label={component.title}
    />
  );
}

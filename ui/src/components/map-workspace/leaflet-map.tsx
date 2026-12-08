"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import type {
  AgentAudit,
  AgentPlan,
  ChoroplethMetric,
  MapDataResponse,
  TractProperties,
} from "@/lib/map-types";
import { colorForMetric, getTractMetricValue, METRIC_SPECS } from "./metric-config";
import styles from "./map-workspace.module.css";

type LeafletMapProps = {
  data: MapDataResponse | null;
  metric: ChoroplethMetric;
  showSubways: boolean;
  showClinics: boolean;
  plan: AgentPlan | null;
  audit: AgentAudit | null;
  selectedTractId: string | null;
  focusRequest: { geoid: string; seq: number } | null;
  onSelectTract: (props: TractProperties) => void;
};

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function severityRingColor(severity: "pass" | "warn" | "fail" | undefined): string {
  if (severity === "fail") return "#dc2626";
  if (severity === "warn") return "#d97706";
  if (severity === "pass") return "#15803d";
  return "#15171c";
}

export function LeafletMap({
  data,
  metric,
  showSubways,
  showClinics,
  plan,
  audit,
  selectedTractId,
  focusRequest,
  onSelectTract,
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tractsLayerRef = useRef<L.GeoJSON | null>(null);
  const subwaysLayerRef = useRef<L.LayerGroup | null>(null);
  const clinicsLayerRef = useRef<L.LayerGroup | null>(null);
  const stopsLayerRef = useRef<L.LayerGroup | null>(null);
  const lastCountyRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelectTract);
  useEffect(() => {
    onSelectRef.current = onSelectTract;
  }, [onSelectTract]);

  // 1. Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }
    const map = L.map(containerRef.current, {
      center: [40.8448, -73.835],
      zoom: 12,
      zoomControl: false,
      preferCanvas: true,
    });
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Basemap: USGS The National Map (US Public Domain)",
      maxNativeZoom: 16,
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 2. Render choropleth GeoJSON tracts whenever data, metric, or selection changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tractsLayerRef.current) {
      tractsLayerRef.current.remove();
      tractsLayerRef.current = null;
    }
    if (!data || data.tracts.features.length === 0) {
      return;
    }

    if (lastCountyRef.current !== data.county) {
      map.setView(data.center, data.zoom, { animate: true });
      lastCountyRef.current = data.county;
    }

    const spec = METRIC_SPECS[metric];
    const stopSet = new Set((plan?.stops ?? []).map((s) => s.tract_geoid));

    const isTouch = window.matchMedia("(hover: none)").matches;
    const layer = L.geoJSON(data.tracts as unknown as GeoJSON.GeoJsonObject, {
      style: (feature) => {
        const props = (feature?.properties ?? {}) as TractProperties;
        const val = getTractMetricValue(props, metric);
        const isSelected = props.geo_id === selectedTractId;
        const isPlanned = stopSet.has(props.geo_id);
        return {
          fillColor: colorForMetric(metric, val),
          fillOpacity: isSelected ? 0.85 : isPlanned ? 0.78 : 0.62,
          color: isSelected ? "#15171c" : isPlanned ? "#15171c" : "#475569",
          weight: isSelected ? 3 : isPlanned ? 2.2 : 0.75,
        };
      },
      onEachFeature: (feature, featureLayer) => {
        const props = (feature.properties ?? {}) as TractProperties;
        if (!isTouch) {
          const val = getTractMetricValue(props, metric);
          const valStr = val !== null ? spec.format(val) : "N/A";
          const title = props.neighborhood || props.tract_name || `Tract ${props.geo_id}`;
          featureLayer.bindTooltip(
            `<strong>${escapeHtml(title)}</strong><br/>` +
              `<span style="color:#64748b">${escapeHtml(props.geo_id)}</span><br/>` +
              `${escapeHtml(spec.shortLabel)}: <strong>${escapeHtml(valStr)}</strong>`,
            { sticky: true, direction: "top", opacity: 0.96 },
          );
        }
        featureLayer.on("click", () => {
          onSelectRef.current(props);
        });
      },
    });

    layer.addTo(map);
    tractsLayerRef.current = layer;
  }, [data, metric, selectedTractId, plan]);

  // 3. Render Bronx ADA vs. non-ADA subway stations
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (subwaysLayerRef.current) {
      subwaysLayerRef.current.remove();
      subwaysLayerRef.current = null;
    }
    if (!data || !showSubways || data.subwayStations.length === 0) {
      return;
    }

    const group = L.layerGroup();
    for (const st of data.subwayStations) {
      const isAda = st.ada === 1;
      const marker = L.circleMarker([st.latitude, st.longitude], {
        radius: isAda ? 6.5 : 4.5,
        fillColor: isAda ? "#15803d" : "#475569",
        color: "#ffffff",
        weight: isAda ? 2 : 1.2,
        fillOpacity: isAda ? 0.95 : 0.8,
      });
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4">` +
          `<strong>${escapeHtml(st.stop_name)}</strong>` +
          `${st.daytime_routes ? ` (${escapeHtml(st.daytime_routes)})` : ""}<br/>` +
          `<span>${escapeHtml(st.structure ?? "Subway")}</span> · ` +
          `<strong style="color:${isAda ? "#15803d" : "#b91c1c"}">` +
          `${isAda ? "ADA Elevator Accessible" : "No ADA Elevator (Stairs Only)"}</strong>` +
          `</div>`,
      );
      marker.addTo(group);
    }
    group.addTo(map);
    subwaysLayerRef.current = group;
  }, [data, showSubways]);

  // 4. Render Federal Care Sites (FQHCs & HRSA Health Centers vs. Hospitals)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (clinicsLayerRef.current) {
      clinicsLayerRef.current.remove();
      clinicsLayerRef.current = null;
    }
    if (!data || !showClinics || data.careSites.length === 0) {
      return;
    }

    const group = L.layerGroup();
    for (const site of data.careSites) {
      const isHospital = site.site_kind.toLowerCase().includes("hospital");
      const hrs = site.hours_per_week;
      const radius = isHospital ? 6 : hrs ? Math.max(4.5, Math.min(8.5, 3.5 + hrs / 14)) : 4.5;
      const marker = L.circleMarker([site.latitude, site.longitude], {
        radius,
        fillColor: isHospital ? "#94a3b8" : "#0284c7",
        color: "#15171c",
        weight: 1.2,
        fillOpacity: isHospital ? 0.7 : 0.88,
      });
      const hrsLabel =
        hrs !== null
          ? `${hrs} hrs/week (HRSA reported)`
          : isHospital
            ? "Hospital (not sliding-scale safety-net)"
            : "Weekly hours not published in CMS layer";
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4">` +
          `<strong>${escapeHtml(site.name)}</strong><br/>` +
          `<span>${escapeHtml(site.site_kind)}</span><br/>` +
          `${site.address ? `<span>${escapeHtml(site.address)}</span><br/>` : ""}` +
          `<strong>${escapeHtml(hrsLabel)}</strong>` +
          `</div>`,
      );
      marker.addTo(group);
    }
    group.addTo(map);
    clinicsLayerRef.current = group;
  }, [data, showClinics]);

  // 5. Render the 4 Saturday Van Stop numbered pins with Audit verdict rings
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (stopsLayerRef.current) {
      stopsLayerRef.current.remove();
      stopsLayerRef.current = null;
    }
    if (!data || !plan || plan.stops.length === 0) {
      return;
    }

    const tractById = new Map<string, TractProperties>();
    for (const feat of data.tracts.features) {
      tractById.set(feat.properties.geo_id, feat.properties);
    }
    const findingByTract = new Map<string, { severity: "pass" | "warn" | "fail"; detail: string }>();
    for (const f of audit?.findings ?? []) {
      findingByTract.set(f.tract_geoid, { severity: f.severity, detail: f.detail });
    }

    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const pinSize = coarsePointer ? 40 : 34;
    const halfPin = pinSize / 2;
    const group = L.layerGroup();
    for (const stop of plan.stops) {
      const props = tractById.get(stop.tract_geoid);
      if (!props || props.latitude === null || props.longitude === null) {
        continue;
      }
      const finding = findingByTract.get(stop.tract_geoid);
      const ringColor = severityRingColor(finding?.severity);
      const icon = L.divIcon({
        className: "",
        iconSize: [pinSize, pinSize],
        iconAnchor: [halfPin, halfPin],
        html:
          `<div style="width:${pinSize}px;height:${pinSize}px;border-radius:50%;` +
          `background:#f5c400;border:4px solid ${ringColor};` +
          `box-shadow:0 2px 8px rgba(0,0,0,0.35);` +
          `display:flex;align-items:center;justify-content:center;` +
          `font-weight:800;font-size:${coarsePointer ? 15 : 14}px;color:#15171c;cursor:pointer;">` +
          `${stop.saturday}` +
          `</div>`,
      });
      const marker = L.marker([props.latitude, props.longitude], { icon, zIndexOffset: 1000 });
      marker.on("click", () => {
        onSelectRef.current(props);
      });
      const hood = props.neighborhood || props.tract_name || stop.tract_geoid;
      const sevText = finding ? finding.severity.toUpperCase() : "PENDING AUDIT";
      marker.bindTooltip(
        `<strong>Saturday ${stop.saturday} · ${escapeHtml(hood)}</strong><br/>` +
          `Audit: <strong>${escapeHtml(sevText)}</strong>`,
        { direction: "top", offset: [0, -16] },
      );
      marker.addTo(group);
    }
    group.addTo(map);
    stopsLayerRef.current = group;
  }, [data, plan, audit]);

  // 6. Fly to tract when requested from a Saturday card
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !data || !focusRequest) return;
    const match = data.tracts.features.find((f) => f.properties.geo_id === focusRequest.geoid);
    if (match && match.properties.latitude !== null && match.properties.longitude !== null) {
      map.flyTo([match.properties.latitude, match.properties.longitude], Math.max(map.getZoom(), 14), {
        duration: 0.7,
      });
    }
  }, [data, focusRequest]);

  return <div ref={containerRef} className={styles.mapCanvas} aria-label="Interactive public health equity map" />;
}

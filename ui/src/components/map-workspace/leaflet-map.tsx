"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import type {
  AgentAudit,
  AgentPlan,
  ChoroplethMetric,
  MapDataResponse,
  ParkingSpot,
  TractProperties,
} from "@/lib/map-types";
import { colorForMetric, getTractMetricValue, METRIC_SPECS } from "./metric-config";
import type { StreetFocusState } from "./use-clinic-workspace";
import styles from "./map-workspace.module.css";

type LeafletMapProps = {
  data: MapDataResponse | null;
  metric: ChoroplethMetric;
  showSubways: boolean;
  showClinics: boolean;
  aerialView: boolean;
  plan: AgentPlan | null;
  audit: AgentAudit | null;
  selectedTractId: string | null;
  focusRequest: { geoid: string; seq: number; zoom?: number } | null;
  overviewSeq: number;
  streetFocus: StreetFocusState | null;
  droppingCustomPin: boolean;
  onSelectTract: (props: TractProperties) => void;
  onSelectParkingCandidate: (day: number, spot: ParkingSpot) => void;
  onDropCustomPin: (lat: number, lon: number) => void;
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
  aerialView,
  plan,
  audit,
  selectedTractId,
  focusRequest,
  overviewSeq,
  streetFocus,
  droppingCustomPin,
  onSelectTract,
  onSelectParkingCandidate,
  onDropCustomPin,
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseTileRef = useRef<L.TileLayer | null>(null);
  const tractsLayerRef = useRef<L.GeoJSON | null>(null);
  const subwaysLayerRef = useRef<L.LayerGroup | null>(null);
  const clinicsLayerRef = useRef<L.LayerGroup | null>(null);
  const stopsLayerRef = useRef<L.LayerGroup | null>(null);
  const streetLayerRef = useRef<L.LayerGroup | null>(null);
  const lastCountyRef = useRef<string | null>(null);

  const onSelectRef = useRef(onSelectTract);
  const onSelectParkingRef = useRef(onSelectParkingCandidate);
  const onDropPinRef = useRef(onDropCustomPin);
  const droppingPinRef = useRef(droppingCustomPin);

  useEffect(() => {
    onSelectRef.current = onSelectTract;
  }, [onSelectTract]);

  useEffect(() => {
    onSelectParkingRef.current = onSelectParkingCandidate;
  }, [onSelectParkingCandidate]);

  useEffect(() => {
    onDropPinRef.current = onDropCustomPin;
  }, [onDropCustomPin]);

  useEffect(() => {
    droppingPinRef.current = droppingCustomPin;
  }, [droppingCustomPin]);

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
    map.on("click", (ev: L.LeafletMouseEvent) => {
      if (droppingPinRef.current) {
        onDropPinRef.current(ev.latlng.lat, ev.latlng.lng);
      }
    });

    mapRef.current = map;
    const resizeObserver = new ResizeObserver(() => map.invalidateSize());
    resizeObserver.observe(containerRef.current);
    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 1b. Swap between USGS Street/Topo and USGS Aerial Curb Orthoimagery (both 100% US Public Domain)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseTileRef.current) {
      baseTileRef.current.remove();
      baseTileRef.current = null;
    }
    const url = aerialView
      ? "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"
      : "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}";
    const attribution = aerialView
      ? "Aerial Orthoimagery: USGS The National Map (US Public Domain)"
      : "Basemap: USGS The National Map (US Public Domain)";
    const tile = L.tileLayer(url, {
      attribution,
      maxNativeZoom: 16,
      maxZoom: 19,
    });
    tile.addTo(map);
    baseTileRef.current = tile;
  }, [aerialView]);

  // 2. Render choropleth GeoJSON tracts (semi-transparent when zoomed into street-level curb view)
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
    const inStreetMode = Boolean(streetFocus);
    const streetGeoid = streetFocus?.geoid ?? null;

    const isTouch = window.matchMedia("(hover: none)").matches;
    const layer = L.geoJSON(data.tracts as unknown as GeoJSON.GeoJsonObject, {
      style: (feature) => {
        const props = (feature?.properties ?? {}) as TractProperties;
        const val = getTractMetricValue(props, metric);
        const isSelected = props.geo_id === selectedTractId || props.geo_id === streetGeoid;
        const isPlanned = stopSet.has(props.geo_id);
        if (inStreetMode) {
          return {
            fillColor: colorForMetric(metric, val),
            fillOpacity: props.geo_id === streetGeoid ? 0.08 : 0.02,
            color: props.geo_id === streetGeoid ? "#f5c400" : "rgba(148, 163, 184, 0.35)",
            weight: props.geo_id === streetGeoid ? 2.2 : 0.6,
            dashArray: props.geo_id === streetGeoid ? "6 4" : undefined,
          };
        }
        return {
          fillColor: colorForMetric(metric, val),
          fillOpacity: isSelected ? 0.82 : isPlanned ? 0.76 : 0.56,
          color: isSelected ? "#15171c" : isPlanned ? "#15171c" : "rgba(71, 85, 105, 0.55)",
          weight: isSelected ? 2.6 : isPlanned ? 2 : 0.55,
        };
      },
      onEachFeature: (feature, featureLayer) => {
        const props = (feature.properties ?? {}) as TractProperties;
        if (!isTouch && !inStreetMode) {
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
        featureLayer.on("click", (ev: L.LeafletMouseEvent) => {
          if (droppingPinRef.current) {
            L.DomEvent.stopPropagation(ev);
            onDropPinRef.current(ev.latlng.lat, ev.latlng.lng);
            return;
          }
          onSelectRef.current(props);
        });
      },
    });

    layer.addTo(map);
    tractsLayerRef.current = layer;
  }, [data, metric, selectedTractId, plan, streetFocus]);

  // 3. Render Bronx ADA vs. non-ADA subway stations
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (subwaysLayerRef.current) {
      subwaysLayerRef.current.remove();
      subwaysLayerRef.current = null;
    }
    if (!data || !showSubways || Boolean(streetFocus) || data.subwayStations.length === 0) {
      return;
    }

    const group = L.layerGroup();
    for (const st of data.subwayStations) {
      const isAda = st.ada === 1;
      const marker = L.circleMarker([st.latitude, st.longitude], {
        radius: isAda ? 5 : 3.5,
        fillColor: isAda ? "#15803d" : "#64748b",
        color: "#ffffff",
        weight: 1.2,
        fillOpacity: isAda ? 0.9 : 0.72,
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
  }, [data, showSubways, streetFocus]);

  // 4. Render Federal Care Sites
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (clinicsLayerRef.current) {
      clinicsLayerRef.current.remove();
      clinicsLayerRef.current = null;
    }
    if (!data || !showClinics || Boolean(streetFocus) || data.careSites.length === 0) {
      return;
    }

    const group = L.layerGroup();
    for (const site of data.careSites) {
      const isHospital = site.site_kind.toLowerCase().includes("hospital");
      const hrs = site.hours_per_week;
      const radius = isHospital ? 4.5 : 3.8;
      const marker = L.circleMarker([site.latitude, site.longitude], {
        radius,
        fillColor: isHospital ? "#94a3b8" : "#0284c7",
        color: "#ffffff",
        weight: 1,
        fillOpacity: isHospital ? 0.65 : 0.82,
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
  }, [data, showClinics, streetFocus]);

  // 5. Render the 4 Saturday Van Stop numbered pins (positioned at exact street parking coordinates when chosen!)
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
      if (!props) continue;
      const lat = stop.parking?.latitude ?? props.latitude;
      const lon = stop.parking?.longitude ?? props.longitude;
      if (lat === null || lon === null) continue;

      const finding = findingByTract.get(stop.tract_geoid);
      const ringColor = severityRingColor(finding?.severity);
      const isFocusedDay = streetFocus?.day === stop.saturday;
      const icon = L.divIcon({
        className: "",
        iconSize: isFocusedDay ? [64, 32] : [pinSize, pinSize],
        iconAnchor: isFocusedDay ? [32, 16] : [halfPin, halfPin],
        html: isFocusedDay
          ? `<div style="padding:4px 9px;border-radius:999px;background:#f5c400;border:3px solid #15171c;` +
            `box-shadow:0 3px 10px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;` +
            `font-weight:900;font-size:12px;letter-spacing:0.04em;color:#15171c;white-space:nowrap;">` +
            `VAN · D${stop.saturday}</div>`
          : `<div style="width:${pinSize}px;height:${pinSize}px;border-radius:50%;` +
            `background:#f5c400;border:4px solid ${ringColor};` +
            `box-shadow:0 2px 8px rgba(0,0,0,0.35);` +
            `display:flex;align-items:center;justify-content:center;` +
            `font-weight:800;font-size:${coarsePointer ? 15 : 14}px;color:#15171c;cursor:pointer;">` +
            `${stop.saturday}` +
            `</div>`,
      });
      const marker = L.marker([lat, lon], { icon, zIndexOffset: isFocusedDay ? 2000 : 1000 });
      marker.on("click", () => {
        onSelectRef.current(props);
      });
      const hood = props.neighborhood || props.tract_name || stop.tract_geoid;
      const sevText = finding ? finding.severity.toUpperCase() : "PENDING AUDIT";
      const curbLine = stop.parking ? `<br/>Park: <strong>${escapeHtml(stop.parking.label)}</strong>` : "";
      marker.bindTooltip(
        `<strong>Day ${stop.saturday} · ${escapeHtml(hood)}</strong>${curbLine}<br/>` +
          `Audit: <strong>${escapeHtml(sevText)}</strong>`,
        { direction: "top", offset: [0, -16] },
      );
      marker.addTo(group);
    }
    group.addTo(map);
    stopsLayerRef.current = group;
  }, [data, plan, audit, streetFocus?.day]);

  // 6. Render Street-Level TIGERweb Named Roads + Candidate Curb Markers (`P1`..`P8`)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (streetLayerRef.current) {
      streetLayerRef.current.remove();
      streetLayerRef.current = null;
    }
    if (!streetFocus) return;

    const group = L.layerGroup();

    if (streetFocus.streets.length > 0) {
      const roadGeo = L.geoJSON(
        {
          type: "FeatureCollection",
          features: streetFocus.streets,
        } as unknown as GeoJSON.GeoJsonObject,
        {
          style: (feature) => {
            const cls = feature?.properties?.roadClass;
            const isMajor = cls === "primary" || cls === "secondary";
            return {
              color: aerialView ? "rgba(255, 255, 255, 0.28)" : "rgba(30, 41, 59, 0.24)",
              weight: isMajor ? 2 : 1.2,
              opacity: 1,
            };
          },
          onEachFeature: (feature, roadLayer) => {
            const name = feature.properties?.name;
            if (name && name !== "Local street") {
              roadLayer.bindTooltip(`<strong>${escapeHtml(String(name))}</strong>`, {
                sticky: true,
                direction: "top",
              });
            }
          },
        },
      );
      roadGeo.addTo(group);
    }

    const activeStop = plan?.stops.find((s) => s.saturday === streetFocus.day);
    const activeSpotId = activeStop?.parking?.id ?? null;

    streetFocus.candidates.slice(0, 4).forEach((cand, idx) => {
      if (cand.id === activeSpotId) return; // VAN · D# badge already marks the active spot
      const bg = cand.kind === "partner_facility" ? "#0284c7" : "#15803d";
      const fg = "#ffffff";
      const icon = L.divIcon({
        className: "",
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        html:
          `<div style="width:24px;height:24px;border-radius:999px;background:${bg};color:${fg};` +
          `border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.38);` +
          `display:flex;align-items:center;justify-content:center;font-weight:800;font-size:10px;cursor:pointer;">` +
          `P${idx + 1}</div>`,
      });
      const m = L.marker([cand.latitude, cand.longitude], { icon, zIndexOffset: 1500 });
      m.bindTooltip(
        `<strong>Option P${idx + 1} · ${escapeHtml(cand.label)}</strong><br/>` +
          `<span>${escapeHtml(cand.cornerOrBay)}</span>`,
        { direction: "top", offset: [0, -10] },
      );
      m.on("click", () => {
        onSelectParkingRef.current(streetFocus.day, cand);
      });
      m.addTo(group);
    });

    group.addTo(map);
    streetLayerRef.current = group;
  }, [streetFocus, aerialView, plan]);

  // 7. Fly to tract or street-level curb zoom when requested
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !data || !focusRequest) return;
    const stopForFocus = plan?.stops.find((s) => s.tract_geoid === focusRequest.geoid);
    const match = data.tracts.features.find((f) => f.properties.geo_id === focusRequest.geoid);
    const targetLat = stopForFocus?.parking?.latitude ?? match?.properties.latitude ?? null;
    const targetLon = stopForFocus?.parking?.longitude ?? match?.properties.longitude ?? null;
    if (targetLat !== null && targetLon !== null) {
      const targetZoom = focusRequest.zoom ?? Math.max(map.getZoom(), 14);
      map.flyTo([targetLat, targetLon], targetZoom, { duration: 0.75 });
    }
  }, [data, focusRequest, plan]);

  // 8. Return smoothly to full county overview when exiting Street Drill-Down
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !data || overviewSeq === 0) return;
    map.flyTo(data.center, data.zoom, { duration: 0.65 });
  }, [data, overviewSeq]);

  return (
    <div
      ref={containerRef}
      className={`${styles.mapCanvas} ${aerialView ? styles.mapCanvasAerial : ""} ${
        droppingCustomPin ? styles.mapCanvasCrosshair : ""
      }`}
      aria-label="Interactive public health equity and street parking map"
    />
  );
}

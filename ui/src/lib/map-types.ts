import type { ChatComponent } from "./chat-types";

export type CountyKey = "bronx" | "fulton";

export type ChoroplethMetric =
  | "pct_uninsured"
  | "pct_high_bp"
  | "pct_diabetes"
  | "pct_asthma"
  | "pct_lack_transport"
  | "pct_mobility_difficulty"
  | "ada_subway_gap_m"
  | "km_to_safety_net"
  | "mean_pm";

export type VanKitId =
  | "cardiometabolic"
  | "respiratory"
  | "primary_care"
  | "mobility_access"
  | "community_chw";

export type ResolutionScale = "tract" | "grid_12km" | "facility" | "health_service_area";

export type ParkingSpotKind =
  | "sheltered_curb"
  | "ada_transit_plaza"
  | "transit_entrance"
  | "transit_corridor_curb"
  | "partner_facility"
  | "custom_curb";

export type ParkingSpot = {
  id: string;
  kind: ParkingSpotKind;
  label: string;
  streetAddress: string;
  crossStreet: string;
  cornerOrBay: string;
  adaAccessible: boolean;
  distanceMeters: number | null;
  vanClearanceNote: string;
  permitNote: string;
  latitude: number;
  longitude: number;
  source: string;
};

export type StreetLineFeature = {
  type: "Feature";
  properties: {
    name: string;
    roadClass: "primary" | "secondary" | "local";
  };
  geometry: {
    type: "LineString" | "MultiLineString";
    coordinates: unknown;
  };
};

export type PlanStop = {
  saturday: number;
  tract_geoid: string;
  reason: string;
  resolution: ResolutionScale;
  parking?: ParkingSpot | null;
};

export type RankedLocation = {
  position: number;
  tract_geoid: string;
  name: string | null;
  ranking: string;
  score: number | null;
  rank_in_county: number | null;
  suggested_saturday: number | null;
  reason: string;
  figures: Record<string, number | null>;
};

export type AgentPlan = {
  status: "planned" | "no_data";
  county_fips: string;
  stops: PlanStop[];
  problem?: string | null;
};

export type AuditFinding = {
  tract_geoid: string;
  severity: "pass" | "warn" | "fail";
  detail: string;
};

export type AuditGroupRow = {
  group: string;
  share_of_county: number | null;
  share_of_catchment: number | null;
  share_of_high_need: number | null;
  share_of_reached: number | null;
  high_need_residents: number | null;
  high_need_residents_reached: number | null;
  coverage: number | null;
  representation: number | null;
  judged: boolean;
};

export type AuditAttemptSummary = {
  ranking_id: string;
  label: string;
  verdict: "accept" | "reject";
  finding: string;
  worst_group: string | null;
  worst_representation: number | null;
};

export type AuditCommunication = {
  pct_limited_english_near_stops: number | null;
  pct_limited_english_county: number | null;
  pct_no_internet_near_stops: number | null;
  pct_no_internet_county: number | null;
};

export type AgentAudit = {
  verdict: "approve" | "revise";
  findings: AuditFinding[];
  rankingLabel?: string | null;
  summary?: string | null;
  catchmentKm?: number | null;
  catchmentResidents?: number | null;
  highNeedResidents?: number | null;
  highNeedReached?: number | null;
  overallCoverage?: number | null;
  guideRule?: string | null;
  worstGroup?: string | null;
  worstRepresentation?: number | null;
  breached?: boolean;
  groups?: AuditGroupRow[];
  communication?: AuditCommunication | null;
  attempts?: AuditAttemptSummary[];
  caveats?: string[];
};

export type FlyerStopBlock = {
  saturday: number;
  geo_id: string | null;
  english: string;
  spanish: string;
};

export type BilingualFlyer = {
  english: string;
  spanish: string;
  raw: string;
  stops?: FlyerStopBlock[];
};

export type TractProperties = {
  geo_id: string;
  tract_name: string | null;
  neighborhood: string | null;
  total_pop: number | null;
  latitude: number | null;
  longitude: number | null;
  pct_uninsured: number | null;
  pct_uninsured_all_ages: number | null;
  pct_checkup: number | null;
  pct_asthma: number | null;
  pct_copd: number | null;
  pct_diabetes: number | null;
  pct_high_bp: number | null;
  pct_mobility_difficulty: number | null;
  pct_lack_transport: number | null;
  pct_no_vehicle: number | null;
  pct_no_vehicle_acs2024: number | null;
  pct_age_65_plus: number | null;
  pct_limited_english: number | null;
  pct_no_internet: number | null;
  km_to_any_care: number | null;
  km_to_safety_net: number | null;
  extra_km_if_uninsured: number | null;
  mean_pm: number | null;
  max_hpsa_score: number | null;
  meters_to_nearest_subway: number | null;
  nearest_subway_name: string | null;
  nearest_subway_ada: number | null;
  meters_to_nearest_ada_subway: number | null;
  nearest_ada_subway_name: string | null;
  ada_subway_gap_m: number | null;
  bus_stops_400m: number | null;
  bus_shelters_400m: number | null;
  pct_commute_public_transit: number | null;
  pct_commute_60_plus_min: number | null;
  schedule_rank?: number | null;
  scheduled_week?: string | null;
  target_saturday_date?: string | null;
  resident_explanation?: string | null;
  priority_score?: number | null;
  pollution_rank?: number | null;
  shortage_rank?: number | null;
  access_rank?: number | null;
  composite_bad_score?: number | null;
};

export type GeoJsonGeometry = {
  type: "Polygon" | "MultiPolygon";
  coordinates: unknown;
};

export type TractFeature = {
  type: "Feature";
  id: string;
  geometry: GeoJsonGeometry;
  properties: TractProperties;
};

export type CareSitePoint = {
  name: string;
  site_kind: string;
  address: string | null;
  city: string | null;
  zip_code: string | null;
  hours_per_week: number | null;
  latitude: number;
  longitude: number;
};

export type SubwayStationPoint = {
  stop_name: string;
  line: string | null;
  daytime_routes: string | null;
  structure: string | null;
  ada: number;
  latitude: number;
  longitude: number;
};

export type CountyCaveats = {
  tract_count: number;
  total_population: number;
  pm25_min: number | null;
  pm25_max: number | null;
  pm25_p90_to_p10: number | null;
  disease_total_weeks: number;
  disease_usable_weeks: number;
  health_service_area: string | null;
  hsa_counties: string | null;
  live_shortage_areas: number;
  shortage_facilities: number;
  ada_subway_total: number;
  ada_subway_accessible: number;
  tracts_with_ada_gap: number;
  tracts_with_safety_net_gap: number;
  max_km_to_safety_net: number | null;
};

export type MapDataResponse = {
  county: CountyKey;
  countyName: string;
  countyFips: string;
  center: [number, number];
  zoom: number;
  hasTransitLayer: boolean;
  source: "bigquery" | "fallback";
  cachedAt: string;
  tracts: {
    type: "FeatureCollection";
    features: TractFeature[];
  };
  careSites: CareSitePoint[];
  subwayStations: SubwayStationPoint[];
  caveats: CountyCaveats;
  warning?: string;
};

export type StageState = "idle" | "running" | "done" | "revise";

export type PipelineStages = {
  planner: StageState;
  auditor: StageState;
  explainer: StageState;
};

export type StreamToolCall = {
  name: string;
  args: Record<string, unknown>;
};

export type StreamTurn = {
  id: string;
  author: string;
  text: string;
  toolCalls: StreamToolCall[];
  components: ChatComponent[];
  invalidComponent?: boolean;
};

export type ChatStreamEvent =
  | { type: "meta"; sessionId: string; source: "agent" | "mock" }
  | { type: "stage"; agent: "planner" | "auditor" | "explainer"; state: StageState }
  | { type: "turn"; turn: StreamTurn }
  | { type: "plan"; plan: AgentPlan }
  | { type: "ranked_locations"; locations: RankedLocation[] }
  | { type: "audit"; audit: AgentAudit }
  | { type: "explanation"; flyer: BilingualFlyer }
  | { type: "done" }
  | { type: "error"; message: string };

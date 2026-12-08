"""Planner-side data access. Fixed SQL over the health dataset only.

Nothing in this module may name the audit dataset or any race or ethnicity column. That is
the rule the architecture rests on, and tests/unit/test_siting.py checks it.

Every query names its columns. No `SELECT *`: on the facility tables that is how named
individuals would get in.
"""

from google.cloud import bigquery

from . import params as config

_client = None

BURDEN_COLUMNS = [
    "geo_id",
    "total_pop",
    "latitude",
    "longitude",
    "pct_uninsured",
    "pct_uninsured_all_ages",
    "pct_checkup",
    "pct_diabetes",
    "pct_high_bp",
    "pct_asthma",
    "pct_copd",
    "pct_no_vehicle",
    "pct_age_65_plus",
    "pct_mobility_difficulty",
    "pct_limited_english",
    "pct_no_internet",
]
# Published for 40 states only, and absent from some snapshots. Used when it is there.
OPTIONAL_BURDEN_COLUMNS = ["pct_lack_transport"]

# The team's own table: transit access per tract, and a neighborhood name. Joined when it
# is there. Distances in it are straight lines from the tract center, as its
# resolution_note says.
TRANSIT_COLUMNS = {
    "nearest_nta_name": "neighborhood",
    "meters_to_nearest_ada_subway": "meters_to_nearest_ada_subway",
    "meters_to_nearest_subway": "meters_to_nearest_subway",
    "bus_stops_400m": "bus_stops_400m",
    "pct_commute_60_plus_min": "pct_commute_60_plus_min",
}


def _bq() -> bigquery.Client:
    global _client
    if _client is None:
        _client = bigquery.Client(project=config.PROJECT or None, location=config.LOCATION)
    return _client


def _table(name: str) -> str:
    return f"`{_bq().project}.{config.HEALTH_DATASET}.{name}`"


def _columns(name: str) -> set[str]:
    table = _bq().get_table(f"{_bq().project}.{config.HEALTH_DATASET}.{name}")
    return {f.name for f in table.schema}


def _rows(sql: str) -> list[dict]:
    return [dict(r.items()) for r in _bq().query(sql).result()]


def fetch_burden() -> list[dict]:
    """One row per census tract: who is sick, who is uninsured, who cannot get around."""
    have = _columns("burden_tracts")
    cols = [c for c in BURDEN_COLUMNS + OPTIONAL_BURDEN_COLUMNS if c in have]
    return _rows(f"SELECT {', '.join(cols)} FROM {_table('burden_tracts')} ORDER BY geo_id")


def _transit_columns() -> set[str]:
    try:
        return _columns(config.TRANSIT_TABLE)
    except Exception:  # the table is the team's add-on; most counties will not have it
        return set()


def fetch_access() -> list[dict]:
    """One row per census tract: straight-line distance to care, the federal shortage
    score where one is live, and the team's transit figures where that table exists."""
    select = ["a.geo_id", "a.km_to_any_care", "a.km_to_safety_net", "a.extra_km_if_uninsured"]
    joins = []
    if {"GEO_ID", "HPSA_SCORE"} <= _columns("shortage_areas"):
        # GEO_ID is mixed-grain in this layer: some rows are a county. Tract rows only.
        select.append("h.hpsa_score")
        joins.append(f"""LEFT JOIN (
              SELECT GEO_ID AS geo_id, MAX(HPSA_SCORE) AS hpsa_score
              FROM {_table("shortage_areas")}
              WHERE LENGTH(GEO_ID) = 11
              GROUP BY GEO_ID) h USING (geo_id)""")
    if "min_distance_meters" in _columns("agent_pat_tract_clinic_distances"):
        select.append("ROUND(pcd.min_distance_meters / 1000.0, 2) AS km_to_pat_clinic")
        joins.append(f"LEFT JOIN {_table('agent_pat_tract_clinic_distances')} pcd USING (geo_id)")
    transit = _transit_columns()
    wanted = {src: dst for src, dst in TRANSIT_COLUMNS.items() if src in transit}
    if wanted:
        select += [f"t.{src} AS {dst}" for src, dst in wanted.items()]
        joins.append(f"LEFT JOIN {_table(config.TRANSIT_TABLE)} t USING (geo_id)")
    return _rows(f"""
        SELECT {", ".join(select)}
        FROM {_table("tract_access")} a
        {" ".join(joins)}
        ORDER BY a.geo_id""")


def fetch_scheduled() -> list[dict]:
    """Tracts pre-scheduled or prioritized by the scheduling data agent."""
    if "schedule_rank" not in _columns("agent_scheduled_table"):
        return []
    return _rows(f"""
        SELECT geo_id, schedule_rank, scheduled_week,
               FORMAT_DATE('%Y-%m-%d', target_saturday_date) AS target_saturday_date,
               ROUND(priority_score, 2) AS priority_score,
               resident_explanation, total_pop, latitude, longitude,
               pct_asthma, pct_uninsured, pct_no_vehicle, km_to_safety_net, extra_km_if_uninsured
        FROM {_table("agent_scheduled_table")}
        ORDER BY schedule_rank""")


def fetch_patient_risk() -> dict | None:
    """Urgent care risk analysis from the patient data agent."""
    if "avg_pct_asthma" not in _columns("agent_pat_urgent_care_risk_analysis"):
        return None
    rows = _rows(f"""
        SELECT county, fips,
               FORMAT_TIMESTAMP('%Y-%m-%d', week_end) AS week_end,
               ROUND(avg_pct_asthma, 1) AS avg_pct_asthma,
               ROUND(avg_pct_copd, 1) AS avg_pct_copd,
               ROUND(avg_pct_diabetes, 1) AS avg_pct_diabetes,
               ROUND(avg_pct_high_bp, 1) AS avg_pct_high_bp,
               recent_weekly_visit_pct, urgent_care_risk_score
        FROM {_table("agent_pat_urgent_care_risk_analysis")}
        LIMIT 1""")
    return rows[0] if rows else None


def fetch_context() -> dict:
    """County-level facts and the things the data cannot say. Never a ranking input."""
    air = _rows(f"""
        SELECT COUNT(*) AS tracts, ROUND(MIN(mean_pm), 2) AS min_mean_pm,
               ROUND(MAX(mean_pm), 2) AS max_mean_pm
        FROM {_table("exposure_tracts")}""")[0]
    weeks = _rows(f"""
        SELECT COUNT(*) AS weeks, COUNTIF(percent_visits_covid IS NOT NULL) AS weeks_with_data,
               ANY_VALUE(hsa_counties) AS hsa_counties
        FROM {_table("disease_weekly")}""")[0]
    disease = _rows(f"""
        SELECT FORMAT_TIMESTAMP('%Y-%m-%d', week_end) AS week_end, hsa_counties,
               percent_visits_covid, percent_visits_influenza, percent_visits_rsv,
               ed_trends_covid, ed_trends_influenza, ed_trends_rsv
        FROM {_table("disease_weekly")}
        WHERE percent_visits_covid IS NOT NULL
        ORDER BY week_end DESC LIMIT 1""")
    sites = _rows(f"""
        SELECT site_kind, COUNT(*) AS n FROM {_table("care_sites")}
        GROUP BY site_kind ORDER BY n DESC""")
    shortage = _rows(f"SELECT COUNT(*) AS n FROM {_table('shortage_areas')}")[0]["n"]
    gap = _rows(f"""
        SELECT COUNT(*) AS tracts, COUNTIF(extra_km_if_uninsured > 0) AS gap_tracts,
               ROUND(APPROX_QUANTILES(km_to_safety_net, 2)[OFFSET(1)], 2) AS median_km,
               ROUND(MAX(km_to_safety_net), 1) AS worst_km,
               SUM(IF(km_to_safety_net > {config.FAR_FROM_SAFETY_NET_KM}, total_pop, 0)) AS far_pop
        FROM {_table("tract_access")}""")[0]
    scheduled = fetch_scheduled()
    patient_risk = fetch_patient_risk()
    return {
        "air": air,
        "disease": disease[0] if disease else None,
        "disease_weeks": weeks,
        "care_sites": sites,
        "shortage_areas": shortage,
        "access": gap,
        "county_line": county_line(),
        "scheduled": scheduled,
        "patient_risk": patient_risk,
    }


# A tract counts as affected when a safety-net site over the county line is at least this
# much closer than the nearest one inside it.
COUNTY_LINE_KM = 0.5


def county_line() -> dict | None:
    """What the county line does to distance. `tract_access` measures to sites inside the
    county only. The challenge tables also hold a statewide site list, so where it is
    loaded we count the tracts with a closer safety-net site over the line. None when the
    statewide list is not there: then the effect is unmeasured, and the plan says so."""
    try:
        if "site_kind" not in _columns("care_sites_state"):
            return None
        rows = _rows(f"""
            WITH s AS (
              SELECT ST_GEOGPOINT(longitude, latitude) AS g
              FROM {_table("care_sites_state")}
              WHERE site_kind IN ('FQHC', 'Health Center site')
                AND latitude IS NOT NULL AND longitude IS NOT NULL),
            near AS (
              SELECT b.geo_id,
                     MIN(ST_DISTANCE(ST_GEOGPOINT(b.longitude, b.latitude), s.g)) / 1000 AS km
              FROM {_table("burden_tracts")} b CROSS JOIN s
              GROUP BY b.geo_id)
            SELECT a.geo_id, ROUND(a.km_to_safety_net - n.km, 1) AS closer_by_km
            FROM {_table("tract_access")} a JOIN near n USING (geo_id)
            WHERE a.km_to_safety_net - n.km > {COUNTY_LINE_KM}
            ORDER BY closer_by_km DESC, a.geo_id""")
    except Exception:  # an add-on measurement: its absence must not stop a plan
        return None
    return {
        "threshold_km": COUNTY_LINE_KM,
        "tracts": [r["geo_id"] for r in rows],
        "largest_km": rows[0]["closer_by_km"] if rows else 0.0,
    }

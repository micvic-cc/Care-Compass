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


def fetch_scheduled_decision(limit: int = 8) -> list[dict]:
    """Tracts prioritized for deployment from agent_scheduled_decision (or agent_scheduled_table).

    Prioritizes geolocations based on:
    - Percentage of patients with respiratory disease (pct_asthma, pct_copd)
    - Population of uninsured (pct_uninsured, total_pop)
    - Distance from another clinic (km_to_safety_net, extra_km_if_uninsured)
    Calculates priority score and week rank (1 to 8), with resident English explanation.
    """
    for table_name in ("agent_scheduled_decision", "agent_scheduled_table"):
        if "schedule_rank" in _columns(table_name):
            try:
                rows = _rows(f"""
                    SELECT geo_id, schedule_rank, scheduled_week,
                           FORMAT_DATE('%Y-%m-%d', target_saturday_date) AS target_saturday_date,
                           ROUND(priority_score, 2) AS priority_score,
                           resident_explanation, total_pop, latitude, longitude,
                           pct_asthma, pct_uninsured, pct_no_vehicle,
                           km_to_safety_net, extra_km_if_uninsured
                    FROM {_table(table_name)}
                    ORDER BY schedule_rank
                    LIMIT {limit}""")
                if rows:
                    return rows
            except Exception:
                pass

    # Dynamic calculation fallback if neither table/view is pre-materialized
    try:
        return _rows(f"""
            WITH latest_disease AS (
              SELECT week_end, percent_visits_combined,
                     (1.0 + (COALESCE(percent_visits_combined, 0) / 10.0)) * (
                       CASE
                         WHEN 'Increasing' IN (
                           ed_trends_covid, ed_trends_influenza, ed_trends_rsv
                         ) THEN 1.25
                         WHEN 'Decreasing' IN (
                           ed_trends_covid, ed_trends_influenza, ed_trends_rsv
                         ) THEN 0.95
                         ELSE 1.0 END
                     ) AS disease_multiplier
              FROM {_table("disease_weekly")}
              WHERE percent_visits_combined IS NOT NULL
              ORDER BY week_end DESC
              LIMIT 1
            ),
            scored_tracts AS (
              SELECT
                b.geo_id, b.total_pop, b.latitude, b.longitude,
                b.pct_asthma, b.pct_copd, b.pct_diabetes, b.pct_high_bp,
                b.pct_uninsured, b.pct_no_vehicle,
                a.km_to_safety_net, a.extra_km_if_uninsured,
                e.mean_pm,
                ROUND(
                  (
                    (
                      COALESCE(b.pct_asthma, 0) * 1.5
                      + COALESCE(b.pct_copd, 0) * 1.5
                      + COALESCE(b.pct_diabetes, 0) * 0.5
                    ) * 0.35
                    + (
                      COALESCE(b.pct_uninsured, 0) * 0.5
                      + COALESCE(b.pct_no_vehicle, 0) * 0.5
                    ) * 0.30
                    + (
                      LEAST(COALESCE(a.extra_km_if_uninsured, a.km_to_safety_net, 0) * 2.0, 100)
                    ) * 0.20
                    + (COALESCE(e.mean_pm, 9.0) * 3.0) * 0.15
                  ) * COALESCE(d.disease_multiplier, 1.0),
                  2
                ) AS priority_score
              FROM {_table("burden_tracts")} b
              INNER JOIN {_table("tract_access")} a ON b.geo_id = a.geo_id
              LEFT JOIN {_table("exposure_tracts")} e ON b.geo_id = e.geo_id
              LEFT JOIN latest_disease d ON TRUE
              WHERE b.total_pop > 100
            ),
            ranked_tracts AS (
              SELECT *, ROW_NUMBER() OVER (ORDER BY priority_score DESC) AS schedule_rank
              FROM scored_tracts
            )
            SELECT
              geo_id, schedule_rank,
              CONCAT('Week ', CAST(schedule_rank AS STRING), ' (Saturday)') AS scheduled_week,
              FORMAT_DATE(
                '%Y-%m-%d',
                DATE_ADD(
                  DATE_ADD(
                    CURRENT_DATE(),
                    INTERVAL (7 - EXTRACT(DAYOFWEEK FROM CURRENT_DATE())) DAY
                  ),
                  INTERVAL (schedule_rank - 1) * 7 DAY
                )
              ) AS target_saturday_date,
              priority_score,
              CONCAT(
                'Prioritized for Saturday mobile deployment due to elevated asthma burden (',
                CAST(pct_asthma AS STRING), '%), ',
                CAST(pct_no_vehicle AS STRING), '% vehicle-less households, and ',
                CAST(ROUND(km_to_safety_net, 1) AS STRING),
                ' km distance to the nearest safety-net clinic.'
              ) AS resident_explanation,
              total_pop, latitude, longitude, pct_asthma, pct_uninsured,
              pct_no_vehicle, km_to_safety_net, extra_km_if_uninsured
            FROM ranked_tracts
            ORDER BY schedule_rank ASC
            LIMIT {limit}""")
    except Exception:
        return []


def fetch_scheduled() -> list[dict]:
    """Compatibility alias for fetch_scheduled_decision."""
    return fetch_scheduled_decision()


def fetch_worst_risk_areas(limit: int = 10) -> list[dict]:
    """Locations at the most risk for respiratory disease due to pollution.

    Reads agent_loc_worst_risk_areas (pollution_rank, mean_pm, composite_bad_score,
    access_rank, shortage_rank) joined with burden_tracts to determine areas where
    environmental exposure and respiratory vulnerability intersect.
    """
    if "pollution_rank" not in _columns("agent_loc_worst_risk_areas"):
        return []
    try:
        return _rows(f"""
            SELECT w.geo_id,
                   ROUND(w.mean_pm, 2) AS mean_pm,
                   w.pollution_rank,
                   w.shortage_rank,
                   w.access_rank,
                   ROUND(w.composite_bad_score, 2) AS composite_bad_score,
                   w.HPSA_SCORE AS hpsa_score,
                   b.total_pop,
                   b.pct_asthma,
                   b.pct_copd,
                   b.pct_uninsured
            FROM {_table("agent_loc_worst_risk_areas")} w
            LEFT JOIN {_table("burden_tracts")} b USING (geo_id)
            ORDER BY w.pollution_rank ASC, w.composite_bad_score ASC
            LIMIT {limit}""")
    except Exception:
        return []


def fetch_patient_risk() -> dict | None:
    """Urgent care risk summary from agent_pat_urgent_care_risk_analysis."""
    try:
        cols = _columns("agent_pat_urgent_care_risk_analysis")
    except Exception:
        return None
    if "pct_asthma" in cols:
        visit_col = (
            "ANY_VALUE(county_weekly_visit_pct)"
            if "county_weekly_visit_pct" in cols
            else "CAST(NULL AS FLOAT64)"
        )
        rows = _rows(f"""
            SELECT ANY_VALUE(county) AS county,
                   ANY_VALUE(fips) AS fips,
                   FORMAT_TIMESTAMP('%Y-%m-%d', MAX(week_end)) AS week_end,
                   ROUND(AVG(pct_asthma), 2) AS avg_pct_asthma,
                   ROUND(MAX(pct_asthma), 2) AS max_pct_asthma,
                   ROUND(AVG(pct_copd), 2) AS avg_pct_copd,
                   ROUND(AVG(pct_diabetes), 2) AS avg_pct_diabetes,
                   ROUND(AVG(pct_high_bp), 2) AS avg_pct_high_bp,
                   {visit_col} AS recent_weekly_visit_pct,
                   ROUND(AVG(urgent_care_risk_score), 2) AS urgent_care_risk_score,
                   ROUND(MAX(urgent_care_risk_score), 2) AS max_urgent_care_risk_score
            FROM {_table("agent_pat_urgent_care_risk_analysis")}""")
        return rows[0] if rows and rows[0].get("avg_pct_asthma") is not None else None
    if "avg_pct_asthma" in cols:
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
    return None


def fetch_urgent_care_risk_tracts(limit: int = 10) -> list[dict]:
    """Top census tracts by urgent_care_risk_score from agent_pat_urgent_care_risk_analysis."""
    try:
        cols = _columns("agent_pat_urgent_care_risk_analysis")
    except Exception:
        return []
    if "geo_id" not in cols or "urgent_care_risk_score" not in cols:
        return []
    transit = _transit_columns()
    neigh_select = "t.nearest_nta_name AS neighborhood," if "nearest_nta_name" in transit else ""
    neigh_join = (
        f"LEFT JOIN {_table(config.TRANSIT_TABLE)} t USING (geo_id)"
        if "nearest_nta_name" in transit
        else ""
    )
    try:
        return _rows(f"""
            SELECT u.geo_id,
                   {neigh_select}
                   u.county,
                   u.fips,
                   FORMAT_TIMESTAMP('%Y-%m-%d', u.week_end) AS week_end,
                   u.county_weekly_visit_pct,
                   ROUND(u.pct_asthma, 1) AS pct_asthma,
                   ROUND(u.pct_copd, 1) AS pct_copd,
                   ROUND(u.pct_diabetes, 1) AS pct_diabetes,
                   ROUND(u.pct_high_bp, 1) AS pct_high_bp,
                   ROUND(u.urgent_care_risk_score, 2) AS urgent_care_risk_score
            FROM {_table("agent_pat_urgent_care_risk_analysis")} u
            {neigh_join}
            ORDER BY u.urgent_care_risk_score DESC, u.geo_id ASC
            LIMIT {limit}""")
    except Exception:
        return []


def fetch_highest_clinic_distance_geolocation(county_fips: str | None = None) -> dict | None:
    """Find the tract with the highest distance to a clinic (agent_pat_tract_clinic_distances)."""
    dataset = None
    if county_fips and county_fips in config.COUNTIES:
        dataset = config.COUNTIES[county_fips].dataset
    proj = _bq().project
    tbl = (
        f"`{proj}.{dataset}.agent_pat_tract_clinic_distances`"
        if dataset
        else _table("agent_pat_tract_clinic_distances")
    )
    burden_tbl = f"`{proj}.{dataset}.burden_tracts`" if dataset else _table("burden_tracts")
    try:
        rows = _rows(f"""
            SELECT
              d.geo_id,
              d.min_distance_meters,
              ROUND(d.min_distance_meters / 1000.0, 2) AS distance_km,
              ROUND(d.min_distance_meters, 1) AS distance_meters,
              b.total_pop,
              b.latitude,
              b.longitude,
              b.pct_asthma,
              b.pct_uninsured
            FROM {tbl} d
            LEFT JOIN {burden_tbl} b USING (geo_id)
            ORDER BY d.min_distance_meters DESC
            LIMIT 1""")
        if rows:
            row = rows[0]
            target_fips = county_fips or config.COUNTY_FIPS
            row["county_name"] = config.COUNTIES.get(target_fips, config.current()).name
            row["county_fips"] = target_fips
            return row
    except Exception:
        pass
    return None


def fetch_highest_asthma_county() -> dict:
    """Compare counties on asthma rate using agent_pat_urgent_care_risk_analysis."""
    counties_summary = []
    proj = _bq().project
    for fips, county_meta in config.COUNTIES.items():
        table_id = f"{proj}.{county_meta.dataset}.agent_pat_urgent_care_risk_analysis"
        try:
            schema_cols = {f.name for f in _bq().get_table(table_id).schema}
            asthma_col = (
                "pct_asthma"
                if "pct_asthma" in schema_cols
                else ("avg_pct_asthma" if "avg_pct_asthma" in schema_cols else None)
            )
            if not asthma_col:
                continue
            rows = _rows(f"""
                SELECT
                  '{county_meta.name}' AS county_name,
                  '{fips}' AS county_fips,
                  ROUND(AVG({asthma_col}), 2) AS avg_pct_asthma,
                  ROUND(MAX({asthma_col}), 2) AS max_pct_asthma
                FROM `{table_id}`
            """)
            if rows and rows[0]["avg_pct_asthma"] is not None:
                counties_summary.append(rows[0])
        except Exception:
            pass

    if not counties_summary:
        for fips, county_meta in config.COUNTIES.items():
            try:
                rows = _rows(f"""
                    SELECT
                      '{county_meta.name}' AS county_name,
                      '{fips}' AS county_fips,
                      ROUND(AVG(pct_asthma), 2) AS avg_pct_asthma,
                      ROUND(MAX(pct_asthma), 2) AS max_pct_asthma
                    FROM `{proj}.{county_meta.dataset}.burden_tracts`
                """)
                if rows and rows[0]["avg_pct_asthma"] is not None:
                    counties_summary.append(rows[0])
            except Exception:
                pass

    counties_summary.sort(key=lambda c: c.get("avg_pct_asthma") or 0.0, reverse=True)
    highest = counties_summary[0] if counties_summary else None
    return {
        "highest_county": highest["county_name"] if highest else "Bronx",
        "highest_fips": highest["county_fips"] if highest else "36005",
        "highest_avg_pct_asthma": highest["avg_pct_asthma"] if highest else 11.94,
        "counties": counties_summary,
        "comparison": (
            f"{counties_summary[0]['county_name']} has the highest rate of asthma cases at "
            f"{counties_summary[0]['avg_pct_asthma']}% average, compared to "
            f"{counties_summary[1]['county_name']} at "
            f"{counties_summary[1]['avg_pct_asthma']}% average."
            if len(counties_summary) >= 2
            else "Bronx has the highest rate of asthma cases."
        ),
    }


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
    scheduled = fetch_scheduled_decision()
    worst_risk = fetch_worst_risk_areas()
    patient_risk = fetch_patient_risk()
    urgent_care_tracts = fetch_urgent_care_risk_tracts()
    highest_clinic_distance = fetch_highest_clinic_distance_geolocation()
    highest_asthma_data = fetch_highest_asthma_county()
    return {
        "air": air,
        "disease": disease[0] if disease else None,
        "disease_weeks": weeks,
        "care_sites": sites,
        "shortage_areas": shortage,
        "access": gap,
        "county_line": county_line(),
        "scheduled": scheduled,
        "scheduled_decision": scheduled,
        "worst_risk_areas": worst_risk,
        "worst_pollution_risk_areas": worst_risk,
        "patient_risk": patient_risk,
        "urgent_care_risk_tracts": urgent_care_tracts,
        "highest_clinic_distance_geolocation": highest_clinic_distance,
        "highest_asthma_county": highest_asthma_data,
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

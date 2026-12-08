-- Align Bronx (a4i_health_bronx) and Fulton (a4i_health_fulton) BigQuery datasets:
--   1. Builds the four derived agent_* tables in a4i_health_bronx to match a4i_health_fulton:
--      - agent_loc_worst_risk_areas (deduplicating shortage_areas by GEO_ID)
--      - agent_pat_tract_clinic_distances
--      - agent_pat_urgent_care_risk_analysis (LEFT JOINing disease_weekly so 0 usable weeks in Bronx still yields 1 county row)
--      - agent_scheduled_table (LEFT JOINing disease_weekly with 1.0 fallback multiplier)
--   2. Creates a unified 31-column `tract_transit` VIEW in both datasets over
--      `bronx_tract_transit` and `fulton_tract_transit`.
--
-- Safe to re-run (idempotent CREATE OR REPLACE).
-- Run from repo root:
--   bq --project_id=YOUR_PROJECT_ID --location=US query --use_legacy_sql=false < scripts/align_bronx_fulton_bq.sql

-- 1. agent_loc_worst_risk_areas (Bronx)
CREATE OR REPLACE TABLE `a4i_health_bronx.agent_loc_worst_risk_areas` AS
WITH
  hpsa_dedup AS (
    SELECT
      GEO_ID AS geo_id,
      MAX(HPSA_SCORE) AS HPSA_SCORE
    FROM `a4i_health_bronx.shortage_areas`
    WHERE HPSA_STATUS_DESC = 'Designated'
      AND LENGTH(GEO_ID) = 11
    GROUP BY GEO_ID
  ),
  combined_metrics AS (
    SELECT
      t.geo_id,
      e.mean_pm,
      s.HPSA_SCORE,
      t.km_to_safety_net,
      t.pct_uninsured,
      RANK() OVER (ORDER BY e.mean_pm DESC) AS pollution_rank,
      RANK() OVER (ORDER BY s.HPSA_SCORE DESC) AS shortage_rank,
      RANK() OVER (ORDER BY t.km_to_safety_net DESC) AS access_rank
    FROM `a4i_health_bronx.tract_access` AS t
    LEFT JOIN `a4i_health_bronx.exposure_tracts` AS e
      ON t.geo_id = e.geo_id
    LEFT JOIN hpsa_dedup AS s
      ON t.geo_id = s.geo_id
  )
SELECT
  geo_id,
  mean_pm,
  HPSA_SCORE,
  km_to_safety_net,
  pollution_rank,
  shortage_rank,
  access_rank,
  (pollution_rank + shortage_rank + access_rank) / 3 AS composite_bad_score
FROM combined_metrics
ORDER BY composite_bad_score ASC
LIMIT 10;

-- 2. agent_pat_tract_clinic_distances (Bronx)
CREATE OR REPLACE TABLE `a4i_health_bronx.agent_pat_tract_clinic_distances` AS
WITH
  tract_points AS (
    SELECT geo_id, ST_GEOGPOINT(longitude, latitude) AS tract_geom
    FROM `a4i_health_bronx.burden_tracts`
  ),
  site_points AS (
    SELECT ST_GEOGPOINT(longitude, latitude) AS site_geom
    FROM `a4i_health_bronx.care_sites`
  ),
  distances AS (
    SELECT t.geo_id, ST_DISTANCE(t.tract_geom, s.site_geom) AS distance_meters
    FROM tract_points AS t
    CROSS JOIN site_points AS s
  )
SELECT geo_id, MIN(distance_meters) AS min_distance_meters
FROM distances
GROUP BY geo_id;

-- 3. agent_pat_urgent_care_risk_analysis (Bronx, county-level)
CREATE OR REPLACE TABLE `a4i_health_bronx.agent_pat_urgent_care_risk_analysis` AS
WITH
  county_chronic_avg AS (
    SELECT
      SUBSTR(geo_id, 1, 5) AS fips,
      AVG(pct_asthma) AS avg_pct_asthma,
      AVG(pct_copd) AS avg_pct_copd,
      AVG(pct_diabetes) AS avg_pct_diabetes,
      AVG(pct_high_bp) AS avg_pct_high_bp
    FROM `a4i_health_bronx.burden_tracts`
    GROUP BY 1
  ),
  latest_usable_weekly AS (
    SELECT fips, week_end, percent_visits_combined, county
    FROM `a4i_health_bronx.disease_weekly`
    WHERE percent_visits_combined IS NOT NULL
    ORDER BY week_end DESC
    LIMIT 1
  ),
  latest_any_weekly AS (
    SELECT fips, week_end, county
    FROM `a4i_health_bronx.disease_weekly`
    ORDER BY week_end DESC
    LIMIT 1
  )
SELECT
  COALESCE(u.county, a.county, 'Bronx') AS county,
  c.fips,
  COALESCE(u.week_end, a.week_end) AS week_end,
  CAST(u.percent_visits_combined AS FLOAT64) AS recent_weekly_visit_pct,
  c.avg_pct_asthma,
  c.avg_pct_copd,
  c.avg_pct_diabetes,
  c.avg_pct_high_bp,
  (
    COALESCE(u.percent_visits_combined, 0.0)
    + c.avg_pct_asthma
    + c.avg_pct_copd
    + c.avg_pct_diabetes
    + c.avg_pct_high_bp
  ) AS urgent_care_risk_score
FROM county_chronic_avg AS c
LEFT JOIN latest_usable_weekly AS u
  ON c.fips = u.fips
LEFT JOIN latest_any_weekly AS a
  ON c.fips = a.fips
ORDER BY urgent_care_risk_score DESC;

-- 4. agent_scheduled_table (Bronx, top 8 ranked tracts)
CREATE OR REPLACE TABLE `a4i_health_bronx.agent_scheduled_table` AS
WITH
  latest_disease AS (
    SELECT
      week_end,
      percent_visits_combined,
      percent_visits_covid,
      percent_visits_influenza,
      percent_visits_rsv,
      ed_trends_covid,
      ed_trends_influenza,
      ed_trends_rsv,
      (1.0 + (COALESCE(percent_visits_combined, 0) / 10.0))
        * (
          CASE
            WHEN 'Increasing' IN (ed_trends_covid, ed_trends_influenza, ed_trends_rsv) THEN 1.25
            WHEN 'Decreasing' IN (ed_trends_covid, ed_trends_influenza, ed_trends_rsv) THEN 0.95
            ELSE 1.0
          END) AS disease_multiplier
    FROM `a4i_health_bronx.disease_weekly`
    WHERE percent_visits_combined IS NOT NULL
    ORDER BY week_end DESC
    LIMIT 1
  ),
  scored_tracts AS (
    SELECT
      b.geo_id,
      b.total_pop,
      b.latitude,
      b.longitude,
      b.pct_asthma,
      b.pct_copd,
      b.pct_diabetes,
      b.pct_high_bp,
      b.pct_uninsured,
      b.pct_no_vehicle,
      a.km_to_safety_net,
      a.extra_km_if_uninsured,
      e.mean_pm,
      d.week_end AS surveillance_week,
      d.percent_visits_combined AS disease_weekly_rate,
      COALESCE(d.disease_multiplier, 1.0) AS disease_multiplier,
      ROUND(
        (
          (
            COALESCE(b.pct_asthma, 0) * 1.5
            + COALESCE(b.pct_copd, 0) * 1.5
            + COALESCE(b.pct_diabetes, 0) * 0.5)
            * 0.35
          + (
            COALESCE(b.pct_uninsured, 0) * 0.5
            + COALESCE(b.pct_no_vehicle, 0) * 0.5)
            * 0.30
          + (
            LEAST(
              COALESCE(a.extra_km_if_uninsured, a.km_to_safety_net, 0) * 2.0,
              100))
            * 0.20
          + (COALESCE(e.mean_pm, 9.0) * 3.0) * 0.15)
          * COALESCE(d.disease_multiplier, 1.0),
        2) AS priority_score
    FROM `a4i_health_bronx.burden_tracts` AS b
    INNER JOIN `a4i_health_bronx.tract_access` AS a
      ON b.geo_id = a.geo_id
    LEFT JOIN `a4i_health_bronx.exposure_tracts` AS e
      ON b.geo_id = e.geo_id
    LEFT JOIN latest_disease AS d
      ON TRUE
    WHERE b.total_pop > 100
  ),
  ranked_tracts AS (
    SELECT *, ROW_NUMBER() OVER (ORDER BY priority_score DESC) AS schedule_rank
    FROM scored_tracts
  )
SELECT
  geo_id,
  total_pop,
  latitude,
  longitude,
  pct_asthma,
  pct_uninsured,
  pct_no_vehicle,
  km_to_safety_net,
  extra_km_if_uninsured,
  priority_score,
  schedule_rank,
  CONCAT('Week ', CAST(schedule_rank AS STRING), ' (Saturday)') AS scheduled_week,
  DATE_ADD(
    DATE_ADD(
      CURRENT_DATE(),
      INTERVAL (7 - EXTRACT(DAYOFWEEK FROM CURRENT_DATE())) DAY),
    INTERVAL (schedule_rank - 1) * 7 DAY) AS target_saturday_date,
  CONCAT(
    'Prioritized for Saturday mobile deployment due to elevated asthma burden (',
    CAST(pct_asthma AS STRING),
    '%), ',
    CAST(pct_no_vehicle AS STRING),
    '% vehicle-less households, and ',
    CAST(ROUND(km_to_safety_net, 1) AS STRING),
    ' km straight-line distance to the nearest safety-net clinic.') AS resident_explanation
FROM ranked_tracts
ORDER BY schedule_rank ASC
LIMIT 8;

-- 5. Unified tract_transit views in both datasets
CREATE OR REPLACE VIEW `a4i_health_bronx.tract_transit` AS
SELECT
  geo_id,
  nearest_nta_name,
  meters_to_nearest_transit_stop,
  meters_to_nearest_bus_stop,
  transit_stops_400m,
  bus_stops_400m,
  meters_to_nearest_bus_shelter,
  bus_shelters_400m,
  meters_to_nearest_subway,
  nearest_subway_name,
  nearest_subway_routes,
  nearest_subway_structure,
  nearest_subway_ada,
  meters_to_nearest_ada_subway,
  nearest_ada_subway_name,
  nearest_ada_subway_routes,
  ada_subway_gap_m,
  subway_stations_800m,
  ada_subway_stations_800m,
  workers_total,
  pct_commute_public_transit,
  pct_commute_bus,
  pct_commute_subway,
  pct_commute_drove_alone,
  pct_commute_walked,
  pct_commute_45_plus_min,
  pct_commute_60_plus_min,
  occupied_households,
  hh_no_vehicle_total,
  pct_hh_no_vehicle_acs2024,
  resolution_note
FROM `a4i_health_bronx.bronx_tract_transit`;

CREATE OR REPLACE VIEW `a4i_health_fulton.tract_transit` AS
SELECT
  geo_id,
  nearest_nta_name,
  meters_to_nearest_transit_stop,
  meters_to_nearest_bus_stop,
  transit_stops_400m,
  bus_stops_400m,
  meters_to_nearest_bus_shelter,
  bus_shelters_400m,
  meters_to_nearest_subway,
  nearest_subway_name,
  nearest_subway_routes,
  nearest_subway_structure,
  nearest_subway_ada,
  meters_to_nearest_ada_subway,
  nearest_ada_subway_name,
  nearest_ada_subway_routes,
  ada_subway_gap_m,
  subway_stations_800m,
  ada_subway_stations_800m,
  workers_total,
  pct_commute_public_transit,
  pct_commute_bus,
  pct_commute_subway,
  pct_commute_drove_alone,
  pct_commute_walked,
  pct_commute_45_plus_min,
  pct_commute_60_plus_min,
  occupied_households,
  hh_no_vehicle_total,
  pct_hh_no_vehicle_acs2024,
  resolution_note
FROM `a4i_health_fulton.fulton_tract_transit`;

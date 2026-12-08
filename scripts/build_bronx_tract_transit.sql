-- Step 1: Tag in_bronx_county on bronx_transit_stops using official Census county boundary
CREATE OR REPLACE TABLE `{{PROJECT}}.{{DATASET}}.bronx_transit_stops` AS
WITH bronx_poly AS (
  SELECT county_geom
  FROM `bigquery-public-data.geo_us_boundaries.counties`
  WHERE geo_id = '36005'
)
SELECT
  s.*,
  ST_CONTAINS(p.county_geom, ST_GEOGPOINT(s.stop_lon, s.stop_lat)) AS in_bronx_county
FROM `{{PROJECT}}.{{DATASET}}.bronx_transit_stops` AS s
CROSS JOIN bronx_poly AS p;

-- Step 2: Build 1-row-per-tract summary table (LEFT JOIN from burden_tracts -> all 347 Bronx tracts)
CREATE OR REPLACE TABLE `{{PROJECT}}.{{DATASET}}.bronx_tract_transit` AS
WITH tracts AS (
  SELECT
    geo_id,
    ST_GEOGPOINT(longitude, latitude) AS centroid
  FROM `{{PROJECT}}.{{DATASET}}.burden_tracts`
),
bts_agg AS (
  SELECT
    t.geo_id,
    ROUND(MIN(ST_DISTANCE(t.centroid, ST_GEOGPOINT(s.stop_lon, s.stop_lat))), 1) AS meters_to_nearest_transit_stop,
    ROUND(MIN(IF(s.stop_type_text = 'Bus', ST_DISTANCE(t.centroid, ST_GEOGPOINT(s.stop_lon, s.stop_lat)), NULL)), 1) AS meters_to_nearest_bus_stop,
    COUNTIF(ST_DISTANCE(t.centroid, ST_GEOGPOINT(s.stop_lon, s.stop_lat)) <= 400) AS transit_stops_400m,
    COUNTIF(s.stop_type_text = 'Bus' AND ST_DISTANCE(t.centroid, ST_GEOGPOINT(s.stop_lon, s.stop_lat)) <= 400) AS bus_stops_400m
  FROM tracts AS t
  CROSS JOIN `{{PROJECT}}.{{DATASET}}.bronx_transit_stops` AS s
  WHERE s.in_bronx_county = TRUE
  GROUP BY t.geo_id
),
subway_dist AS (
  SELECT
    t.geo_id,
    m.stop_name,
    m.daytime_routes,
    m.structure,
    m.ada,
    ST_DISTANCE(t.centroid, ST_GEOGPOINT(m.longitude, m.latitude)) AS dist_m
  FROM tracts AS t
  CROSS JOIN `{{PROJECT}}.{{DATASET}}.bronx_subway_stations` AS m
),
nearest_any_subway AS (
  SELECT
    geo_id,
    ROUND(dist_m, 1) AS meters_to_nearest_subway,
    stop_name AS nearest_subway_name,
    daytime_routes AS nearest_subway_routes,
    structure AS nearest_subway_structure,
    ada AS nearest_subway_ada
  FROM subway_dist
  QUALIFY ROW_NUMBER() OVER (PARTITION BY geo_id ORDER BY dist_m ASC) = 1
),
nearest_ada_subway AS (
  SELECT
    geo_id,
    ROUND(dist_m, 1) AS meters_to_nearest_ada_subway,
    stop_name AS nearest_ada_subway_name,
    daytime_routes AS nearest_ada_subway_routes
  FROM subway_dist
  WHERE ada = 1
  QUALIFY ROW_NUMBER() OVER (PARTITION BY geo_id ORDER BY dist_m ASC) = 1
),
subway_counts AS (
  SELECT
    geo_id,
    COUNTIF(dist_m <= 800) AS subway_stations_800m,
    COUNTIF(ada = 1 AND dist_m <= 800) AS ada_subway_stations_800m
  FROM subway_dist
  GROUP BY geo_id
),
shelter_dist AS (
  SELECT
    t.geo_id,
    sh.nta_name,
    ST_DISTANCE(t.centroid, ST_GEOGPOINT(sh.longitude, sh.latitude)) AS dist_m
  FROM tracts AS t
  CROSS JOIN `{{PROJECT}}.{{DATASET}}.bronx_bus_shelters` AS sh
),
shelter_agg AS (
  SELECT
    geo_id,
    ROUND(MIN(dist_m), 1) AS meters_to_nearest_bus_shelter,
    COUNTIF(dist_m <= 400) AS bus_shelters_400m
  FROM shelter_dist
  GROUP BY geo_id
),
nearest_nta AS (
  SELECT
    geo_id,
    nta_name AS nearest_nta_name
  FROM shelter_dist
  WHERE nta_name IS NOT NULL AND nta_name != ''
  QUALIFY ROW_NUMBER() OVER (PARTITION BY geo_id ORDER BY dist_m ASC) = 1
)
SELECT
  t.geo_id,
  n.nearest_nta_name,
  b.meters_to_nearest_transit_stop,
  b.meters_to_nearest_bus_stop,
  b.transit_stops_400m,
  b.bus_stops_400m,
  sh.meters_to_nearest_bus_shelter,
  sh.bus_shelters_400m,
  sa.meters_to_nearest_subway,
  sa.nearest_subway_name,
  sa.nearest_subway_routes,
  sa.nearest_subway_structure,
  sa.nearest_subway_ada,
  sada.meters_to_nearest_ada_subway,
  sada.nearest_ada_subway_name,
  sada.nearest_ada_subway_routes,
  ROUND(sada.meters_to_nearest_ada_subway - sa.meters_to_nearest_subway, 1) AS ada_subway_gap_m,
  sc.subway_stations_800m,
  sc.ada_subway_stations_800m,
  acs.workers_total,
  acs.pct_commute_public_transit,
  acs.pct_commute_bus,
  acs.pct_commute_subway,
  acs.pct_commute_drove_alone,
  acs.pct_commute_walked,
  acs.pct_commute_45_plus_min,
  acs.pct_commute_60_plus_min,
  acs.occupied_households,
  acs.hh_no_vehicle_total,
  acs.pct_hh_no_vehicle_acs2024,
  'Tract-level ACS 2020-2024 + straight-line distances from tract centroid to transit stops/stations (not street-network travel time)' AS resolution_note
FROM tracts AS t
LEFT JOIN nearest_nta AS n USING (geo_id)
LEFT JOIN bts_agg AS b USING (geo_id)
LEFT JOIN shelter_agg AS sh USING (geo_id)
LEFT JOIN nearest_any_subway AS sa USING (geo_id)
LEFT JOIN nearest_ada_subway AS sada USING (geo_id)
LEFT JOIN subway_counts AS sc USING (geo_id)
LEFT JOIN `{{PROJECT}}.{{DATASET}}.bronx_acs_transit` AS acs USING (geo_id);

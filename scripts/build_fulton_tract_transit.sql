-- Fulton County's counterpart to bronx_tract_transit: one row per census tract, same columns.
--
-- What it has: a name a person would recognise for each tract.
-- What it does not have: transit figures. Nobody has loaded MARTA stops or ACS commute
-- tables for Fulton, so every transit column is NULL, and resolution_note says so. The
-- table exists so the tools that join the transit table work for both counties, and so a
-- Fulton plan names places and not eleven-digit tract ids.
--
-- The name is NOT a neighborhood. It is the Census place (city) that contains the tract's
-- center. Atlanta alone holds 159 of Fulton's 326 tracts, so for a city with 20 or more
-- tracts the name adds a compass direction from the city's center: "Atlanta (southwest)".
-- A tract whose center is within 30% of the city's radius of that center is "central".
--
-- Source: US Census Bureau TIGER/Line place boundaries, as published in
-- bigquery-public-data.geo_us_census_places (public domain, 17 U.S.C. 105).
--
-- Run from the repo root, with the lab project as the default:
--   bq --project_id=YOUR_PROJECT_ID query --use_legacy_sql=false < scripts/build_fulton_tract_transit.sql

CREATE OR REPLACE TABLE `a4i_health_fulton.fulton_tract_transit` AS
WITH tracts AS (
  SELECT geo_id, ST_GEOGPOINT(longitude, latitude) AS pt
  FROM `a4i_health_fulton.burden_tracts`
  WHERE longitude IS NOT NULL AND latitude IS NOT NULL
),
placed AS (
  SELECT t.geo_id, t.pt, p.place_name,
         ST_CENTROID(p.place_geom) AS center,
         SQRT(ST_AREA(p.place_geom) / ACOS(-1)) AS radius_m
  FROM tracts AS t
  LEFT JOIN `bigquery-public-data.geo_us_census_places.places_georgia` AS p
    ON ST_CONTAINS(p.place_geom, t.pt)
  -- A point on a shared boundary can match two places. Keep one, deterministically.
  QUALIFY ROW_NUMBER() OVER (PARTITION BY t.geo_id ORDER BY p.place_name) = 1
),
sized AS (
  SELECT *, COUNT(*) OVER (PARTITION BY place_name) AS tracts_in_place,
         ST_DISTANCE(pt, center) AS meters_from_center,
         -- Degrees clockwise from north, from the city's center to the tract's center.
         MOD(CAST(ROUND(ST_AZIMUTH(center, pt) * 180 / ACOS(-1)) AS INT64) + 360, 360) AS bearing
  FROM placed
),
named AS (
  SELECT geo_id,
    CASE
      WHEN place_name IS NULL THEN 'Unincorporated Fulton County'
      WHEN tracts_in_place < 20 THEN place_name
      WHEN meters_from_center < 0.3 * radius_m THEN CONCAT(place_name, ' (central)')
      ELSE CONCAT(place_name, ' (',
        ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']
          [OFFSET(MOD(DIV(bearing + 22, 45), 8))], ')')
    END AS nearest_nta_name
  FROM sized
)
SELECT
  b.geo_id,
  n.nearest_nta_name,
  -- Every transit column, typed as in the Bronx table and empty here.
  t.* EXCEPT (geo_id, nearest_nta_name, resolution_note),
  'Name is the Census place (city) containing the tract center, with a compass direction '
    || 'from the city center for cities of 20 or more tracts. It is not a neighborhood name. '
    || 'No transit figures are loaded for Fulton County: every transit column is NULL.'
    AS resolution_note
FROM `a4i_health_fulton.burden_tracts` AS b
LEFT JOIN named AS n USING (geo_id)
LEFT JOIN (SELECT * FROM `a4i_health_bronx.bronx_tract_transit` WHERE FALSE) AS t USING (geo_id);

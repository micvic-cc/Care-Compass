#!/usr/bin/env bash
#
# Bring the Fulton dataset up to the shape of the Bronx one, so the same tools and the
# same SQL work for both counties. Safe to run again.
#
#     bash scripts/load_fulton_extras.sh YOUR_PROJECT_ID
#
# Three things, each fixing a way the Fulton snapshot differs from the Bronx tables:
#
# 1. burden_tracts gets pct_lack_transport. CDC PLACES publishes it for Georgia, but the
#    Fulton snapshot was built without the column. Pulled live from PLACES (public domain),
#    the same source and release as the rest of burden_tracts.
# 2. shortage_areas gets its full set of columns. Fulton has no live shortage areas, so the
#    table is empty either way; the snapshot shipped it with two columns, and queries that
#    name the others failed on it.
# 3. fulton_tract_transit is built: a place name for each tract, and the transit columns
#    of the Bronx table left empty. See scripts/build_fulton_tract_transit.sql.

set -euo pipefail

PROJECT="${1:?Usage: bash scripts/load_fulton_extras.sh YOUR_PROJECT_ID}"
DS="a4i_health_fulton"
COUNTY="13121"
PLACES="https://data.cdc.gov/resource/yjkw-uj5s.json"   # PLACES census tract data, 2025 release
PY="$(command -v python3 || command -v python)"
TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT
query() { bq --project_id="${PROJECT}" query --use_legacy_sql=false --format=none "$@"; }

echo "1/3  lack of reliable transportation, from CDC PLACES"
curl -fsS --max-time 120 -G "${PLACES}" \
  --data-urlencode "countyfips=${COUNTY}" \
  --data-urlencode "\$select=tractfips,lacktrpt_crudeprev" \
  --data-urlencode "\$limit=5000" -o "${TMP}/places.json"
"${PY}" - "${TMP}/places.json" "${TMP}/places.ndjson" <<'EOF'
import json, sys
rows = json.load(open(sys.argv[1], encoding="utf-8"))
keep = [r for r in rows if r.get("tractfips") and r.get("lacktrpt_crudeprev") not in (None, "")]
with open(sys.argv[2], "w", encoding="utf-8", newline="\n") as f:
    for r in keep:
        f.write(json.dumps({"geo_id": str(r["tractfips"]).zfill(11),
                            "pct_lack_transport": float(r["lacktrpt_crudeprev"])}) + "\n")
print(f"     {len(keep)} of {len(rows)} tracts carry a value")
EOF
bq --project_id="${PROJECT}" --location=US load --replace --source_format=NEWLINE_DELIMITED_JSON \
  "${DS}.places_lack_transport_staging" "${TMP}/places.ndjson" \
  "geo_id:STRING,pct_lack_transport:FLOAT" >/dev/null
query "ALTER TABLE \`${DS}.burden_tracts\` ADD COLUMN IF NOT EXISTS pct_lack_transport FLOAT64"
query "UPDATE \`${DS}.burden_tracts\` AS b
       SET pct_lack_transport = p.pct_lack_transport
       FROM \`${DS}.places_lack_transport_staging\` AS p
       WHERE b.geo_id = p.geo_id"
bq --project_id="${PROJECT}" rm -f -t "${DS}.places_lack_transport_staging" >/dev/null

echo "2/3  shortage_areas columns"
query "CREATE OR REPLACE TABLE \`${DS}.shortage_areas\` AS
       SELECT * FROM \`a4i_health_bronx.shortage_areas\` WHERE FALSE"

echo "3/3  fulton_tract_transit"
query < scripts/build_fulton_tract_transit.sql

bq --project_id="${PROJECT}" query --use_legacy_sql=false --format=csv "
  SELECT (SELECT COUNTIF(pct_lack_transport IS NOT NULL) FROM \`${DS}.burden_tracts\`) AS tracts_with_transport,
         (SELECT COUNT(*) FROM \`${DS}.burden_tracts\`) AS tracts,
         (SELECT COUNT(*) FROM \`${DS}.shortage_areas\`) AS live_shortage_areas,
         (SELECT COUNT(DISTINCT nearest_nta_name) FROM \`${DS}.fulton_tract_transit\`) AS place_names"
echo "Done."

#!/usr/bin/env bash

set -euo pipefail

PROJECT="${1:?usage: deploy_toolbox.sh PROJECT_ID [REGION]}"
REGION="${2:-us-east1}"
IMAGE="us-central1-docker.pkg.dev/database-toolbox/toolbox/toolbox:1.19.0"
SA_NAME="toolbox-identity"
SA="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"
SECRET="toolbox-tools"
TOOLS_FILE="$(cd "$(dirname "$0")/.." && pwd)/backend/agents/toolbox/tools.yaml"

SERVICE_FIPS_DATASET_TRANSIT_TABLE=(
  "toolbox-fulton 13121 a4i_health_fulton fulton_tract_transit"
  "toolbox-bronx 36005 a4i_health_bronx bronx_tract_transit"
)
READ_DATASETS=(a4i_health_fulton a4i_health_bronx a4i_audit)

if ! gcloud iam service-accounts describe "$SA" --project "$PROJECT" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SA_NAME" --project "$PROJECT" \
    --display-name "MCP Toolbox query catalog"
fi

IAM_PROPAGATION_ATTEMPTS=5
for attempt in $(seq 1 "$IAM_PROPAGATION_ATTEMPTS"); do
  if gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:$SA" \
    --role roles/bigquery.jobUser --condition None --quiet >/dev/null 2>&1; then
    break
  fi
  [ "$attempt" = "$IAM_PROPAGATION_ATTEMPTS" ] && { echo "IAM grant for $SA failed" >&2; exit 1; }
  sleep 15
done

workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT

for dataset in "${READ_DATASETS[@]}"; do
  access="$workdir/$dataset.json"
  bq show --format=prettyjson "$PROJECT:$dataset" | python3 -c '
import json, sys
dataset, sa = json.load(sys.stdin), sys.argv[1]
entries = dataset.get("access", [])
if not any(e.get("userByEmail") == sa for e in entries):
    entries.append({"role": "READER", "userByEmail": sa})
print(json.dumps({"access": entries}))
' "$SA" > "$access"
  bq update --source "$access" "$PROJECT:$dataset" >/dev/null
done

if ! gcloud secrets describe "$SECRET" --project "$PROJECT" >/dev/null 2>&1; then
  gcloud secrets create "$SECRET" --project "$PROJECT" --replication-policy automatic
fi
published="$workdir/published-tools.yaml"
if ! gcloud secrets versions access latest --secret "$SECRET" --project "$PROJECT" \
    > "$published" 2>/dev/null || ! cmp -s "$published" "$TOOLS_FILE"; then
  gcloud secrets versions add "$SECRET" --project "$PROJECT" --data-file "$TOOLS_FILE" >/dev/null
fi
gcloud secrets add-iam-policy-binding "$SECRET" --project "$PROJECT" \
  --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null

for row in "${SERVICE_FIPS_DATASET_TRANSIT_TABLE[@]}"; do
  read -r service fips dataset transit <<<"$row"
  gcloud run deploy "$service" --project "$PROJECT" --region "$REGION" \
    --image "$IMAGE" --service-account "$SA" --no-allow-unauthenticated \
    --set-secrets "/app/tools.yaml=${SECRET}:latest" \
    --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT},A4I_HEALTH_DATASET=${dataset},A4I_COUNTY_FIPS=${fips},A4I_TRANSIT_TABLE=${transit}" \
    --args="--config=/app/tools.yaml","--address=0.0.0.0","--port=8080" \
    --quiet
done

for row in "${SERVICE_FIPS_DATASET_TRANSIT_TABLE[@]}"; do
  read -r service _ _ _ <<<"$row"
  echo "$service $(gcloud run services describe "$service" --project "$PROJECT" --region "$REGION" --format 'value(status.url)')"
done

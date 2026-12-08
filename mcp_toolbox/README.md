# Bronx Transit Data & Extended MCP Toolbox Queries

Reproducible data pipeline for `bronx_tract_transit` plus extended parameterized BigQuery SQL tools formatted to match `backend/agents/toolbox/tools.yaml` (multi-document `kind: source / tool / toolset` with `${GOOGLE_CLOUD_PROJECT}`, `${A4I_HEALTH_DATASET}`, `${A4I_TRANSIT_TABLE}`, and `${A4I_COUNTY_FIPS}`).

## Extended Toolsets (`mcp_toolbox/bronx_extended_tools.yaml`)

| Toolset | Target Agent | Tools |
|---|---|---|
| `planner_extended` | Agent 1 — Siting Planner (**zero** `a4i_audit` access) | `get_tract_burden_and_transit`, `get_county_care_access`, `get_nearby_clinics_for_tract`, `get_regional_context_and_caveats`, `get_tracts_by_ids` |
| `audit_extended` | Agent 2 — Equity Auditor (**only** toolset touching `a4i_audit`) | `audit_plan_demographics`, `audit_unselected_high_need_tracts` |
| `outreach_extended` | Agent 3 — Outreach Writer | `get_outreach_tract_brief` |

## Rebuilding `bronx_tract_transit`

```bash
python scripts/load_bronx_transit.py \
  --project qwiklabs-gcp-00-dc5cd3908e91 \
  --dataset a4i_health_bronx
```

## Verified Sources & Licenses

| Source | License | Notes & Defects Handled |
|---|---|---|
| US Census Bureau ACS 2020–2024 5-Year (`B08301`, `B08303`, `B25044` via `www2.census.gov`) | Public Domain (17 U.S.C. § 105) | 2020 census tract vintage matching `burden_tracts` (avoids 2010-tract mismatch in `bigquery-public-data.census_bureau_acs.censustract_2018_5yr`). |
| USDOT BTS National Transit Map Stops (NTAD) | CC BY 4.0 | Stripped literal quotes in `stop_type_text`; tagged `in_bronx_county` via `geo_us_boundaries.counties` (`geo_id = '36005'`). BTS `wheelchair_boarding` is >99% unpopulated in Bronx rows. |
| NY Open Data MTA Subway Stations (`39hk-dx4f`) | OPEN-NY Terms of Use | Verified ADA elevator status for all 70 Bronx stations (23 ADA vs. 47 non-ADA; 248/347 tracts have a positive ADA subway gap). |
| NYC Open Data Bus Stop Shelters (`t4f2-8md7`) | NYC Open Data (Local Law 11) | 595 sheltered Bronx bus stops + `nta_name` neighborhood labels. |

*Explicitly excluded:* FHWA *Access Across America: Transit 2024* (CC BY-NC 4.0) and Esri Living Atlas derived views (Esri Master License Agreement).

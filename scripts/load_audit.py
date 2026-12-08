#!/usr/bin/env python3
"""Load the equity-audit table: tract-level race and ethnicity counts for one county.

WHY THIS IS A SEPARATE SCRIPT AND A SEPARATE DATASET
The challenge forbids race and ethnicity as a ranking input and requires them as an audit
of the output. The notebook therefore never requests these columns, and `a4i_health` has
none of them. This script puts them in their own dataset, `a4i_audit`, so that "the planner
cannot see race" is a property of where the data lives, not of a prompt. Nothing on the
planning side of the agent is allowed to name this dataset.

Source: CDC/ATSDR Social Vulnerability Index 2022, the same service the notebook uses for
`burden_tracts` (2018-2022 ACS, 2020 tract boundaries, so the tract ids line up).
Aggregate counts per census tract only. No individual-level data.

Usage, from the repo root:
    python scripts/load_audit.py --project YOUR_PROJECT_ID            # Fulton, the default
    python scripts/load_audit.py --project YOUR_PROJECT_ID --county 17031

Needs Python 3.9+, and `bq` on PATH signed in to the project. Safe to run again: the rows
for that county are replaced. Other counties already in the table are kept, so one table
can serve an audit of the Bronx and of Fulton.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request

SVI = ("https://onemap.cdc.gov/onemapservices/rest/services/SVI/"
       "CDC_ATSDR_Social_Vulnerability_Index_2022_USA/MapServer/2")
DATASET = "a4i_audit"
TABLE = "tract_demographics"
LOCATION = "US"

# Source field -> column name. Every group except Hispanic or Latino is "not Hispanic or
# Latino", so the groups do not overlap and, with white, add up to the tract population.
FIELDS = {
    "FIPS": "geo_id",
    "E_TOTPOP": "total_pop",            "M_TOTPOP": "total_pop_moe",
    "E_MINRTY": "minority_pop",         "M_MINRTY": "minority_pop_moe",
    "E_AFAM": "black_pop",              "M_AFAM": "black_pop_moe",
    "E_HISP": "hispanic_pop",           "M_HISP": "hispanic_pop_moe",
    "E_ASIAN": "asian_pop",             "M_ASIAN": "asian_pop_moe",
    "E_AIAN": "aian_pop",               "M_AIAN": "aian_pop_moe",
    "E_NHPI": "nhpi_pop",               "M_NHPI": "nhpi_pop_moe",
    "E_TWOMORE": "two_or_more_pop",     "M_TWOMORE": "two_or_more_pop_moe",
    "E_OTHERRACE": "other_race_pop",    "M_OTHERRACE": "other_race_pop_moe",
}
SENTINEL = -999      # SVI's missing-data marker. Left in, it wrecks every total.
PAGE = 1000


def get_json(url, params):
    full = url + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(full, headers={"User-Agent": "a4i-audit-loader"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        body = json.load(resp)
    # ArcGIS answers a bad query with HTTP 200 and an error object in the body. Reading
    # `.get("features", [])` from that looks exactly like "no rows here".
    if isinstance(body, dict) and body.get("error"):
        raise RuntimeError(f"ArcGIS returned an error object: {body['error']}")
    return body


def fetch(county):
    meta = get_json(SVI, {"f": "json"})
    available = {f["name"] for f in meta.get("fields", [])}
    absent = [f for f in FIELDS if f not in available]
    if absent:
        raise RuntimeError(f"the SVI service no longer publishes: {absent}")

    rows, offset = [], 0
    while True:
        body = get_json(SVI + "/query", {
            "where": f"FIPS LIKE '{county}%'", "outFields": ",".join(FIELDS),
            "returnGeometry": "false", "orderByFields": "FIPS", "f": "json",
            "resultOffset": offset, "resultRecordCount": PAGE})
        feats = body.get("features", [])
        rows.extend(f["attributes"] for f in feats)
        if len(feats) < PAGE:
            return rows
        offset += PAGE


def shape(raw, county):
    out, sentinels = [], 0
    for r in raw:
        row = {}
        for src, dst in FIELDS.items():
            v = r.get(src)
            if src == "FIPS":
                row[dst] = str(v).strip().zfill(11)
                continue
            if v is None or v == SENTINEL:
                sentinels += v == SENTINEL
                row[dst] = None
            else:
                row[dst] = int(v)
        # White, not Hispanic or Latino, is the remainder: SVI defines "minority" as
        # everybody else. Derived here so the audit has every group as a count.
        if row["total_pop"] is not None and row["minority_pop"] is not None:
            row["white_pop"] = row["total_pop"] - row["minority_pop"]
        else:
            row["white_pop"] = None
        row["source"] = "CDC/ATSDR SVI 2022 (2018-2022 ACS)"
        out.append(row)

    ids = [r["geo_id"] for r in out]
    problems = []
    if not out:
        problems.append("no tracts returned")
    if any(len(i) != 11 or not i.startswith(county) for i in ids):
        problems.append("a tract id is not 11 characters in the chosen county")
    if len(set(ids)) != len(ids):
        problems.append("duplicate tract ids")
    if problems:
        raise RuntimeError("; ".join(problems))
    return out, sentinels


def run(cmd):
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"{' '.join(cmd[:4])} ... failed:\n{proc.stdout}\n{proc.stderr}")
    return proc.stdout


def load(rows, project):
    bq = shutil.which("bq")
    if not bq:
        raise RuntimeError("'bq' not found on PATH. Run this in Cloud Shell, or install the Cloud SDK.")

    shown = subprocess.run([bq, f"--project_id={project}", "show", "--dataset", "--format=none",
                            f"{project}:{DATASET}"], capture_output=True, text=True)
    if shown.returncode != 0:
        run([bq, f"--project_id={project}", f"--location={LOCATION}", "mk", "--dataset",
             "--description", "Equity audit only. Never a ranking input. Planner code may not read this.",
             f"{project}:{DATASET}"])
        print(f"  created dataset {DATASET}")

    schema = ",".join(
        f"{c}:STRING" if c in ("geo_id", "source") else f"{c}:INTEGER"
        for c in list(FIELDS.values()) + ["white_pop", "source"])

    fd, path = tempfile.mkstemp(suffix=".ndjson")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            for r in rows:
                f.write(json.dumps(r) + "\n")
        county = rows[0]["geo_id"][:5]
        exists = subprocess.run([bq, f"--project_id={project}", "show", "--format=none",
                                 f"{project}:{DATASET}.{TABLE}"], capture_output=True, text=True)
        if exists.returncode == 0:
            run([bq, f"--project_id={project}", f"--location={LOCATION}", "query",
                 "--use_legacy_sql=false", "--format=none",
                 f"DELETE FROM `{project}.{DATASET}.{TABLE}` WHERE STARTS_WITH(geo_id, '{county}')"])
        run([bq, f"--project_id={project}", f"--location={LOCATION}", "load",
             "--source_format=NEWLINE_DELIMITED_JSON", f"{DATASET}.{TABLE}", path, schema])
    finally:
        os.unlink(path)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--project", default=os.environ.get("GOOGLE_CLOUD_PROJECT"),
                    help="Google Cloud project id (default: $GOOGLE_CLOUD_PROJECT)")
    ap.add_argument("--county", default="13121", help="five-digit county FIPS, as text")
    args = ap.parse_args()

    if not args.project:
        sys.exit("No project. Pass --project YOUR_PROJECT_ID.")
    county = args.county.strip()
    if not (len(county) == 5 and county.isdigit()):
        sys.exit(f"'{county}' is not a five-digit county FIPS code (leading zero included).")

    print(f"Audit demographics for county {county} -> {args.project}.{DATASET}.{TABLE}")
    raw = fetch(county)
    rows, sentinels = shape(raw, county)
    total = sum(r["total_pop"] or 0 for r in rows)
    print(f"  tracts: {len(rows):,}   population: {total:,}   "
          f"values nulled for the {SENTINEL} sentinel: {sentinels}")
    load(rows, args.project)
    print(f"  loaded {len(rows):,} rows. This table is for the audit only.")


if __name__ == "__main__":
    main()

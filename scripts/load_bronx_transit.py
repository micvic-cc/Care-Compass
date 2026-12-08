#!/usr/bin/env python3
"""Fetch and load license-clean Bronx (36005) transportation datasets into BigQuery.

Sources & verified licenses:
  1. US Census Bureau ACS 2020-2024 5-Year (B08301, B08303, B25044) — Public Domain
  2. USDOT BTS National Transit Map Stops (NTAD) — CC BY 4.0
  3. NY Open Data MTA Subway Stations (39hk-dx4f) — OPEN-NY Terms of Use
  4. NYC Open Data Bus Stop Shelters (t4f2-8md7) — NYC Open Data (Local Law 11)

Usage:
  python scripts/load_bronx_transit.py --project <PROJECT_ID> --dataset a4i_health_bronx
"""

import argparse
import csv
import io
import os
import shutil
import subprocess
import tempfile
import requests

UA = {"User-Agent": "A4I2026-challenge5-bronx-loader"}


def stream_census_table(tbl_lower, cols):
    url = (
        "https://www2.census.gov/programs-surveys/acs/summary_file/2024/"
        f"table-based-SF/data/5YRData/acsdt5y2024-{tbl_lower}.dat"
    )
    print(f"Streaming {url} ...")
    out = {}
    with requests.get(url, headers=UA, stream=True, timeout=120) as r:
        r.raise_for_status()
        lines = r.iter_lines(chunk_size=1024 * 256)
        header = next(lines).decode("utf-8").split("|")
        idx = {c: header.index(c) for c in cols}
        prefix = b"1400000US36005"
        for raw in lines:
            if not raw.startswith(prefix):
                continue
            parts = raw.decode("utf-8").split("|")
            geo_id = parts[0].split("US")[1]
            row = {}
            for c in cols:
                v = parts[idx[c]].strip()
                if v in ("", ".", "-", "null", "None"):
                    row[c] = None
                else:
                    try:
                        val = int(v)
                        row[c] = None if val < 0 else val
                    except ValueError:
                        row[c] = None
            out[geo_id] = row
    print(f"  -> {tbl_lower}: {len(out)} Bronx tracts extracted")
    return out


def pct(num, den):
    if num is None or den is None or den <= 0:
        return ""
    return round(100.0 * num / den, 2)


def build_acs_csv(out_dir):
    t1 = stream_census_table("b08301", [
        "B08301_E001", "B08301_E003", "B08301_E010", "B08301_E011",
        "B08301_E012", "B08301_E019", "B08301_E021",
    ])
    t2 = stream_census_table("b08303", [
        "B08303_E001", "B08303_E011", "B08303_E012", "B08303_E013",
    ])
    t3 = stream_census_table("b25044", [
        "B25044_E001", "B25044_E003", "B25044_E010",
    ])

    all_geoids = sorted(set(t1) | set(t2) | set(t3))
    out_path = os.path.join(out_dir, "bronx_acs_transit.csv")
    fields = [
        "geo_id",
        "workers_total", "workers_drove_alone", "workers_public_transit",
        "workers_bus", "workers_subway", "workers_walked", "workers_wfh",
        "pct_commute_public_transit", "pct_commute_bus", "pct_commute_subway",
        "pct_commute_drove_alone", "pct_commute_walked",
        "commuters_total", "commuters_45_59_min", "commuters_60_89_min",
        "commuters_90_plus_min", "pct_commute_45_plus_min", "pct_commute_60_plus_min",
        "occupied_households", "hh_no_vehicle_owner", "hh_no_vehicle_renter",
        "hh_no_vehicle_total", "pct_hh_no_vehicle_acs2024",
        "source",
    ]
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for gid in all_geoids:
            r1 = t1.get(gid, {})
            r2 = t2.get(gid, {})
            r3 = t3.get(gid, {})
            wtot = r1.get("B08301_E001")
            ctot = r2.get("B08303_E001")
            c45 = r2.get("B08303_E011")
            c60 = r2.get("B08303_E012")
            c90 = r2.get("B08303_E013")
            c60p = (c60 + c90) if (c60 is not None and c90 is not None) else None
            c45p = (c45 + c60p) if (c45 is not None and c60p is not None) else None
            htot = r3.get("B25044_E001")
            hown = r3.get("B25044_E003")
            hren = r3.get("B25044_E010")
            hnoveh = (hown + hren) if (hown is not None and hren is not None) else None
            w.writerow({
                "geo_id": gid.zfill(11),
                "workers_total": "" if wtot is None else wtot,
                "workers_drove_alone": "" if r1.get("B08301_E003") is None else r1.get("B08301_E003"),
                "workers_public_transit": "" if r1.get("B08301_E010") is None else r1.get("B08301_E010"),
                "workers_bus": "" if r1.get("B08301_E011") is None else r1.get("B08301_E011"),
                "workers_subway": "" if r1.get("B08301_E012") is None else r1.get("B08301_E012"),
                "workers_walked": "" if r1.get("B08301_E019") is None else r1.get("B08301_E019"),
                "workers_wfh": "" if r1.get("B08301_E021") is None else r1.get("B08301_E021"),
                "pct_commute_public_transit": pct(r1.get("B08301_E010"), wtot),
                "pct_commute_bus": pct(r1.get("B08301_E011"), wtot),
                "pct_commute_subway": pct(r1.get("B08301_E012"), wtot),
                "pct_commute_drove_alone": pct(r1.get("B08301_E003"), wtot),
                "pct_commute_walked": pct(r1.get("B08301_E019"), wtot),
                "commuters_total": "" if ctot is None else ctot,
                "commuters_45_59_min": "" if c45 is None else c45,
                "commuters_60_89_min": "" if c60 is None else c60,
                "commuters_90_plus_min": "" if c90 is None else c90,
                "pct_commute_45_plus_min": pct(c45p, ctot),
                "pct_commute_60_plus_min": pct(c60p, ctot),
                "occupied_households": "" if htot is None else htot,
                "hh_no_vehicle_owner": "" if hown is None else hown,
                "hh_no_vehicle_renter": "" if hren is None else hren,
                "hh_no_vehicle_total": "" if hnoveh is None else hnoveh,
                "pct_hh_no_vehicle_acs2024": pct(hnoveh, htot),
                "source": "US Census Bureau ACS 2020-2024 5-Year (B08301, B08303, B25044) - Public Domain",
            })
    return out_path


def build_bts_stops_csv(out_dir):
    svc = (
        "https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/"
        "NTAD_National_Transit_Map_Stops/FeatureServer/0/query"
    )
    all_feats = []
    offset = 0
    while True:
        r = requests.get(
            svc,
            params={
                "where": "1=1",
                "geometry": "-73.94,40.78,-73.76,40.92",
                "geometryType": "esriGeometryEnvelope",
                "inSR": "4326",
                "spatialRel": "esriSpatialRelIntersects",
                "outFields": (
                    "ntd_id,feed_id,stop_id,stop_name,stop_lat,stop_lon,"
                    "location_type,parent_station,wheelchair_boarding,"
                    "stop_type,stop_type_text,download_date"
                ),
                "returnGeometry": "false",
                "resultOffset": offset,
                "resultRecordCount": 2000,
                "f": "json",
            },
            headers=UA,
            timeout=45,
        ).json()
        feats = [f["attributes"] for f in r.get("features", [])]
        all_feats.extend(feats)
        if not r.get("exceededTransferLimit") or not feats:
            break
        offset += len(feats)

    out_path = os.path.join(out_dir, "bronx_transit_stops.csv")
    fields = [
        "ntd_id", "feed_id", "stop_id", "stop_name", "stop_lat", "stop_lon",
        "location_type", "parent_station", "wheelchair_boarding",
        "stop_type", "stop_type_text", "download_date", "source",
    ]
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for a in all_feats:
            stxt = (a.get("stop_type_text") or "").strip().strip('"').strip()
            wb = str(a.get("wheelchair_boarding") or "").strip()
            if wb.lower() in ("null", "none", ""):
                wb = ""
            w.writerow({
                "ntd_id": str(a.get("ntd_id") or "").strip(),
                "feed_id": str(a.get("feed_id") or "").strip(),
                "stop_id": str(a.get("stop_id") or "").strip(),
                "stop_name": (a.get("stop_name") or "").strip(),
                "stop_lat": a.get("stop_lat"),
                "stop_lon": a.get("stop_lon"),
                "location_type": str(a.get("location_type") or "").strip(),
                "parent_station": str(a.get("parent_station") or "").strip(),
                "wheelchair_boarding": wb,
                "stop_type": str(a.get("stop_type") or "").strip(),
                "stop_type_text": stxt,
                "download_date": str(a.get("download_date") or "").strip(),
                "source": "USDOT BTS National Transit Map Stops (NTAD) - CC BY 4.0",
            })
    return out_path


def build_mta_subway_csv(out_dir):
    url = "https://data.ny.gov/api/views/39hk-dx4f/rows.csv?accessType=DOWNLOAD"
    r = requests.get(url, headers=UA, timeout=30)
    r.raise_for_status()
    rows = list(csv.DictReader(io.StringIO(r.text)))
    bx = [row for row in rows if (row.get("Borough") or "").strip() == "Bx"]

    out_path = os.path.join(out_dir, "bronx_subway_stations.csv")
    fields = [
        "gtfs_stop_id", "station_id", "complex_id", "division", "line",
        "stop_name", "borough", "daytime_routes", "structure",
        "latitude", "longitude", "ada", "ada_northbound", "ada_southbound",
        "ada_notes", "source",
    ]
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for row in bx:
            notes = (row.get("ADA Notes") or "").strip()
            if notes.lower() == "nan":
                notes = ""
            w.writerow({
                "gtfs_stop_id": (row.get("GTFS Stop ID") or "").strip(),
                "station_id": (row.get("Station ID") or "").strip(),
                "complex_id": (row.get("Complex ID") or "").strip(),
                "division": (row.get("Division") or "").strip(),
                "line": (row.get("Line") or "").strip(),
                "stop_name": (row.get("Stop Name") or "").strip(),
                "borough": "Bronx",
                "daytime_routes": (row.get("Daytime Routes") or "").strip(),
                "structure": (row.get("Structure") or "").strip(),
                "latitude": row.get("GTFS Latitude"),
                "longitude": row.get("GTFS Longitude"),
                "ada": row.get("ADA"),
                "ada_northbound": row.get("ADA Northbound"),
                "ada_southbound": row.get("ADA Southbound"),
                "ada_notes": notes,
                "source": "NY Open Data MTA Subway Stations (39hk-dx4f) - OPEN-NY Terms of Use",
            })
    return out_path


def build_bus_shelters_csv(out_dir):
    url = "https://data.cityofnewyork.us/api/views/t4f2-8md7/rows.csv?accessType=DOWNLOAD"
    r = requests.get(url, headers=UA, timeout=30)
    r.raise_for_status()
    rows = list(csv.DictReader(io.StringIO(r.text)))
    bx = [row for row in rows if (row.get("BoroName") or "").strip().upper() == "BRONX"]

    out_path = os.path.join(out_dir, "bronx_bus_shelters.csv")
    fields = [
        "shelter_id", "bus_stop_id", "borough", "nta_name",
        "on_street", "cross_street", "corner",
        "latitude", "longitude", "source",
    ]
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for row in bx:
            w.writerow({
                "shelter_id": (row.get("Shelter_ID") or "").strip(),
                "bus_stop_id": (row.get("BusStopID") or "").strip(),
                "borough": "Bronx",
                "nta_name": (row.get("NTAName") or "").strip(),
                "on_street": (row.get("On_Street") or "").strip(),
                "cross_street": (row.get("Cross_Stre") or "").strip(),
                "corner": (row.get("Corner") or "").strip(),
                "latitude": row.get("Latitude"),
                "longitude": row.get("Longitude"),
                "source": "NYC Open Data Bus Stop Shelters (t4f2-8md7) - NYC Open Data Local Law 11",
            })
    return out_path


SCHEMAS = {
    "bronx_acs_transit": (
        "geo_id:STRING,workers_total:INTEGER,workers_drove_alone:INTEGER,"
        "workers_public_transit:INTEGER,workers_bus:INTEGER,workers_subway:INTEGER,"
        "workers_walked:INTEGER,workers_wfh:INTEGER,pct_commute_public_transit:FLOAT,"
        "pct_commute_bus:FLOAT,pct_commute_subway:FLOAT,pct_commute_drove_alone:FLOAT,"
        "pct_commute_walked:FLOAT,commuters_total:INTEGER,commuters_45_59_min:INTEGER,"
        "commuters_60_89_min:INTEGER,commuters_90_plus_min:INTEGER,"
        "pct_commute_45_plus_min:FLOAT,pct_commute_60_plus_min:FLOAT,"
        "occupied_households:INTEGER,hh_no_vehicle_owner:INTEGER,"
        "hh_no_vehicle_renter:INTEGER,hh_no_vehicle_total:INTEGER,"
        "pct_hh_no_vehicle_acs2024:FLOAT,source:STRING"
    ),
    "bronx_transit_stops": (
        "ntd_id:STRING,feed_id:STRING,stop_id:STRING,stop_name:STRING,"
        "stop_lat:FLOAT,stop_lon:FLOAT,location_type:STRING,parent_station:STRING,"
        "wheelchair_boarding:STRING,stop_type:STRING,stop_type_text:STRING,"
        "download_date:STRING,source:STRING"
    ),
    "bronx_subway_stations": (
        "gtfs_stop_id:STRING,station_id:STRING,complex_id:STRING,division:STRING,"
        "line:STRING,stop_name:STRING,borough:STRING,daytime_routes:STRING,"
        "structure:STRING,latitude:FLOAT,longitude:FLOAT,ada:INTEGER,"
        "ada_northbound:INTEGER,ada_southbound:INTEGER,ada_notes:STRING,source:STRING"
    ),
    "bronx_bus_shelters": (
        "shelter_id:STRING,bus_stop_id:STRING,borough:STRING,nta_name:STRING,"
        "on_street:STRING,cross_street:STRING,corner:STRING,"
        "latitude:FLOAT,longitude:FLOAT,source:STRING"
    ),
}


def bq_load(bq_bin, project, dataset, table, csv_path, ca_file=None):
    cmd = [bq_bin]
    if ca_file:
        cmd.append(f"--ca_certificates_file={ca_file}")
    cmd.extend([
        "load", "--location=US", "--replace",
        "--skip_leading_rows=1", "--source_format=CSV",
        f"{project}:{dataset}.{table}", csv_path, SCHEMAS[table],
    ])
    print(f"Loading {project}:{dataset}.{table} ...")
    subprocess.run(cmd, check=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--project", required=True, help="GCP project ID")
    p.add_argument("--dataset", default="a4i_health_bronx", help="BigQuery dataset ID")
    p.add_argument("--skip-summary", action="store_true", help="Skip building bronx_tract_transit")
    args = p.parse_args()

    bq_bin = shutil.which("bq")
    if not bq_bin:
        raise RuntimeError("bq CLI not found on PATH")
    ca_file = os.environ.get("SSL_CERT_FILE")

    with tempfile.TemporaryDirectory(prefix="bronx_transit_") as tmp:
        files = {
            "bronx_acs_transit": build_acs_csv(tmp),
            "bronx_transit_stops": build_bts_stops_csv(tmp),
            "bronx_subway_stations": build_mta_subway_csv(tmp),
            "bronx_bus_shelters": build_bus_shelters_csv(tmp),
        }
        for table, path in files.items():
            bq_load(bq_bin, args.project, args.dataset, table, path, ca_file)

    if not args.skip_summary:
        sql_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_bronx_tract_transit.sql")
        with open(sql_path, encoding="utf-8") as f:
            sql = f.read().replace("{{PROJECT}}", args.project).replace("{{DATASET}}", args.dataset)
        cmd = [bq_bin]
        if ca_file:
            cmd.append(f"--ca_certificates_file={ca_file}")
        cmd.extend(["query", "--location=US", "--use_legacy_sql=false"])
        print(f"Building {args.project}.{args.dataset}.bronx_tract_transit ...")
        subprocess.run(cmd, input=sql, text=True, check=True)

    print("Done.")


if __name__ == "__main__":
    main()

"""Audit-side data access. THE ONLY MODULE ALLOWED TO READ RACE AND ETHNICITY.

The challenge forbids race and ethnicity as a ranking input and requires them as an audit
of the output. So this data lives in its own dataset, is read by this module alone, and is
only ever joined to a plan that already exists. scripts/load_audit.py builds the table.
tests/unit/test_siting.py fails if any other module names the dataset or its columns.

Tract-level counts only. No individual-level data.
"""

from google.cloud import bigquery

from . import params as config

AUDIT_DATASET = "a4i_audit"
AUDIT_TABLE = "tract_demographics"

# Group label -> (count column, margin-of-error column). Every group except Hispanic or
# Latino is "not Hispanic or Latino", so the groups do not overlap.
GROUPS = {
    "Black": ("black_pop", "black_pop_moe"),
    "Hispanic or Latino": ("hispanic_pop", "hispanic_pop_moe"),
    "Asian": ("asian_pop", "asian_pop_moe"),
    "White": ("white_pop", None),
}


def fetch_demographics() -> list[dict]:
    """One row per census tract: population by group, with margins of error."""
    client = bigquery.Client(project=config.PROJECT or None, location=config.LOCATION)
    sql = f"""
        SELECT geo_id, total_pop, total_pop_moe,
               black_pop, black_pop_moe, hispanic_pop, hispanic_pop_moe,
               asian_pop, asian_pop_moe, white_pop
        FROM `{client.project}.{AUDIT_DATASET}.{AUDIT_TABLE}`
        WHERE STARTS_WITH(geo_id, '{config.COUNTY_FIPS}')
        ORDER BY geo_id"""
    return [dict(r.items()) for r in client.query(sql).result()]

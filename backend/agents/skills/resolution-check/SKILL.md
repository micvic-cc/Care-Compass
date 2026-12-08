---
name: resolution-check
description: Rules for stating how fine a claim the challenge data supports. Load before you write or audit any claim about a neighborhood.
---

# Resolution check

The tables use four resolutions. An identifier does not prove precision.

| Data | Real resolution | What you can say |
|---|---|---|
| `burden_tracts`, `tract_access` | Census tract | A claim about this tract |
| `exposure_tracts` | 12 km model grid with a tract ID | A claim about the surrounding area, not the tract |
| `care_sites`, `shortage_facilities` | Facility point | Where care already is |
| `disease_weekly` | Health Service Area (several counties) | A claim about the region only |

Rules:

1. State the coarsest resolution that a claim depends on.
2. Never apply a regional number to one neighborhood.
3. A shortage area is a siting signal. A shortage facility marks where care
   already is. Do not mix them.

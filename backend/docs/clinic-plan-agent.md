# The Clinic Plan agent

What the three agents do, what data they need, and the rule the design rests on. For
setup, commands and how to change a prompt or add a tool, see
[agent-template.md](agent-template.md).

One message in, a four-part Clinic Plan out: a ranked list of locations with a suggested
calendar, what we could not tell you, who the plan lands on, and what you hand to the
neighborhood (English and Spanish). A plan takes 60 to 110 seconds.

**The scheduler ranks; the operator decides.** Part 1 is eight locations in rank order.
The first four are suggested for the four Saturdays and the other four are alternates to
swap in. The audit covers the suggested four.

## Pick the county in the message

- "Plan next month's four Saturdays." plans **Fulton** (the default and the demo case,
  `COUNTY_FIPS`).
- "Plan next month's four Saturdays for the **Bronx**." plans the Bronx.
- A county named earlier in a chat sticks until another is named.

The two counties tell different stories, and showing both is worth doing:

| | Bronx | Fulton |
|---|---|---|
| Distance to a safety-net clinic | Does not separate neighborhoods (nine tracts in ten within 1.2 km), so it is reported, not ranked on | Separates them (one tract in ten is 15 km or more away), so it is ranked on |
| Equity audit of the four rankings | All four pass | "Cannot get there" passes; the other three are rejected. If the planner's first choice is one of those, the chat shows the rejection and the replacement |
| Respiratory illness data | None at all | Regional, and months old |
| Stop names | Neighborhoods, from the team's transit table | Cities with a compass direction ("Atlanta (southwest)"); no transit figures |

To add a county, add a profile in `agents/siting/params.py`, a dataset setting in
`agents/core/settings.py`, and load its audit rows with `scripts/load_audit.py`.

## Before the first run

From the repo root:

```bash
bash scripts/get_toolbox.sh           # Google's MCP Toolbox binary, about 300 MB (or: make toolbox)
python scripts/load_audit.py --project YOUR_PROJECT_ID --county 36005
python scripts/load_audit.py --project YOUR_PROJECT_ID --county 13121
bash scripts/load_fulton_extras.sh YOUR_PROJECT_ID    # transport measure, place names
```

In `backend/.env`, set `GOOGLE_CLOUD_PROJECT`, and `BRONX_DATASET` and
`FULTON_DATASET` if yours are not `a4i_health_bronx` and `a4i_health_fulton`.

## The data it needs

In BigQuery, in the project named by `GOOGLE_CLOUD_PROJECT`:

- **The eight challenge tables, one dataset per county.** The shared `a4i_health` dataset
  holds whichever county was loaded last, and was half Bronx and half Fulton for part of
  the event. The agent refuses to plan when the tables hold another county or disagree
  with each other.
- **`bronx_tract_transit`** in the Bronx dataset (`scripts/load_bronx_transit.py`). It adds
  neighborhood names and distance to an accessible subway station.
- **`fulton_tract_transit`** in the Fulton dataset (`scripts/load_fulton_extras.sh`). Same
  columns, with a place name per tract and the transit columns empty. The same script
  adds the CDC transport measure the Fulton snapshot lacked. A county with neither table
  is planned by tract id.
- **`a4i_audit.tract_demographics`**, built by `scripts/load_audit.py`. Race and ethnicity
  by tract, for the audit only.

## The three agents

| Agent | Stance | Tools it may call | Writes to state |
|---|---|---|---|
| `planner` | Chooses between four rankings; exact about evidence | `score_and_rank_tracts` (ours) and thirteen MCP Toolbox lookups over planning, scheduling, pollution-risk, and patient-distance data | `candidates`, `draft_plan` |
| `auditor` | Skeptical; cites and qualifies | `run_equity_audit` (ours) and three MCP Toolbox audit tools | `audit_numbers`, `audit_report`, `audit_status` |
| `explainer` | Warm, plain, sixth-grade, no hedging | two MCP Toolbox lookups: `get_outreach_tract_brief` and `get_stop_parking_curbs` | `outreach_materials` |

Each agent's prompt and tools are in its folder: `agents/<agent>/prompt.md` and
`agents/<agent>/agent.yaml`. Everything between them is plain code in
`agents/siting/nodes.py`: the county picker, three lookups gathered in parallel
(`burden_summary`, `access_summary`, `regional_context`), the check that refuses bad
tables, the route that sends a rejected ranking back for the next one, and the assembled
plan. `agents/agent.py` has the graph.

## What the map UI reads

The UI draws from three session-state keys, written by code from what the agents decided:

- `ranked_locations`: the operator's list. Eight locations in order, each with its score,
  county rank, figures, reason and `suggested_saturday` (1 to 4, or null for an
  alternate). The map UI does not read this yet.
- `plan`: the suggested four, in the shape of `schemas.Plan`. It is rewritten when a
  ranking is rejected, so the map redraws as the plan changes.
- `audit`: `approve` or `revise`, with one finding per stop, in the shape of `schemas.Audit`.
- `explanation`: the flyers, English then Spanish.

Checked through `/run_sse` with the UI's parsing rules. A run takes 60 to 110 seconds;
the UI's stream route gives up at 120.

## The rule the design rests on

Race and ethnicity are never a ranking input and always an audit of the output.

- They live in a separate dataset, `a4i_audit`. Only `siting/audit_data.py` names it.
- Only `auditor` is handed a tool that can read them. `planner` is not given the
  `bigquery` tool, because SQL a model writes could read the audit dataset.
- Each agent receives only the input its step hands it (`include_contents: none`), never
  the conversation so far.
- When the auditor rejects a ranking, the draft moves to the planner's next choice. No
  audit finding is passed back to planning; `revision_feedback` records only that it
  happened.

`tests/unit/test_siting.py` checks the first two in the source and in the built agents. The
third was checked at runtime, on commit 5ae06fd, by recording every model request across
two runs in one session. Tools were added after that; which tools each agent is offered
was rechecked on the current build.

## What "needs the van" means

Four rankings, in `siting/scoring.py`, with the numbers in `siting/params.py`. The planner
recommends an order between them; the first three adapt to the county:

- **Cannot get there:** lack of reliable transportation, distance to an accessible subway
  station, mobility difficulty and uninsured adults. Where clinics are far apart, distance
  to a safety-net clinic replaces the subway and mobility measures.
- **Most people:** estimated number of uninsured residents.
- **Screenable conditions:** diabetes, high blood pressure, no checkup in a year,
  uninsured adults.
- **Team priority score:** the team's weighted score. Illness burden 35% (asthma and COPD
  count 1.5 each, diabetes 0.5), barriers 30% (uninsured adults, no vehicle), access gap
  20% (extra km to a safety-net clinic). The formula's air-quality term and weekly
  respiratory multiplier are not in the order: average PM2.5 is a 12 km grid, and the
  multiplier is one regional figure applied to every tract, so neither can tell tracts
  apart. Both are reported in part 2 with their scale.

Tracts under 1,000 residents cannot be a stop. Stops are spaced apart, and a stop's reach
is a straight-line circle: 1.5 km and 1 km in the Bronx, 3 km and 3 km in Fulton.

## The MCP servers

- **MCP Toolbox for Databases** is the one the agents use. `agents/toolbox/tools.yaml`
  holds fixed SQL for eighteen tools (13 planner, 3 audit, 2 outreach), so a model picks a
  tool and never writes a query.
  Eight of them (`get_*`, `audit_*`) are a copy of `mcp_toolbox/bronx_extended_tools.yaml`,
  which records their sources and licences; a test fails if the copy loses one.
  Each county has a private Cloud Run service (`toolbox-fulton`, `toolbox-bronx`),
  deployed by `make deploy-queries`. `tools/toolbox_mcp.py` connects to the service
  whose URL is in `.env`, or starts the local binary over stdio when there is none. It
  shows an agent only the tools for the county the request is about. To add a tool, add
  it to `tools.yaml` and to `PLANNER_TOOLS`, `AUDIT_TOOLS` or `OUTREACH_TOOLS`, then run
  `make deploy-queries`.
- **BigQuery's own MCP server** (`tools/bigquery_mcp.py`) stays in the registry as
  `bigquery`, unused by the three agents for the reason above.

## The number check

The rankings, the audit measurements and each stop's reason are written by code. Three
things are still in a model's own words: the planner's argument, the auditor's finding
and the flyers. `siting/verify.py` compares every figure in them with the numbers that
agent's tools returned (the `RecordToolNumbers` plugin keeps what the MCP lookups gave).

- A figure passes at the precision it was written: "19.8" needs 19.75 to 19.85.
- A tract id must be one we scored. A "1 in 5" must be the wording the brief gave, which
  code works out from the rate, and English and Spanish must use the same fraction.
- A flyer must keep its placeholders, and "why here" may not rest on two rates closer
  than `CLOSE_CALL_POINTS` (3 points, a stand-in until the PLACES intervals are loaded).
- A miss is shown under the agent's turn, counted in part 2 of the plan ("Number check"),
  and marks that stop's materials "Hold before printing". Nothing is silently rewritten.

It checks that a figure exists in the data, not that it is attached to the right place.

Part 2 also counts what the county line does to distance: `tract_access` measures to
sites inside the county, so `data.county_line()` compares with the statewide site list.
In Fulton, 62 of 326 tracts have a closer safety-net site over the line (by up to
20.2 km). The four suggested stops of every ranking are unaffected; three alternates are.

## Where it runs

Both on Cloud Run in the lab project, region us-east1, deployed 2026-12-08:

- **`clinic-plan-api`**, the agents and the ADK API server: `make deploy` from `backend/`.
  The image fetches the Linux MCP Toolbox binary, and the agents start it over stdio with
  `agents/toolbox/tools.yaml`. One warm instance with 2 GiB, because sessions live in
  memory. It allows unauthenticated calls, because the UI's server calls it with no
  identity token.
- **`ui`**, the Next.js front end, with `AGENT_URL` set to the API's URL. Without that
  variable the UI answers from mock turns whose numbers are invented.

Checked after deploying: a Fulton plan straight from the API took 95 seconds (two
rankings rejected, the third accepted), and a Bronx plan through the UI's chat route took
70 seconds and came back marked as answered by the agent.

## Not done yet

- The deployed agent does not use the Toolbox services yet. It starts the binary in its
  image over stdio. `make deploy` does not pass `FULTON_TOOLBOX_URL` and
  `BRONX_TOOLBOX_URL`, and the agent's service account needs `roles/run.invoker` on both
  services.
- Any message starts a full plan. Follow-up questions are not handled, and the operator
  cannot yet say "swap stop 3 for alternate 6 and audit that".
- `tests/eval/` holds 24 use-case cases. Their reasoning rubrics were written before this
  graph and are being rewritten for it.
- The flyer leaves place, time and cost blank on purpose. Nobody has confirmed them.
- Fulton has no transit figures, only place names.

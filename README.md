# Care Compass

Try it live: [carecompass.cloud.run](https://carecompass.cloud.run)

<img width="960" height="600" alt="care-compass-demo" src="https://github.com/user-attachments/assets/7d66e7be-76bb-49fb-8b78-7ce44d2d7bcd" />

An agent assistant that guides mobile clinics with reliable plans.

Care Compass tells a county outreach lead where one mobile clinic van should park on
four Saturdays, and why. It ranks census tracts from public federal data, audits the
plan against demographics the planner never saw, and writes the flyer for the
neighborhood in English and Spanish.

Built at the Agents for Impact 2026 hackathon, for Challenge 5: Dynamic Public Health
Equity and Preventative Mobile Care Broker. The organizer's brief is in
[docs/challenge-brief.md](docs/challenge-brief.md).

| | |
|---|---|
| Hackathon | Agents for Impact 2026, December 8, 2026 |
| Challenge | 5: Dynamic Public Health Equity and Preventative Mobile Care Broker |
| Track | Siting, with accountability and explanation behind it |
| Counties | Fulton County, GA (default) and Bronx County, NY |
| Live app | https://carecompass.cloud.run |
| Pitch deck | [Google Slides](https://docs.google.com/presentation/d/1AulTJ1aX6HYV5DKSsKJh8DVxnN7gGrnzwXNzfqjmFNU/edit?usp=sharing) |
| Pitch video | [Google Drive](https://drive.google.com/file/d/1f2-4OxptvT1Hbda5quO7e3T8z_KjIQ8K/view?usp=sharing) |

## Team

- Dawson Par
- Abubacarr Ceesay
- Elliott Klug
- Chuan Hong
- Victor Charles

## The problem

A mobile clinic sees about forty people on a Saturday. Where it parks is a public
health decision. The outreach lead has one van, four Saturdays, about three hundred
neighborhoods, and no epidemiologist. Care Compass gives her a calendar she can defend,
and tells her what the data cannot support.

## Solution

Care Compass is a team of agents that plans, checks and explains where the van goes.
One message in, a four-part Clinic Plan out, in about 90 to 140 seconds.

1. Where the van goes, and why. Eight tracts in rank order. The first four are suggested
   for the four Saturdays. The other four are alternates to swap in.
2. What we could not tell you. The scale of each claim (tract, 12 km grid, multi-county
   region), the data gaps, and the result of the number check.
3. Who this plan lands on. The equity audit of the suggested four, by race and
   ethnicity, with margins of error.
4. What you hand to the neighborhood. A flyer, a text message and a health worker
   script, in English and Spanish.

### More than a spreadsheet

Today the van's calendar comes from a spreadsheet and a hunch. A spreadsheet can sort
tracts. It cannot tell the outreach lead whether the sort is fair, honest or usable.

| A spreadsheet | Care Compass |
|---|---|
| Sorts by one column that someone picked | Builds four defensible rankings, and the planner argues for one |
| Cannot check who the plan leaves out | The auditor checks the plan against demographics the planner never saw, and rejects it when it fails. In Fulton, it rejects three of the four rankings |
| Mixes tract, 12 km grid and multi-county figures in one row | Labels the scale of every claim, and never ranks on air quality or regional illness |
| Accepts any number typed into a cell | Checks every figure the agents write against the data (Bronx 68 of 68, Fulton 136 of 136), and holds a flyer when one fails |
| Stops at the county line | Counts tracts with a closer clinic in the next county (62 of 326 in Fulton) |
| Ends at a list of tract IDs | Produces a calendar, curb-level parking suggestions, and a flyer, text message and health worker script in English and Spanish |
| Has to be rebuilt by hand when a stop changes | Re-audits the plan live when the operator swaps in an alternate on the map |

## Features

### Agents (backend)

- Three agents with conflicting instructions: a planner, an auditor and an explainer.
- An ADK (Agent Development Kit) graph workflow with a plan, audit, revise cycle. A
  rejected ranking goes back for the next choice, with a timeout and an attempt cap.
- Three parallel evidence lookups (burden, access, regional context) before planning.
- A data check that refuses to plan when the tables hold another county or disagree.
- Four defensible rankings ("Cannot get there", "Most people", "Screenable conditions",
  "Team priority score"). The planner chooses between them and argues for its choice.
- An equity audit that only the auditor can run. Race and ethnicity live in a separate
  dataset that no other agent can reach.
- A number check (`siting/verify.py`) that compares every figure an agent writes with
  the figures its tools returned. A miss marks that stop "Hold before printing".
- A county line check: it counts tracts with a closer safety-net clinic in the next
  county.

### Web app (`ui/`)

- Map: a 4-day schedule cockpit over a tract choropleth, with a tract inspector and
  direct map-to-day picking.
- Live re-audit when the operator swaps a stop for an alternate.
- Street-level curb and aerial parking drill-down, with street snapping.
- Chat with a live view of the agent workflow (Supporting Agents and Audit drawer).
- Schedule, Check (equity audit) and Flyers screens.
- Voice input.
- Cubby, the nurse bear mascot, as the agents' loading and status character.
- Mobile and desktop layouts.

### Android app (`android/`)

- Native Jetpack Compose and MapLibre app with the same Map, Schedule, Audit, Flyers and
  Chat screens.
- Offline mode from bundled BigQuery snapshots, or live against the API.
- Native share sheet for flyers and native voice input.

## Architecture

```
choose_county -> gather_burden  -+
                 gather_access  -+-> check_evidence -> planner -> record_plan
                 gather_context -+                                    |
                                                                      v
                                                                brief_auditor <-+
                                                                      |         |
                                                                      v         | revise
                                                                   auditor      |
                                                                      |         |
                                                                route_on_audit -+
                                                                      | proceed
                                                                      v
             assemble_clinic_plan <------ explainer <------------ brief_writer
```

The graph is in [backend/agents/agent.py](backend/agents/agent.py). The code steps
between agents are in [backend/agents/siting/nodes.py](backend/agents/siting/nodes.py).

| Agent | Stance | Tools | Writes to state |
|---|---|---|---|
| `planner` | Chooses between four rankings, exact about evidence | `score_and_rank_tracts` (ours), MCP Toolbox planning lookups | `candidates`, `draft_plan` |
| `auditor` | Skeptical, cites and qualifies | `run_equity_audit` (ours), MCP Toolbox audit tools | `audit_numbers`, `audit_report`, `audit_status` |
| `explainer` | Warm, plain, sixth-grade, no hedging | MCP Toolbox: `get_outreach_tract_brief`, `get_stop_parking_curbs` | `outreach_materials` |

The rule the design rests on: race and ethnicity are never a ranking input and always
an audit of the output. Each agent sees only the input its step gives it
(`include_contents: none`). The audit can veto a plan but cannot steer the planner.

Full design: [backend/docs/clinic-plan-agent.md](backend/docs/clinic-plan-agent.md).

## Tech stack

| Layer | What we use | Challenge requirement |
|---|---|---|
| Agent framework | Google ADK 2.16+ (Python 3.13), graph `Workflow` | Required differentiator: multi-agent orchestration |
| Model | Gemini 3.6 Flash | Gemini 3.x |
| Data | BigQuery, one dataset per county, plus `a4i_audit` for demographics | BigQuery |
| Managed MCP server | MCP Toolbox for Databases, fixed SQL in `backend/agents/toolbox/tools.yaml` | At least one Google-managed MCP server |
| Our own tools | `score_and_rank_tracts`, `run_equity_audit`, need score and ranking functions | At least one tool we built |
| API | ADK API server and FastAPI, streamed over SSE (server-sent events) | |
| Web front end | Next.js 16, React 19, Leaflet, USGS public domain basemap | |
| Mobile | Kotlin, Jetpack Compose, MapLibre Native | Bonus: range |
| Observability | OpenTelemetry to Cloud Logging and Cloud Monitoring | Bonus: range |
| Deployment | Cloud Run, us-east1: `clinic-plan-api` and `ui`, plus one MCP Toolbox service per county | Agent Runtime or Cloud Run |

## Data and rigor

### What "needs the van" means

Four rankings in [backend/agents/siting/scoring.py](backend/agents/siting/scoring.py),
with the numbers in [backend/agents/siting/params.py](backend/agents/siting/params.py).
Tracts under 1,000 residents cannot be a stop. Stops are spaced apart.

### Measured, surveyed, modeled

| Kind | Figures | Source |
|---|---|---|
| Modeled, census tract | Uninsured adults 18 to 64, diabetes, high blood pressure, checkups, lack of transportation | CDC PLACES 2025 |
| Survey, census tract | No-vehicle households, uninsured all ages, race and ethnicity (audit only) | CDC SVI 2022, ACS 2018 to 2022 |
| Measured | Straight-line distance from a tract center to a federal clinic | HRSA, CMS |
| Not a neighborhood figure | Air quality (12 km grid), respiratory illness (multi-county region) | Reported, never ranked on |

### Added data

Bronx transit and neighborhood names (ACS, USDOT NTAD, MTA ADA stations, NYC bus
shelters), and Fulton place names and the CDC transport measure. Sources and licenses
are in [mcp_toolbox/README.md](mcp_toolbox/README.md).

### Key finding

In Fulton County, our own priority formula failed our own audit. Three of the four
rankings breach the audit's guide in Fulton. None does in the Bronx. Numbers and
sources: [backend/docs/deck-lines.md](backend/docs/deck-lines.md).

## The four questions judges look for

1. Delete any one agent. Does the answer get worse? Yes. Without the auditor, three of
   four Fulton rankings go out unexamined. Without the planner, nobody chooses between
   four defensible rankings. Without the explainer, residents cannot read the plan.
2. A key in `session.state` written by one agent and read by another: `draft_plan`
   (planner to auditor) and `audit_numbers` (auditor to explainer brief).
3. Two agents whose instructions conflict: the auditor must cite every number with its
   margin of error. The explainer must never write "may", "estimated" or "modeled".
4. The point where the system rejected its own first answer: in Fulton, the auditor
   rejected the planner's first choice in four of five test runs. The chat shows the
   rejection and the replacement.

## Limitations

- The clinic list is federal only. Free and county clinics are missing, so every
  distance is an upper bound.
- Distance is straight-line, not travel time.
- CDC PLACES confidence intervals are not loaded. Two rates within 3 points count as
  the same, which is a stand-in, not a test.
- The planner's first choice varies between runs. The audit result does not, because
  code computes it.
- Fulton has place names but no transit figures.
- The agents leave place, date and cost blank in every flyer, because no data confirms
  them. The web app's Flyers screen then fills in the place with its top curb candidate
  for each stop: a bus shelter, transit stop or station plaza from public transit data,
  or a federal clinic site or street corner where there is none nearby. Nobody has
  confirmed that a van may park there, so treat it as a suggestion.
- The eval cases in `backend/tests/eval/` were not re-run after the last prompt and
  tool changes.

## How this maps to judging

| Dimension | Weight | Where to look |
|---|---:|---|
| Impact and insight | 30 | [Solution](#solution), [Features](#features), live app |
| Technical execution | 30 | [Architecture](#architecture), [The four questions](#the-four-questions-judges-look-for) |
| Rigor and judgment | 25 | [Data and rigor](#data-and-rigor), [Limitations](#limitations) |
| Craft and communication | 15 | Pitch deck, pitch video, web and Android apps |
| Bonus: range | +10 | [Tech stack](#tech-stack): Android app, OpenTelemetry, added transit data |

## Run it locally

Prerequisites: a Google Cloud project with the challenge data loaded (see
[docs/challenge-brief.md](docs/challenge-brief.md), Step 4), `uv`, and Node 22 or later.

```bash
bash scripts/get_toolbox.sh
python scripts/load_audit.py --project YOUR_PROJECT_ID --county 13121
python scripts/load_audit.py --project YOUR_PROJECT_ID --county 36005
bash scripts/load_fulton_extras.sh YOUR_PROJECT_ID

cd backend
cp .env.example .env
make install
make api

cd ../ui
npm install
AGENT_URL=http://127.0.0.1:8000 npm run dev
```

Without `AGENT_URL`, the UI reports that the agents are not connected. Details:
[backend/README.md](backend/README.md), [ui/README.md](ui/README.md),
[android/README.md](android/README.md).

## Repository layout

```
backend/        ADK agents, API, tests, Cloud Run Dockerfile
  agents/       agent.py is the graph; planner/ auditor/ explainer/ hold each agent
  api/          HTTP API between the UI and the agents
  docs/         agent design and deck lines
ui/             Next.js web app
android/        native Android app
mcp_toolbox/    extended MCP Toolbox tools and data licenses
scripts/        data loaders and BigQuery SQL
notebooks/      challenge notebook: load, explore, validate
docs/           challenge brief
```

## License

Apache 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). Third-party datasets keep
their own terms.

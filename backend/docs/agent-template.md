# Agent template

`backend/` is everything behind the UI. It has two parts:

- `agents/` is the multi-agent system, an ADK (Agent Development Kit) app
  named `agents`. Each agent has its own folder. `agent.py` is the
  orchestration: which agent runs after which.
- `api/` is the HTTP API between the UI and the agents. It has no agent logic.

This guide shows how to run it, how to change an agent, and how to see
traces and run evals.

## Set up (once)

```bash
cd backend
cp .env.example .env        # set GOOGLE_CLOUD_PROJECT to the lab project ID
gcloud auth application-default login   # sign in with the qwiklabs account
make install
make test                   # offline checks, about 1 second
```

## Run

| Command | What it does |
|---|---|
| `make web` | Starts the ADK dev UI at http://127.0.0.1:8000. |
| `make api` | Starts `api/main.py`, the API the UI calls, at http://localhost:8000. Reloads on code changes. |
| `make eval` | Runs the eval sets and prints scores. Calls Vertex AI and BigQuery. |
| `make test-all` | Unit tests plus the eval sets through pytest. |
| `make lint` | Ruff checks. |
| `make docker` | Builds the Cloud Run image from `Dockerfile`. |
| `make deploy-queries` | Publishes `agents/toolbox/tools.yaml` to the private Toolbox services. |
| `make deploy` | Deploys to Cloud Run as private service `clinic-plan-api` in `us-east1`. |

## Where things are

```
backend/
  agents/                 the multi-agent system (ADK app "agents")
    agent.py              the orchestration: a graph Workflow (planner, auditor, explainer)
    planner/              chooses a ranking and commits to four stops
      agent.yaml          description, tools, skills, output schema
      prompt.md           system prompt
    auditor/              checks the plan against data the planner cannot read
    explainer/            writes what residents receive
    schemas.py            Pydantic models that one agent hands to the next (Plan, Audit)
    siting/               plain-code graph steps, scoring and the county profiles
    toolbox/tools.yaml    the query catalog: every SQL query an agent can run
    tools/                custom tools and the Toolbox client
    skills/<name>/SKILL.md  instructions an agent loads only when it needs them
    core/                 framework code: loader, settings, plugins
  api/
    main.py               the HTTP API (ADK API server routes) and Cloud Run entry point
    settings.py           server settings: dev UI, origins, tracing, sessions
  tests/
    unit/                 offline checks (make test)
    integration/          eval sets through pytest (make test-all)
    eval/                 eval sets and pass criteria (make eval)
  Dockerfile              Cloud Run image (Python 3.13, uvicorn)
```

Teams edit the agent folders, `tools/`, `skills/` and `schemas.py`. `core/`
and `api/` change rarely.

## API

The UI calls two routes that `get_fast_api_app` serves:

- `POST /apps/agents/users/{user}/sessions` creates a session.
- `POST /run` runs one user message and returns all events.

`GET /list-apps` returns `["agents"]`. `WEB_UI=true` also serves the ADK dev
UI. `SESSION_SERVICE_URI` keeps sessions in a database. Without it, ADK keeps
sessions in SQLite at `agents/.adk/session.db` on a laptop, and in memory on
Cloud Run, where they are lost when the instance stops. `ALLOW_ORIGINS` is empty because the
UI calls the API from its server, not from the browser.

## Data

The county comes from each request: a county named in the message, else the
county named earlier in the chat (`state.county_fips`), else `COUNTY_FIPS`.
Fulton County (13121, dataset `a4i_health_fulton`) is the default and the demo
case. The Bronx (36005, `a4i_health_bronx`) is the second case. County profiles
are in `agents/siting/params.py`. `a4i_audit.tract_demographics` holds race data
for both counties. Only the auditor may read it: race is an audit of the plan,
never a ranking input.

## Queries (MCP Toolbox)

Agents do not write SQL. Every query an agent can run is in
`agents/toolbox/tools.yaml`, as fixed SQL with typed parameters. The data team
owns this file. MCP Toolbox for Databases serves it as one private Cloud Run
service per county: `toolbox-fulton` and `toolbox-bronx`. Their URLs are
`FULTON_TOOLBOX_URL` and `BRONX_TOOLBOX_URL` in `.env`. Without a URL, the agent
starts a local Toolbox binary (`make toolbox` downloads it).

A toolset in `tools.yaml` lists the queries one agent may call. The planner,
auditor and explainer each get only their own toolset.

To change or add a query:

1. Edit `agents/toolbox/tools.yaml`. Write the `description` as instructions to
   the agent: when to use the query, what each column means, its resolution
   (tract, 12 km grid or multi-county region) and its traps.
2. Add a new query to the right toolset, and to the matching list in
   `agents/tools/toolbox_mcp.py`.
3. Run `make deploy-queries` (it runs `scripts/deploy_toolbox.sh`). It is safe
   to run again. It creates or updates service account `toolbox-identity`
   (BigQuery job user, reader of the two county datasets and `a4i_audit`),
   stores the file as a new version of secret `toolbox-tools` if it changed,
   and redeploys both services. The county list in the script must match
   `agents/siting/params.py`.

The services accept only callers with `roles/run.invoker` who send a Google
identity token. Locally, the agent gets the token from `gcloud`. On Cloud Run,
it uses its service account.

## Change a prompt

Edit `agents/<agent>/prompt.md`. Restart `make web`.

A prompt can read session state with `{key}`. An agent writes state through
its `output_key`. A missing key is a hard error. Use `{key?}` if the key can be
absent. Do not put other curly braces in a prompt.

## Add an agent

1. Create `agents/reviewer/agent.yaml`:

   ```yaml
   description: Checks the plan against clinical safety rules.
   tools: [bigquery]
   skills: [resolution-check]
   output_schema: Audit
   output_key: review
   ```

2. Write `agents/reviewer/prompt.md`.
3. Put it in the orchestration in `agents/agent.py`, for example in the
   `sub_agents` list.
4. Run `make test`. It fails with a clear message if a name or a file is wrong.

The folder name is the agent name. `agent.yaml` keys: `description`
(required), `model`, `tools`, `skills`, `output_schema`, `output_key`,
`sub_agents`. An unknown key is an error. Without `model`, the agent uses
`AGENT_MODEL` (default `gemini-3.6-flash`).

## Add a tool

1. Write a function in `agents/tools/`. Give it type hints and a docstring
   with an `Args:` section, because the model reads them. Validate input with
   a Pydantic model, and return `{"error": ...}` on bad input (see
   `need_score.py`). An exception from a tool ends the whole run.
2. Add it to `build_tool_registry` in `agents/tools/__init__.py`.
3. Add its name to an agent's `tools:` list.

The `bigquery` tool is BigQuery's Google-managed MCP (Model Context Protocol)
server, limited to read-only tools. It uses your Application Default
Credentials.

## Add a skill

Create `agents/skills/<name>/SKILL.md`:

```markdown
---
name: <name>
description: When to load this skill, in one sentence.
---

The instructions.
```

The name is lowercase with hyphens and must match the folder name. Add it to
an agent's `skills:` list. The agent sees only the description until it calls
`load_skill`. Optional folders: `references/`, `assets/`, `scripts/`.

## Add a structured output

Add a Pydantic model to `agents/schemas.py` and to `SCHEMA_REGISTRY`. Set
`output_schema: <ModelName>` in the agent's `agent.yaml`. ADK validates the
reply and stores it in `session.state[output_key]`.

Give every schema a valid way to say "I could not do this" (see `Plan.status`
and `Plan.problem`). If the schema forces an answer, the model invents one. If
the reply fails validation, the whole run ends with an error.

## Traces

1. **adk web:** open the Trace tab. Click a row to see each agent, model call
   and tool call. The event graph shows which agent wrote each event.
2. **Cloud Trace:** set `OTEL_TO_CLOUD=true` in `.env` and run `make api`.
   `make deploy` turns it on. Open Trace Explorer in the Cloud console.
3. **BigQuery (SQL over traces):** create a dataset, then set it in `.env`:

   ```bash
   bq mk --dataset $GOOGLE_CLOUD_PROJECT:agent_traces
   echo ANALYTICS_DATASET=agent_traces >> .env
   ```

   Every event goes to table `agent_traces.agent_events`. This uses the paid
   BigQuery Storage Write API, so it is off by default.

`ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS=true` (the local default) puts prompts,
replies and tool arguments in spans. With `false`, the adk web Trace tab and
Cloud Trace show the structure only. `make deploy` sets it to `false`.

## Evals

The evals define what a correct answer is for each use case. They come from
the questions in the challenge README ("What you're building" and "Questions
that need more than we gave you").

| Eval set | Cases | County |
|---|---|---|
| `fulton.evalset.json` | the outreach lead's seven questions and a full plan | Fulton |
| `bronx.evalset.json` | the same eight cases, with Bronx facts | Bronx |
| `limits.evalset.json` | seven questions the data cannot answer, and a county that is not loaded | Fulton |

The eight county cases: `sick_not_seen`, `distance_to_care`, `cannot_reach`,
`federal_shortage`, `respiratory_trend`, `air_quality`,
`unpicked_neighborhood`, `full_plan`.

Each case has its own rubrics:

- `type: TOOL_USE_QUALITY` is the reasoning the agent must follow: which
  tables and columns it uses, and which it must not use.
- `type: FINAL_RESPONSE_QUALITY` is what the answer must say, including the
  facts for that county. The facts were checked by query on 2026-12-08.

ADK drops a case rubric that has no `type`. Each case also sets
`session_input.state.county_fips`, the key the graph reads for the county.

`tests/eval/test_config.json` holds the criteria for every case:

- `hallucinations_v1`: are claims supported by tool results?
- `rubric_based_final_response_quality_v1`: the case rubrics plus
  `grounded_tracts` and `no_individuals`. The judge reads the text of all three
  agents (`include_intermediate_responses_in_final`), because the UI shows all
  three replies.
- `rubric_based_tool_use_quality_v1`: the case rubrics plus `read_only`.

All three use `gemini-3.6-flash` as the judge. Rubrics that apply to every
case must also pass for a refusal with no tool calls.

`make eval` runs the sets in this order: fulton, limits, bronx. Run one set
with `make eval EVALSETS=fulton`. `adk eval` prints PASSED or FAILED but exits
0 on failure. Use `make test-all` when a failure must stop a script: the pytest
version raises on failure. The lab has a tokens-per-minute limit. A 429 error
in the log is retried. One case runs all three agents, so a full set takes
about 15 minutes.

To add a case, copy one in an eval set and change `eval_id`, the question and
the rubrics. Prefix each rubric ID with the case ID. You can also save a session
from `adk web` in its Eval tab.

Exact-match criteria (`tool_trajectory_avg_score`, `response_match_score`)
are not used, because the SQL an agent writes is different on each run.

## Guards

- **Shared context:** `GlobalInstructionPlugin` in `agents/core/plugins.py`
  gives every agent the project ID and dataset. Without them, the planner guesses project IDs
  until its budget runs out.
- **Tool call budget:** each agent can make `MAX_TOOL_CALLS_PER_AGENT` tool
  calls (default 15) per user message. After that, tools return an error that
  tells the agent to answer with what it has. ADK's limit of 500 model calls
  per run is the hard stop.

## Known gaps

- Several reasoning rubrics in the eval sets expect agents to query tables
  themselves. In the graph, plain-code steps and Toolbox queries fetch the data,
  so those rubrics need rewriting.
- The auditor's `run_equity_audit` tool reads `a4i_audit` with the BigQuery
  client, not through Toolbox.
- `county_snapshot` reports Bronx `live_federal_shortage_areas` as 338. That is
  the number of tract rows; the Bronx has 7 shortage areas.
- One full plan takes 55 to 105 seconds, longer when the auditor sends rankings
  back. The UI route stops waiting after 90 seconds
  (`ui/src/app/api/chat/route.ts`).
- `make deploy` was not run. The service is private, and the UI route does not
  send an identity token yet.
- The UI mock shows a `rank_tracts` tool. The real ranking tool is
  `score_and_rank_tracts`.

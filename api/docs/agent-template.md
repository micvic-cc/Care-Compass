# Agent template

`api/` is the agent and the HTTP API that the UI calls. It follows the Agents
CLI project layout (https://google.github.io/agents-cli/guide/project-structure/).
The ADK (Agent Development Kit) app is `app`, the package folder name. This
guide shows how to run it, how to change an agent, and how to see traces and
run evals.

## Set up (once)

```bash
cd api
cp .env.example .env        # set GOOGLE_CLOUD_PROJECT to the lab project ID
gcloud auth application-default login   # sign in with the qwiklabs account
make install
make test                   # offline checks, about 1 second
```

## Run

| Command | What it does |
|---|---|
| `make web` | Starts the ADK dev UI at http://127.0.0.1:8000. Pick `app`. |
| `make api` | Starts `app/fast_api_app.py`, the API the UI calls, at http://localhost:8000. Reloads on code changes. |
| `make eval` | Runs the eval set and prints scores. Calls Vertex AI and BigQuery. |
| `make test-all` | Unit tests plus the eval set through pytest. |
| `make lint` | Ruff checks. |
| `make docker` | Builds the Cloud Run image from `Dockerfile`. |
| `make deploy` | Deploys to Cloud Run as private service `clinic-plan-api` in `us-east1`. |

## Where things are

```
api/
  app/
    agent.py              the shape: which agent runs after which
    fast_api_app.py       the HTTP API (ADK API server routes) and Cloud Run entry point
    config/agents.yaml    what each agent is: description, prompt, model, tools, skills, output
    prompts/<agent>.md    one system prompt per agent
    skills/<name>/SKILL.md  instructions an agent loads only when it needs them
    schemas.py            Pydantic output models (Plan, Audit)
    tools/                custom tools and the BigQuery MCP toolset
    app_utils/            framework code: loader, settings, plugins
  tests/
    unit/                 offline checks (make test)
    integration/          eval set through pytest (make test-all)
    eval/                 eval set and pass criteria (make eval)
  Dockerfile              Cloud Run image (Python 3.13, uvicorn)
```

Teams edit `config/`, `prompts/`, `skills/`, `tools/` and `schemas.py`.
`app_utils/` changes rarely.

## API

The UI calls two routes that `get_fast_api_app` serves:

- `POST /apps/app/users/{user}/sessions` creates a session.
- `POST /run` runs one user message and returns all events.

`GET /list-apps` lists the apps. `WEB_UI=true` also serves the ADK dev UI.
`SESSION_SERVICE_URI` keeps sessions in a database. Without it, sessions live
in memory and are lost on restart. `ALLOW_ORIGINS` is empty because the UI
calls the API from its server, not from the browser.

## Change a prompt

Edit `app/prompts/<agent>.md`. Restart `make web`.

A prompt can read session state with `{key}`. An agent writes state through
its `output_key`. A missing key is a hard error. Use `{key?}` if the key can be
absent. Do not put other curly braces in a prompt.

## Add an agent

1. Add an entry to `app/config/agents.yaml`:

   ```yaml
   reviewer:
     description: Checks the plan against clinical safety rules.
     prompt: prompts/reviewer.md
     tools: [bigquery]
     skills: [resolution-check]
     output_schema: Audit
     output_key: review
   ```

2. Write `prompts/reviewer.md`.
3. Put it in the shape in `agent.py`, for example in the `sub_agents` list.
4. Run `make test`. It fails with a clear message if a name or a file is wrong.

`agents.yaml` keys: `description` (required), `prompt` (required), `model`,
`tools`, `skills`, `output_schema`, `output_key`, `sub_agents`. An unknown key
is an error.

## Add a tool

1. Write a function in `app/tools/`. Give it type hints and a
   docstring with an `Args:` section, because the model reads them. Validate
   input with a Pydantic model, and return `{"error": ...}` on bad input
   (see `need_score.py`). An exception from a tool ends the whole run.
2. Add it to `build_tool_registry` in `app/tools/__init__.py`.
3. Add its name to an agent's `tools:` list.

The `bigquery` tool is BigQuery's Google-managed MCP (Model Context Protocol)
server, limited to read-only tools. It uses your Application Default
Credentials.

## Add a skill

Create `app/skills/<name>/SKILL.md`:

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

Add a Pydantic model to `app/schemas.py` and to `SCHEMA_REGISTRY`. Set
`output_schema: <ModelName>` on the agent. ADK validates the reply and stores
it in `session.state[output_key]`.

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

- `tests/eval/smoke.evalset.json` holds the test conversations.
- `tests/eval/test_config.json` holds the pass criteria:
  - `hallucinations_v1`: are claims supported by tool results?
  - `rubric_based_final_response_quality_v1`: rubrics for the final answer.
  - `rubric_based_tool_use_quality_v1`: rubrics for how tools were used.

All three use `gemini-3.6-flash` as the judge.

`make eval` prints PASSED or FAILED but always exits 0. Use `make test-all`
when a failure must stop a script: the pytest version raises on failure.
The lab has a tokens-per-minute limit. A 429 error in the log is retried.

To add a case, copy one in the eval set and change `eval_id` and the text. You can also save a session
from `adk web` in its Eval tab.

Exact-match criteria (`tool_trajectory_avg_score`, `response_match_score`)
are not used, because the SQL an agent writes is different on each run.

## Guards

- **Shared context:** every agent gets the project ID and dataset from
  `app_utils/settings.py`. Without them, the planner guesses project IDs until its
  budget runs out.
- **Tool call budget:** each agent can make `MAX_TOOL_CALLS_PER_AGENT` tool
  calls (default 15) per user message. After that, tools return an error that
  tells the agent to answer with what it has. ADK's limit of 500 model calls
  per run is the hard stop.

## Known gaps

- The planner, auditor and explainer prompts are placeholders.
- `SequentialAgent` is deprecated in favor of the graph `Workflow`. It still
  works, and the organizer README calls it a fine choice. Move to `Workflow`
  when the team adds a plan, audit and revise loop. Set `timeout` on any
  graph with a cycle.
- Locally, `/list-apps` also lists `docs` and `tests`, because the agents
  directory is `api/`. The Docker image leaves them out.
- One full planner, auditor and explainer reply takes 90 to 105 seconds. The UI
  route stops waiting after 90 seconds (`ui/src/app/api/chat/route.ts`).
- `make deploy` was not run. The service is private, and the UI route does not
  send an identity token yet.
- The UI mock shows a `rank_tracts` tool. The real example tool is
  `score_tract_need`.

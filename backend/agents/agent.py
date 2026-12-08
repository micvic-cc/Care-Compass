"""Entry point that `adk web`, `adk api_server`, `adk eval` and `adk deploy` load.

This file holds the orchestration: which step runs after which. Each agent's content
is in its own folder: `<agent>/agent.yaml` and `<agent>/prompt.md`. The plain-code
steps between the agents are in siting/nodes.py. The app name is this folder's name,
`agents`, which is the name the UI calls.

    choose_county -> gather_burden  -+
                     gather_access  -+-> check_evidence -> planner -> record_plan
                     gather_context -+                                    |
                                                                          v
                                                                    brief_auditor <-+
                                                                          |         |
                                                                          v         | "revise"
                                                                       auditor      |
                                                                          |         |
                                                                    route_on_audit -+
                                                                          | "proceed"
                                                                          v
                 assemble_clinic_plan <------ explainer <------------ brief_writer

Plan, audit, revise is a cycle. A graph has no iteration cap, so the timeout below and
the attempt counter in route_on_audit are what make it end.
"""

from google.adk.apps import App
from google.adk.workflow import START, JoinNode, Workflow

from .core.loader import AgentFactory, load_agent_catalog
from .core.plugins import build_plugins
from .core.settings import AGENTS_DIR, get_agent_settings
from .siting import nodes, params
from .tools import build_tool_registry

APP_NAME = "agents"

settings = get_agent_settings()
factory = AgentFactory(
    catalog=load_agent_catalog(AGENTS_DIR),
    agents_dir=AGENTS_DIR,
    tool_registry=build_tool_registry(settings),
    default_model=settings.agent_model,
)

planner = factory.build("planner")
auditor = factory.build("auditor")
explainer = factory.build("explainer")

_gather = (nodes.gather_burden, nodes.gather_access, nodes.gather_context)
_evidence = JoinNode(name="evidence_gathered")

root_agent = Workflow(
    name=nodes.ROOT,
    description="Plans clinic stops, audits the plan, then explains it to residents.",
    timeout=params.WORKFLOW_TIMEOUT_S,
    edges=[
        (START, nodes.choose_county),
        (nodes.choose_county, _gather),
        (_gather, _evidence),
        (_evidence, nodes.check_evidence),
        # Routed edges are a dict of route -> next step in ADK 2.16.
        (nodes.check_evidence, {"ok": planner, "failed": nodes.nothing_planned}),
        (planner, nodes.record_plan),
        (nodes.record_plan, {"ok": nodes.brief_auditor, "failed": nodes.nothing_planned}),
        (nodes.brief_auditor, auditor),
        (auditor, nodes.route_on_audit),
        (nodes.route_on_audit, {"revise": nodes.brief_auditor, "proceed": nodes.brief_writer}),
        (nodes.brief_writer, explainer),
        (explainer, nodes.assemble_clinic_plan),
    ],
)

app = App(name=APP_NAME, root_agent=root_agent, plugins=build_plugins(settings))

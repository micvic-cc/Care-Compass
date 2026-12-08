"""The orchestration: which agent runs after which.

`adk web`, `adk eval`, `api/main.py` and `adk deploy` load this file. The
planner proposes four stops, the auditor checks the plan against data the
planner cannot read, and the explainer writes what residents receive. Each
agent's content is in its own folder: `<agent>/agent.yaml` and
`<agent>/prompt.md`. The app name is this folder's name, `agents`.
"""

from google.adk.agents import SequentialAgent
from google.adk.apps import App

from .core.loader import AgentFactory, load_agent_catalog
from .core.plugins import build_plugins
from .core.settings import AGENTS_DIR, get_agent_settings
from .tools import build_tool_registry

APP_NAME = "agents"

settings = get_agent_settings()
factory = AgentFactory(
    catalog=load_agent_catalog(AGENTS_DIR),
    agents_dir=AGENTS_DIR,
    tool_registry=build_tool_registry(settings),
    default_model=settings.agent_model,
)

root_agent = SequentialAgent(
    name="coordinator",
    description="Plans clinic stops, audits the plan, then explains it to residents.",
    sub_agents=[factory.build("planner"), factory.build("auditor"), factory.build("explainer")],
)

app = App(name=APP_NAME, root_agent=root_agent, plugins=build_plugins(settings))

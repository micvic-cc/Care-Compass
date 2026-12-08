"""Entry point that `adk web`, `adk api_server`, `adk eval` and `adk deploy` load.

This file holds the shape of the system: which agent runs after which. Each
agent's content comes from config/agents.yaml and prompts/. The app name must
match this folder name (`app`), which is the name the UI calls.
"""

from google.adk.agents import SequentialAgent
from google.adk.apps import App

from .app_utils.loader import AgentFactory, load_agents_config
from .app_utils.plugins import build_plugins
from .app_utils.settings import PACKAGE_DIR, get_settings
from .tools import build_tool_registry

APP_NAME = "app"

settings = get_settings()
factory = AgentFactory(
    config=load_agents_config(settings.agents_config),
    base_dir=PACKAGE_DIR,
    tool_registry=build_tool_registry(settings),
)

root_agent = SequentialAgent(
    name="coordinator",
    description="Plans clinic stops, audits the plan, then explains it to residents.",
    sub_agents=[factory.build("planner"), factory.build("auditor"), factory.build("explainer")],
)

app = App(name=APP_NAME, root_agent=root_agent, plugins=build_plugins(settings))

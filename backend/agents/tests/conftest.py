import os

os.environ.setdefault("GOOGLE_CLOUD_PROJECT", "offline-test-project")

import pytest  # noqa: E402

from clinic_plan.loader import AgentFactory, AgentsConfig, load_agents_config  # noqa: E402
from clinic_plan.settings import PACKAGE_DIR, get_settings  # noqa: E402
from clinic_plan.tools import build_tool_registry  # noqa: E402


def offline_tool_registry() -> dict:
    """Same tool names as production, with no network toolsets behind them."""
    names = build_tool_registry(get_settings())
    return {name: (lambda: lambda: None) for name in names}


@pytest.fixture
def agents_config() -> AgentsConfig:
    return load_agents_config(get_settings().agents_config)


@pytest.fixture
def build_factory():
    def build(config: AgentsConfig) -> AgentFactory:
        return AgentFactory(config, PACKAGE_DIR, offline_tool_registry())

    return build

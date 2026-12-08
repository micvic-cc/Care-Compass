"""Builds ADK agents from their folders.

Each agent is one folder in `agents/`: `agent.yaml` says what the agent is
(description, model, tools, skills, output schema) and `prompt.md` is its system
prompt. The folder name is the agent name. `agent.py` holds how the agents
connect. Every name is checked when it loads, so a typo fails at startup, not
mid-conversation.
"""

from collections.abc import Callable
from pathlib import Path
from typing import Literal

import yaml
from google.adk.agents import LlmAgent
from google.adk.skills import load_skill_from_dir
from google.adk.tools.skill_toolset import SkillToolset
from pydantic import BaseModel, ConfigDict, Field, model_validator

from ..schemas import SCHEMA_REGISTRY
from ..tools import ToolEntry

SPEC_FILE = "agent.yaml"
PROMPT_FILE = "prompt.md"


class AgentSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str = Field(min_length=1)
    model: str | None = None
    tools: list[str] = []
    skills: list[str] = []
    output_schema: str | None = None
    output_key: str | None = None
    include_contents: Literal["default", "none"] | None = None
    sub_agents: list[str] = []


class AgentCatalog(BaseModel):
    """All agent specs by name, with references between them checked."""

    model_config = ConfigDict(extra="forbid")

    agents: dict[str, AgentSpec]

    @model_validator(mode="after")
    def check_references(self) -> "AgentCatalog":
        known = set(self.agents)
        for name, spec in self.agents.items():
            missing = set(spec.sub_agents) - known
            if missing:
                raise ValueError(f"agent '{name}' has unknown sub_agents {sorted(missing)}")
        for name in self.agents:
            self._reject_cycle(name, ())
        return self

    def _reject_cycle(self, name: str, path: tuple[str, ...]) -> None:
        if name in path:
            raise ValueError(f"sub_agents cycle: {' > '.join((*path, name))}")
        for child in self.agents[name].sub_agents:
            self._reject_cycle(child, (*path, name))


class AgentFactory:
    """Turns validated specs into LlmAgent objects.

    The tool registry is injected so tests can replace network toolsets.
    """

    def __init__(
        self,
        catalog: AgentCatalog,
        agents_dir: Path,
        tool_registry: dict[str, Callable[[], ToolEntry]],
        default_model: str,
    ):
        self._catalog = catalog
        self._agents_dir = agents_dir
        self._tool_registry = tool_registry
        self._default_model = default_model
        self._check_files_and_names()

    @property
    def catalog(self) -> AgentCatalog:
        return self._catalog

    def build(self, name: str) -> LlmAgent:
        spec = self._catalog.agents[name]
        return LlmAgent(
            name=name,
            description=spec.description,
            model=spec.model or self._default_model,
            instruction=self._prompt_path(name).read_text(encoding="utf-8"),
            tools=self._build_tools(spec),
            output_schema=SCHEMA_REGISTRY[spec.output_schema] if spec.output_schema else None,
            output_key=spec.output_key,
            sub_agents=[self.build(child) for child in spec.sub_agents],
            **({"include_contents": spec.include_contents} if spec.include_contents else {}),
        )

    def _prompt_path(self, name: str) -> Path:
        return self._agents_dir / name / PROMPT_FILE

    def _build_tools(self, spec: AgentSpec) -> list[ToolEntry]:
        tools = []
        for tool_name in spec.tools:
            # An entry builds one tool, or a list (one MCP toolset per county).
            built = self._tool_registry[tool_name]()
            tools += built if isinstance(built, list) else [built]
        if spec.skills:
            skills = [load_skill_from_dir(self._skills_dir / skill) for skill in spec.skills]
            tools.append(SkillToolset(skills=skills))
        return tools

    @property
    def _skills_dir(self) -> Path:
        return self._agents_dir / "skills"

    def _check_files_and_names(self) -> None:
        errors = []
        for name, spec in self._catalog.agents.items():
            errors += self._spec_errors(name, spec)
        if errors:
            raise ValueError("agent config is invalid:\n- " + "\n- ".join(errors))

    def _spec_errors(self, name: str, spec: AgentSpec) -> list[str]:
        errors = []
        if not self._prompt_path(name).is_file():
            errors.append(f"{name}: {name}/{PROMPT_FILE} does not exist")
        errors += [
            f"{name}: unknown tool '{t}'" for t in spec.tools if t not in self._tool_registry
        ]
        errors += [
            f"{name}: skill folder skills/{s} has no SKILL.md"
            for s in spec.skills
            if not (self._skills_dir / s / "SKILL.md").is_file()
        ]
        if spec.output_schema and spec.output_schema not in SCHEMA_REGISTRY:
            errors.append(f"{name}: unknown output_schema '{spec.output_schema}'")
        return errors


def load_agent_catalog(agents_dir: Path) -> AgentCatalog:
    """Reads every `<agent>/agent.yaml` in `agents_dir`. The folder name is the agent name."""
    specs = {
        spec_file.parent.name: yaml.safe_load(spec_file.read_text(encoding="utf-8")) or {}
        for spec_file in sorted(agents_dir.glob(f"*/{SPEC_FILE}"))
    }
    return AgentCatalog.model_validate({"agents": specs})

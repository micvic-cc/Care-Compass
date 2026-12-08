"""Builds ADK agents from config/agents.yaml.

YAML and Markdown hold what each agent is: description, prompt, model, tools,
skills and output schema. `agent.py` holds how the agents connect. Every name in
the YAML is checked when it loads, so a typo fails at startup, not mid-conversation.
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


class AgentSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str = Field(min_length=1)
    prompt: Path
    model: str | None = None
    tools: list[str] = []
    skills: list[str] = []
    output_schema: str | None = None
    output_key: str | None = None
    include_contents: Literal["default", "none"] | None = None
    sub_agents: list[str] = []


class Defaults(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model: str


class AgentsConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    defaults: Defaults
    agents: dict[str, AgentSpec]

    @model_validator(mode="after")
    def check_references(self) -> "AgentsConfig":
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
        config: AgentsConfig,
        base_dir: Path,
        tool_registry: dict[str, Callable[[], ToolEntry]],
    ):
        self._config = config
        self._base_dir = base_dir
        self._tool_registry = tool_registry
        self._check_files_and_names()

    @property
    def config(self) -> AgentsConfig:
        return self._config

    def build(self, name: str) -> LlmAgent:
        spec = self._config.agents[name]
        return LlmAgent(
            name=name,
            description=spec.description,
            model=spec.model or self._config.defaults.model,
            instruction=self._read_prompt(spec),
            tools=self._build_tools(spec),
            output_schema=SCHEMA_REGISTRY[spec.output_schema] if spec.output_schema else None,
            output_key=spec.output_key,
            sub_agents=[self.build(child) for child in spec.sub_agents],
            **({"include_contents": spec.include_contents} if spec.include_contents else {}),
        )

    def _read_prompt(self, spec: AgentSpec) -> str:
        return (self._base_dir / spec.prompt).read_text(encoding="utf-8")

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
        return self._base_dir / "skills"

    def _check_files_and_names(self) -> None:
        errors = []
        for name, spec in self._config.agents.items():
            errors += self._spec_errors(name, spec)
        if errors:
            raise ValueError("agents.yaml is invalid:\n- " + "\n- ".join(errors))

    def _spec_errors(self, name: str, spec: AgentSpec) -> list[str]:
        errors = []
        if not (self._base_dir / spec.prompt).is_file():
            errors.append(f"{name}: prompt file {spec.prompt} does not exist")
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


def load_agents_config(path: Path) -> AgentsConfig:
    return AgentsConfig.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))

"""Placing agent package (formerly known as siting agent).

This module exposes the complete placing agent pipeline and aliases all components from
`agents.siting` to support the Placing Agent naming convention seamlessly.
"""

from ..siting import *  # noqa: F401, F403
from ..siting import audit, data, nodes, params, report, scoring, verify  # noqa: F401

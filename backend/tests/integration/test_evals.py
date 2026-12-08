"""Runs each eval set in tests/eval against the live model and BigQuery."""

from pathlib import Path

import pytest
from google.adk.evaluation.agent_evaluator import AgentEvaluator

EVAL_DIR = Path(__file__).parent.parent / "eval"
EVALSETS = ["fulton", "limits", "bronx"]


@pytest.mark.integration
@pytest.mark.parametrize("evalset", EVALSETS)
async def test_evalset_passes(evalset):
    await AgentEvaluator.evaluate(
        agent_module="agents",
        eval_dataset_file_path_or_dir=str(EVAL_DIR / f"{evalset}.evalset.json"),
        num_runs=1,
    )

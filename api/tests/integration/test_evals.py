"""Runs the eval set in tests/eval against the live model and BigQuery."""

from pathlib import Path

import pytest
from google.adk.evaluation.agent_evaluator import AgentEvaluator

EVAL_DIR = Path(__file__).parent.parent / "eval"


@pytest.mark.integration
async def test_smoke_evalset_passes():
    await AgentEvaluator.evaluate(
        agent_module="app",
        eval_dataset_file_path_or_dir=str(EVAL_DIR / "smoke.evalset.json"),
        num_runs=1,
    )

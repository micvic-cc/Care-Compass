"""Runs the eval sets in clinic_plan/evals against the live model and BigQuery."""

import pytest
from google.adk.evaluation.agent_evaluator import AgentEvaluator

from clinic_plan.settings import PACKAGE_DIR


@pytest.mark.integration
async def test_smoke_evalset_passes():
    await AgentEvaluator.evaluate(
        agent_module="clinic_plan",
        eval_dataset_file_path_or_dir=str(PACKAGE_DIR / "evals" / "smoke.evalset.json"),
        num_runs=1,
    )

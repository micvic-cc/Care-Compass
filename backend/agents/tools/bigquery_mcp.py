"""BigQuery toolset for ADK agents.

Executes read-only queries against Google Cloud BigQuery using Application Default Credentials
and the google-cloud-bigquery client for high reliability across all lab and Cloud Run environments.
"""

from __future__ import annotations

import json
from typing import Any

from google.adk.agents.readonly_context import ReadonlyContext
from google.adk.tools.base_tool import BaseTool
from google.adk.tools.base_toolset import BaseToolset
from google.adk.tools.function_tool import FunctionTool
from google.cloud import bigquery

from ..core.settings import AgentSettings


class BigQueryClientToolset(BaseToolset):
    """ADK Toolset providing BigQuery read-only capabilities."""

    def __init__(self, project_id: str, default_dataset: str = ""):
        super().__init__()
        self.project_id = project_id
        self.default_dataset = default_dataset
        self._client: bigquery.Client | None = None

    @property
    def client(self) -> bigquery.Client:
        if self._client is None:
            self._client = bigquery.Client(project=self.project_id)
        return self._client

    def execute_sql_readonly(self, query: str, projectId: str = "") -> str:
        """Runs a read-only SQL SELECT query in BigQuery and returns results as JSON.

        Args:
            query: The GoogleSQL SELECT statement to run.
            projectId: Optional project ID (defaults to project settings).

        Returns:
            JSON-formatted array of result row objects or an error message.
        """
        clean = query.strip()
        if not (clean.upper().startswith("SELECT") or clean.upper().startswith("WITH")):
            return json.dumps({"error": "Only SELECT or WITH queries are permitted."})

        try:
            job = self.client.query(clean)
            results = job.result()
            rows = [dict(row.items()) for row in results]
            return json.dumps(rows[:100], default=str)
        except Exception as e:
            return json.dumps({"error": f"BigQuery query failed: {e}"})

    def list_table_ids(self, datasetId: str = "", projectId: str = "") -> list[str]:
        """Lists table IDs in a BigQuery dataset.

        Args:
            datasetId: Dataset name (e.g., 'a4i_health_bronx', 'a4i_health_fulton').
            projectId: Optional project ID.

        Returns:
            List of table ID strings.
        """
        target_ds = datasetId or self.default_dataset
        if not target_ds:
            return ["Error: datasetId must be specified."]
        try:
            return [t.table_id for t in self.client.list_tables(target_ds)]
        except Exception as e:
            return [f"Error listing tables: {e}"]

    def list_dataset_ids(self, projectId: str = "") -> list[str]:
        """Lists dataset IDs available in the project.

        Args:
            projectId: Optional project ID.

        Returns:
            List of dataset ID strings.
        """
        try:
            return [d.dataset_id for d in self.client.list_datasets()]
        except Exception as e:
            return [f"Error listing datasets: {e}"]

    def get_table_info(self, datasetId: str, tableId: str, projectId: str = "") -> dict[str, Any]:
        """Gets table metadata including schema and row count.

        Args:
            datasetId: Dataset name.
            tableId: Table name.
            projectId: Optional project ID.

        Returns:
            Dictionary with table_id, num_rows, and schema.
        """
        try:
            table_ref = f"{self.project_id}.{datasetId}.{tableId}"
            table = self.client.get_table(table_ref)
            return {
                "table_id": table.table_id,
                "num_rows": table.num_rows,
                "schema": [{"name": f.name, "type": f.field_type} for f in table.schema],
            }
        except Exception as e:
            return {"error": f"Error getting table info: {e}"}

    async def get_tools(self, readonly_context: ReadonlyContext | None = None) -> list[BaseTool]:
        return [
            FunctionTool(self.execute_sql_readonly),
            FunctionTool(self.list_table_ids),
            FunctionTool(self.list_dataset_ids),
            FunctionTool(self.get_table_info),
        ]


def build_bigquery_toolset(settings: AgentSettings) -> BaseToolset:
    """Returns the BigQuery toolset configured with project settings."""
    return BigQueryClientToolset(
        project_id=settings.google_cloud_project,
        default_dataset=settings.bigquery_dataset,
    )

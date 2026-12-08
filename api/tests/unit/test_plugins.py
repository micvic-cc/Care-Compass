from types import SimpleNamespace

from app.app_utils.plugins import ToolCallBudgetPlugin


def tool(name: str = "execute_sql_readonly"):
    return SimpleNamespace(name=name)


def context(invocation_id: str = "inv-1", agent_name: str = "planner"):
    return SimpleNamespace(invocation_id=invocation_id, agent_name=agent_name)


async def call(plugin, name="execute_sql_readonly", invocation_id="inv-1"):
    return await plugin.before_tool_callback(
        tool=tool(name), tool_args={}, tool_context=context(invocation_id)
    )


async def test_calls_within_budget_are_allowed():
    plugin = ToolCallBudgetPlugin(max_calls_per_agent=2)

    results = [await call(plugin), await call(plugin)]

    assert results == [None, None]


async def test_call_over_budget_is_refused():
    plugin = ToolCallBudgetPlugin(max_calls_per_agent=1)
    await call(plugin)

    result = await call(plugin)

    assert "error" in result


async def test_structured_output_tool_is_never_refused():
    plugin = ToolCallBudgetPlugin(max_calls_per_agent=0)

    result = await call(plugin, name="set_model_response")

    assert result is None


async def test_failed_run_frees_its_budget():
    plugin = ToolCallBudgetPlugin(max_calls_per_agent=1)
    await call(plugin)

    await plugin.on_run_error_callback(
        invocation_context=SimpleNamespace(invocation_id="inv-1"), error=RuntimeError()
    )

    assert await call(plugin) is None

from clinic_plan.tools.need_score import score_tract_need


def test_need_score_rises_with_uninsured_share():
    low = score_tract_need(0.05, 0.1, 2.0)["score"]
    high = score_tract_need(0.40, 0.1, 2.0)["score"]

    assert high > low


def test_need_score_returns_an_error_for_a_percent_instead_of_a_fraction():
    result = score_tract_need(31, 0.1, 2.0)

    assert "error" in result

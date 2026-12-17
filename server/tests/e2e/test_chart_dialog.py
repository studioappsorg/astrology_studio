"""
AstrologyStudio ·
server/tests/e2e/test_chart_dialog.py

The chart dialog (1.47): the Saved / New / Derived tabs and the search always in view, each
chart's derived charts folded under an arrow, and a bin to delete a derived chart.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import pytest

from .conftest import Page

pytestmark = pytest.mark.e2e


def test_derived_charts_fold_away_and_can_be_deleted(page: Page) -> None:
    cid = page.chart_id()
    # Plenty of derived charts, so the list is longer than the dialog.
    for year in range(2010, 2026):
        page.api("POST", f"/charts/{cid}/derived", {"kind": "solar_return", "year": year})
    page.go(f"/charts/{cid}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    p.get_by_role("button", name="Add chart 2").click()
    dialog = p.locator(".modal")
    dialog.get_by_role("tab", name="Saved chart").wait_for()

    # Folded to start with: the charts, no derived charts.
    assert dialog.locator(".slot-list__derived").count() == 0
    arrow = dialog.get_by_role("button", name="Show the 16 derived charts of Jane Doe")
    assert arrow.get_attribute("aria-expanded") == "false"
    arrow.click()
    rows = dialog.locator(".slot-list__derived > li")
    assert rows.count() == 16
    assert rows.first.get_by_role("button", name="Delete Solar Return 2010").is_visible()

    # However far down the list, the tabs and search stay in view.
    dialog.locator(".modal__body").evaluate("b => { b.scrollTop = b.scrollHeight; }")
    p.wait_for_timeout(200)
    body = dialog.locator(".modal__body").bounding_box()
    for label in ("Saved chart", "New chart", "Derived chart"):
        tab = dialog.get_by_role("tab", name=label).bounding_box()
        assert body and tab and tab["y"] >= body["y"] - 1, label
    search = dialog.get_by_label("Search your charts").bounding_box()
    assert body and search and search["y"] >= body["y"] - 1

    # The bin asks first; Keep leaves it, Delete deletes it (from ephemeralREST too).
    rows.first.get_by_role("button", name="Delete Solar Return 2010").click()
    confirm = dialog.locator(".slot-list__confirm")
    confirm.get_by_role("button", name="Keep").click()
    assert rows.count() == 16
    rows.first.get_by_role("button", name="Delete Solar Return 2010").click()
    confirm.get_by_role("button", name="Delete").click()
    p.wait_for_function("() => document.querySelectorAll('.slot-list__derived > li').length === 15")
    listed = page.api("GET", "/charts")["data"]
    jane = next(c for c in listed if c["id"] == cid)
    names = " ".join(d["name"] for d in jane["derived"])
    assert len(jane["derived"]) == 15 and "Solar Return 2010" not in names

    # Searching for a derived chart opens its chart to show it.
    dialog.get_by_role("button", name="Hide the 15 derived charts of Jane Doe").click()
    assert dialog.locator(".slot-list__derived").count() == 0
    dialog.get_by_label("Search your charts").fill("return 2024")
    assert dialog.locator(".slot-list__derived > li").all_inner_texts() == ["Solar Return 2024"]
    assert page.errors == []

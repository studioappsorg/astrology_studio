"""
AstrologyStudio ·
server/tests/e2e/test_events_phone.py

The Events tab on a phone (1.49): the choices, then one panel of events under them, nothing
drawn over anything else, and every column of the list showing.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import pytest

from .conftest import Page

pytestmark = pytest.mark.e2e


def test_events_on_a_phone(page: Page) -> None:
    p = page.page
    p.set_viewport_size({"width": 390, "height": 844})
    page.go(f"/charts/{page.chart_id()}")
    p.get_by_role("tab", name="Events").first.click()
    button = p.get_by_role("button", name="List events")
    button.wait_for()
    # Before listing, the panel says what to do.
    assert p.locator(".events-col--right").get_by_text("Choose the dates and bodies").is_visible()
    button.click()
    p.locator(".events-col--right .events-table tbody tr").first.wait_for()

    # The results panel starts below the choices: nothing is underneath it.
    form = p.locator(".events-controls").bounding_box()
    panel = p.locator(".events-col--right").bounding_box()
    assert form and panel and panel["y"] >= form["y"] + form["height"]
    # Every column: when, the moving body, the aspect, the natal body.
    row = p.locator(".events-col--right .events-table tbody tr:not(.month-row)").first
    cells = row.locator("td")
    assert cells.count() == 4 and all(cells.nth(i).is_visible() for i in range(4))
    # The page buttons show, and nothing is wider than the phone.
    assert p.locator(".events-col--right .pager").is_visible()
    assert p.evaluate("() => document.documentElement.scrollWidth <= innerWidth")
    assert page.errors == []
    # The chart remembers its tab: leave it on the chart for the tests after this one.
    p.get_by_role("tab", name="Chart", exact=True).first.click()
    p.locator("svg.wheel").first.wait_for()
    p.wait_for_timeout(1000)  # the view is saved a moment after the change

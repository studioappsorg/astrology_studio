"""
AstrologyStudio ·
server/tests/e2e/test_ebertin.py

Browser tests of the Ebertin dial layout (1.51).

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import pytest

from .conftest import Page

pytestmark = pytest.mark.e2e

expect = pytest.importorskip("playwright.sync_api").expect


def test_the_ebertin_dial(page: Page) -> None:
    p = page.page
    page.go(f"/charts/{page.chart_id()}")
    p.get_by_label("Chart type").select_option("dial")
    p.locator("svg.dial").wait_for()
    p.get_by_label("Layout for the dial").select_option("dial:ebertin")
    dial = p.locator("svg.dial--ebertin")
    dial.locator(".dial__body").first.wait_for()
    # One chart: every body has a tick on the fixed scale and one on the turning dial.
    bodies = dial.locator(".dial__body")
    expect(dial.locator(".dial__body .ebertin__mark")).to_have_count(bodies.count() * 2)
    # The same ink for the symbols, the arrow and the rings, whatever the theme.
    inks = dial.evaluate(
        """svg => [...new Set([['.dial__glyph', 'fill'], ['.ebertin__wedge', 'fill'],
                ['.ebertin__ring', 'stroke']].map(([s, p]) => getComputedStyle(svg.querySelector(s))[p]))]"""
    )
    assert len(inks) == 1, inks
    # The arrow, the axis and the turning dial's numbers all move with the pointer.
    arrow = dial.locator(".ebertin__wedge").last
    before = arrow.get_attribute("d")
    box = dial.bounding_box()
    assert box
    p.mouse.click(box["x"] + box["width"] * 0.62, box["y"] + box["height"] / 2)
    expect(arrow).not_to_have_attribute("d", str(before))

    # A second chart goes beside the fixed scale, chart 1 beside the turning dial.
    p.get_by_role("button", name="Add chart 2").click()
    p.locator(".slot-list button", has_text="John Smith").first.click()
    dial.locator(".wheel__bodies--ring-1 .dial__body").first.wait_for()

    def reach(ring: int) -> list[float]:
        return dial.locator(f".wheel__bodies--ring-{ring} .dial__glyph").evaluate_all(  # type: ignore[no-any-return]
            "all => all.map(t => Math.hypot(t.x.baseVal[0].value - 300, t.y.baseVal[0].value - 300))"
        )

    assert max(reach(0)) < min(reach(1))


def test_cosmobiology_starts_with_ebertin(page: Page) -> None:
    """Until a dial layout is picked; then the picked one stays, whatever the school."""
    p = page.page
    page.api("PATCH", "/preferences/remembered", {"values": {"canvas-layout-dial": None}})
    page.api("PATCH", "/preferences/view", {"display": {"school": "cosmobiology"}})
    chart = f"/charts/{page.chart_id()}"
    page.go(chart)
    p.locator("svg.dial--ebertin").wait_for()
    layout = p.get_by_label("Layout for the dial")
    expect(layout).to_have_value("dial:ebertin")
    layout.select_option("dial:default")
    p.locator("svg.dial:not(.dial--ebertin)").wait_for()
    p.wait_for_timeout(1500)  # choices are saved a moment later
    page.go(chart)
    p.locator("svg.dial:not(.dial--ebertin)").wait_for()
    # Other schools start with the standard dial.
    page.api("DELETE", f"/preferences/chart-views/{page.chart_id()}")
    page.api("PATCH", "/preferences/remembered", {"values": {"canvas-layout-dial": None}})
    page.api("PATCH", "/preferences/view", {"display": {"school": "self"}})
    page.go(chart)
    p.get_by_label("Chart type").select_option("dial")
    expect(layout).to_have_value("dial:default")

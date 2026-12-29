"""
AstrologyStudio ·
server/tests/e2e/test_designs.py

Browser tests of the chart designs (1.50): the built-in themes that draw the wheel and dial their
own way.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import pytest

from .conftest import Page

pytestmark = pytest.mark.e2e

expect = pytest.importorskip("playwright.sync_api").expect


@pytest.mark.parametrize("design", ["refined", "bold", "open", "instrument"])
def test_each_design_draws_every_chart_type(page: Page, design: str) -> None:
    p = page.page
    page.api("PATCH", "/preferences/appearance", {"theme": design})
    page.api("PATCH", "/preferences/remembered", {"values": {"canvas-layout-wheel": "wheel:default"}})
    page.go(f"/charts/{page.chart_id()}")
    wheel = p.locator(f"svg.wheel--{design}:not(.dial)")
    wheel.wait_for()
    # The angles are named outside the wheel, not on badges, and all twelve houses are numbered.
    assert sorted(wheel.locator(".wheel__angle-name").all_text_contents()) == ["AC", "DC", "IC", "MC"]
    expect(wheel.locator(".wheel__axis-dot")).to_have_count(0)
    expect(wheel.locator(".wheel__house-number")).to_have_count(12)
    # Everything drawn is inside the picture.
    assert wheel.evaluate(
        """svg => { const b = svg.getBBox();
            return b.x >= 0 && b.y >= 0 && b.x + b.width <= 600 && b.y + b.height <= 600; }"""
    )
    # Open's Default layout gives degrees alone; its Teaching layout, and the others, minutes too.
    minutes = wheel.locator(".wheel__body .wheel__minutes")
    assert (minutes.count() == 0) == (design == "open")
    p.get_by_label("Layout for the chart wheel").select_option("wheel:teaching")
    minutes.first.wait_for()
    p.get_by_label("Chart type").select_option("hellenistic")
    wheel.wait_for()
    p.get_by_label("Chart type").select_option("dial")
    p.locator(f"svg.dial.wheel--{design} .dial__body").first.wait_for()
    page.api("PATCH", "/preferences/remembered", {"values": {"canvas-layout-wheel": "wheel:default"}})


def test_the_gallery_shows_every_built_in_theme(page: Page) -> None:
    page.go("/view")
    p = page.page
    p.get_by_role("tab", name="Themes").click()
    p.locator(".theme-card", has_text="Studio").wait_for()
    names = p.locator(".theme-card__name strong").all_text_contents()
    if "Instrument" not in names:  # wider fonts leave room for fewer cards on a page
        p.get_by_role("button", name="Next").click()
        p.locator(".theme-card", has_text="Instrument").wait_for()
        names += p.locator(".theme-card__name strong").all_text_contents()
    assert {"Studio", "Parchment", "Refined", "Bold band", "Open", "Instrument"} <= set(names)
    # A copy of a design is drawn like it.
    if not p.locator(".theme-card", has_text="Bold band").count():
        p.get_by_role("button", name="Back").click()
    p.locator(".theme-card", has_text="Bold band").get_by_role("button", name="Duplicate").click()
    p.wait_for_url("**/view/themes/**")
    p.locator(".editor__preview svg.wheel--bold").first.wait_for()
    page.api("DELETE", f"/preferences/themes/{p.url.rsplit('/', 1)[1]}")

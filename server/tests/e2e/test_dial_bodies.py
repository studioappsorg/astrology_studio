"""
AstrologyStudio ·
server/tests/e2e/test_dial_bodies.py

The dial, chart by chart (1.46): Geocentric and Heliocentric tabs in the panel, and an eye
column to leave bodies off the dial and out of its midpoints.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import os
from typing import Any

import pytest

from .conftest import Page

pytestmark = pytest.mark.e2e

SHOTS = os.environ.get("ASTRO_SHOTS")


def shot(p: Any, name: str) -> None:
    if SHOTS:
        p.screenshot(path=f"{SHOTS}/{name}.png")


def bodies(p: Any) -> int:
    return int(p.locator("svg.dial .dial__body").count())


def test_dial_geocentric_heliocentric_and_eye_column(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    p.get_by_label("Chart type").select_option("dial")
    p.locator("svg.dial").wait_for()
    panel = p.locator(".slot-positions-block")
    tabs = panel.get_by_role("tablist", name="Geocentric or heliocentric")
    assert tabs.get_by_role("tab").all_inner_texts() == ["Geocentric", "Heliocentric"]
    assert panel.get_by_role("tab", name="Houses").count() == 0
    # The eye column: a heading with an eye, a box per body, all ticked to start with.
    assert panel.locator("th.eye-col svg.eye-icon").count() == 1
    boxes = panel.locator("td.eye-col input[type=checkbox]")
    assert boxes.count() == bodies(p) > 5
    shot(p, "1-geocentric")

    # Unticked: off the dial, greyed in the list; ticked again: back.
    before = bodies(p)
    panel.get_by_label("Show Moon on the dial").uncheck()
    p.wait_for_function(f"() => document.querySelectorAll('svg.dial .dial__body').length === {before - 1}")
    assert "is-off" in (panel.locator("tr.is-off").first.get_attribute("class") or "")
    panel.get_by_label("Show Moon on the dial").check()
    p.wait_for_function(f"() => document.querySelectorAll('svg.dial .dial__body').length === {before}")

    # Heliocentric: the Sun's place taken by the Earth, no Moon, and its own boxes.
    tabs.get_by_role("tab", name="Heliocentric").click()
    panel.get_by_label("Show Earth on the dial").wait_for()
    assert panel.get_by_label("Show Moon on the dial").count() == 0
    assert panel.locator("td.eye-col input").count() == bodies(p)
    panel.get_by_label("Show Mars on the dial").uncheck()
    p.wait_for_function(
        "() => document.querySelectorAll('svg.dial .dial__body').length"
        " === document.querySelectorAll('.slot-positions td.eye-col input:checked').length"
    )
    shot(p, "2-heliocentric-mars-off")

    # Geocentric again: Mars is still shown there (each centre has its own list).
    tabs.get_by_role("tab", name="Geocentric").click()
    assert panel.get_by_label("Show Mars on the dial").is_checked()

    # Kept with the view.
    p.wait_for_timeout(1000)  # views are saved a moment after each change
    p.reload()
    p.locator("svg.dial").wait_for()
    tabs = p.locator(".slot-positions-block").get_by_role("tablist", name="Geocentric or heliocentric")
    tabs.get_by_role("tab", name="Heliocentric").wait_for()
    assert tabs.get_by_role("tab", name="Geocentric").get_attribute("aria-selected") == "true"
    tabs.get_by_role("tab", name="Heliocentric").click()
    assert not p.locator(".slot-positions-block").get_by_label("Show Mars on the dial").is_checked()
    assert page.errors == []

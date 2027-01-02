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

import re
from typing import Any

import pytest

from .conftest import Page

pytestmark = pytest.mark.e2e

expect = pytest.importorskip("playwright.sync_api").expect


@pytest.mark.parametrize("design", ["refined", "bold", "open", "instrument"])
def test_each_design_draws_every_chart_type(page: Page, design: str) -> None:
    p = page.page
    page.api("PATCH", "/preferences/appearance", {"theme": design})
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


def test_the_gallery_shows_every_built_in_theme(page: Page) -> None:
    page.go("/view")
    p = page.page
    p.get_by_role("tab", name="Themes").click()
    p.locator(".theme-card", has_text="Refined").wait_for()
    names = p.locator(".theme-card__name strong").all_text_contents()
    if "High contrast" not in names:  # wider fonts leave room for fewer cards on a page
        p.get_by_role("button", name="Next").click()
        p.locator(".theme-card", has_text="High contrast").wait_for()
        names += p.locator(".theme-card__name strong").all_text_contents()
    assert {"Refined", "Bold band", "Open", "Instrument", "Classic", "Monochrome", "High contrast"} <= set(
        names
    )
    assert not {"Studio", "Parchment"} & set(names)
    # A copy of a design is drawn like it.
    if not p.locator(".theme-card", has_text="Bold band").count():
        p.get_by_role("button", name="Back").click()
    p.locator(".theme-card", has_text="Bold band").get_by_role("button", name="Duplicate").click()
    p.wait_for_url("**/view/themes/**")
    p.locator(".editor__preview svg.wheel--bold").first.wait_for()
    page.api("DELETE", f"/preferences/themes/{p.url.rsplit('/', 1)[1]}")


RETRO = ("mercury", "venus", "jupiter", "saturn", "uranus", "neptune", "pluto", "chiron")


def _turn_retrograde(route: Any) -> None:
    """The stand-in's bodies are all direct: turn most of them round."""
    response = route.fetch()

    def turn(value: Any) -> None:
        for key, item in value.items() if isinstance(value, dict) else enumerate(value):
            if key in RETRO and isinstance(item, dict) and "retro" in item:
                item["retro"] = True
            if isinstance(item, dict | list):
                turn(item)

    try:
        body = response.json()
    except ValueError:
        route.fulfill(response=response)
        return
    turn(body)
    route.fulfill(response=response, json=body)


SIZES = """svg => Object.fromEntries(
    ['.wheel__sign-glyph', '.wheel__body .wheel__glyph:not(.wheel__glyph--angle)']
    .map(s => [s, [...new Set([...svg.querySelectorAll(s)]
        .map(e => parseFloat(getComputedStyle(e).fontSize).toFixed(1)))]]))"""

# Each mark's distance from its own symbol and from the nearest other one, and whether it's on a label.
MARKS = """svg => {
    const at = t => [t.x.baseVal[0].value, t.y.baseVal[0].value];
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const symbols = [...svg.querySelectorAll('.wheel__body .wheel__glyph')];
    const labels = [...svg.querySelectorAll('.wheel__body .wheel__degree')].map(t => t.getBBox());
    return [...svg.querySelectorAll('.wheel__body .wheel__retro')].map(m => {
        const own = m.parentNode.querySelector('.wheel__glyph');
        const [x, y] = at(m);
        return { text: m.textContent, own: far([x, y], at(own)),
                 other: Math.min(...symbols.filter(s => s !== own).map(s => far([x, y], at(s)))),
                 covered: labels.some(b => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height) };
    });
}"""


def test_symbols_and_retrograde_marks_are_the_same_in_every_theme(page: Page) -> None:
    """One size of symbol whatever the theme, set in My View; and each retrograde mark beside its
    own body, with one chart or two, as the symbol or the letter chosen in My View."""
    p = page.page
    p.route("**/api/v1/charts**", _turn_retrograde)
    chart = f"/charts/{page.chart_id()}"
    page.go(chart)
    p.get_by_role("button", name="Add chart 2").click()
    p.locator(".slot-list button", has_text="John Smith").first.click()
    p.locator(".wheel__bodies--ring-1 .wheel__body").first.wait_for()
    p.wait_for_timeout(1500)  # choices are saved a moment later
    seen = {}
    for size, mark in (("medium", "symbol"), ("large", "letter")):
        for theme in ("classic", "refined", "bold", "open", "instrument"):
            look = {"theme": theme, "glyph_size": size, "retro": mark}
            page.api("PATCH", "/preferences/appearance", look)
            page.go(chart)
            p.locator(".wheel__bodies--ring-1 .wheel__retro").first.wait_for()
            wheel = p.locator("svg.wheel:not(.dial)")
            seen.setdefault(size, []).append(wheel.evaluate(SIZES))
            marks = wheel.evaluate(MARKS)
            assert len(marks) >= 10
            for m in marks:
                assert m["text"] == ("R" if mark == "letter" else "℞")
                assert m["own"] < m["other"] and not m["covered"], (theme, size, m)
    assert all(s == seen["medium"][0] for s in seen["medium"])
    assert all(s == seen["large"][0] for s in seen["large"]) and seen["large"][0] != seen["medium"][0]
    page.api("PATCH", "/preferences/appearance", {"glyph_size": "medium", "retro": "symbol"})


def test_the_retrograde_choice_shows_at_once(page: Page) -> None:
    """In the theme samples, as soon as it's picked (they used to be one change behind)."""
    p = page.page
    page.go("/view")
    p.get_by_role("tab", name="Display").click()
    p.locator("#display-symbols ~ fieldset input[name=retro]").nth(1).check()
    p.get_by_role("tab", name="Themes").click()
    marks = p.locator(".theme-card .wheel__body .wheel__retro")
    marks.first.wait_for()
    assert set(marks.all_text_contents()) == {"R"}
    page.api("PATCH", "/preferences/appearance", {"retro": "symbol"})


@pytest.mark.parametrize("width", [768, 820, 1024])
def test_the_title_bar_fits_a_tablet(page: Page, width: int) -> None:
    p = page.page
    p.set_viewport_size({"width": width, "height": 1100})
    page.api("PATCH", "/preferences/remembered", {"values": {"dial-sizes": [90, 360]}})
    page.go(f"/charts/{page.chart_id()}")
    p.get_by_label("Chart type").select_option("dial")
    p.locator("svg.dial").wait_for()
    past = p.evaluate(
        """() => [...document.querySelectorAll('.title-bar, .title-bar *')]
            .filter(e => e.getBoundingClientRect().right > innerWidth + 1).length"""
    )
    assert past == 0
    expect(p.locator(".title-bar__account button").first).to_be_in_viewport()


def _saved_svg(p: Any) -> str:
    with p.expect_download() as download:
        p.get_by_role("button", name="SVG", exact=True).click()
    return open(download.value.path(), encoding="utf-8").read()


def test_saved_pictures_are_the_canvas(page: Page) -> None:
    """A saved picture is the wheel or dial on the canvas, drawn as My View has it, with the chart
    cards' details in the top corners and the branding in the bottom right."""
    p = page.page
    p.route("**/api/v1/charts**", _turn_retrograde)
    before = page.api("GET", "/preferences/appearance")["appearance"]
    page.api("PATCH", "/preferences/appearance", {"theme": "instrument", "retro": "letter"})
    page.go(f"/charts/{page.chart_id()}")
    p.get_by_label("Chart type").select_option("wheel")
    p.locator("svg.wheel:not(.dial) .wheel__retro").first.wait_for()
    svg = _saved_svg(p)
    card = p.locator(".slot").first
    for line in (".slot__name", ".slot__line >> nth=0", ".slot__place"):
        assert f">{card.locator(line).inner_text()}</tspan>" in svg
    assert ">R</text>" in svg and "℞" not in svg
    assert ">AstrologyStudio</text>" in svg  # no logo: the name stands in for it

    p.get_by_label("Chart type").select_option("dial")
    p.locator("svg.dial").wait_for()
    dial = _saved_svg(p)
    assert ">45°</text>" in dial and ">R</text>" not in dial

    # On white, the theme's light version, even from a dark screen.
    page.api("PATCH", "/preferences/appearance", {"export_bg": "white"})
    p.reload()
    p.locator("svg.dial").wait_for()
    p.evaluate("document.documentElement.dataset.theme = 'dark'")
    white = _saved_svg(p)
    assert p.evaluate("document.documentElement.dataset.theme") == "dark"
    assert 'fill="rgb(255, 255, 255)"' in white and 'fill="#1f2733"' in white
    p.evaluate("document.documentElement.dataset.theme = 'light'")
    light = _saved_svg(p)
    assert white == light
    page.api("PATCH", "/preferences/appearance", {k: before[k] for k in ("theme", "retro", "export_bg")})


def test_degrees_and_dates_follow_my_view_on_the_canvas(page: Page) -> None:
    """The chart cards and the wheel's positions, which used to have formats of their own."""
    p = page.page
    look = {"date_format": "text", "time_format": "12", "degrees": "decimal"}
    page.api("PATCH", "/preferences/appearance", look)
    page.go(f"/charts/{page.chart_id()}")
    p.get_by_label("Chart type").select_option("wheel")
    p.locator("svg.wheel:not(.dial) .wheel__degree").first.wait_for()
    expect(p.locator(".slot").first).to_contain_text("12 Jun 1985 · 2:30 pm")
    degrees = p.locator("svg.wheel:not(.dial) .wheel__body .wheel__degree").all_text_contents()
    assert degrees and all(re.fullmatch(r"\d\d\.\d\d°", d) for d in degrees), degrees
    svg = _saved_svg(p)
    assert ">12 Jun 1985 · 2:30 pm</tspan>" in svg and f">{degrees[0]}</text>" in svg
    default = {"date_format": "ymd", "time_format": "24", "degrees": "dm"}
    page.api("PATCH", "/preferences/appearance", default)

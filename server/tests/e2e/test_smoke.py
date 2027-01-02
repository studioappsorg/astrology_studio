"""
AstrologyStudio ·
server/tests/e2e/test_smoke.py

The main paths through the app, in a real browser.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import math
import re
from typing import Any

import pytest

from .conftest import JANE, Page

# Playwright's checks retry until they pass (up to 5 s), so they wait for the app to catch up
# instead of reading a value the moment before it changes. Skipped without Playwright.
expect = pytest.importorskip("playwright.sync_api").expect

pytestmark = pytest.mark.e2e


def report(p: Any, name: str) -> None:
    """Open one of the report tabs across the top of the chart screen."""
    p.get_by_role("tablist", name="Reports").get_by_role("tab", name=name, exact=True).click()


def test_chart_screen(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    assert p.locator(".wheel__body").count() >= 10
    assert p.get_by_text("Chart 1 Positions", exact=False).count() >= 1
    # The panel holds the charts and positions only; aspects are a report tab.
    assert p.locator(".workspace__panel .aspect-grid, .workspace__panel .midpoint-panel").count() == 0
    report(p, "Aspects")
    p.locator(".workspace__report .aspect-grid").wait_for()
    assert p.locator(".aspect-list tbody tr").count() >= 5
    report(p, "Chart")
    p.locator("svg.wheel").first.wait_for()


def test_chart_types_and_the_dial_pointer(page: Page) -> None:
    page.api("PATCH", "/preferences/appearance", {"text_size": 115})
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.get_by_label("Chart type").select_option("hellenistic")
    p.locator(".wheel__body").first.wait_for()
    report(p, "Hellenistic")
    p.locator(".sect-line").wait_for()
    p.locator(".slot-positions__detail").first.wait_for()  # lords and dignities under each body
    assert p.locator(".slot-positions-block thead th").all_inner_texts() == ["BODY", "LONG.", "HOUSE"]
    # The two cards are the same width and fill the report.
    widths = p.locator(".report__columns--split > .report__card").evaluate_all(
        "cards => cards.map(c => c.getBoundingClientRect().width)"
    )
    assert len(widths) == 2 and abs(widths[0] - widths[1]) < 1
    report(p, "Chart")
    p.get_by_label("Chart type").select_option("dial")
    dial = p.locator("svg.dial")
    dial.wait_for()
    # Measure once the screen has settled (the panel fills in after the dial appears).
    p.wait_for_function(
        """() => new Promise((done) => {
            const at = () => JSON.stringify(document.querySelector('svg.dial').getBoundingClientRect());
            const first = at();
            setTimeout(() => done(at() === first), 300);
        })"""
    )
    box = dial.bounding_box()
    assert box is not None
    # Click at three o'clock: on a dial running anticlockwise from the top, that's 270° round.
    p.mouse.click(box["x"] + box["width"] * 0.93, box["y"] + box["height"] / 2)
    line = p.locator(".dial__pointer line")
    x2, y2 = float(line.get_attribute("x2") or 0), float(line.get_attribute("y2") or 0)
    angle = math.degrees(math.atan2(-(x2 - 300), -(y2 - 300))) % 360
    assert abs(angle - 270) < 2, angle  # pointer lands where clicked, even with larger text
    # Dragging the pointer redraws only the dial, nothing around it (that made the screen flicker),
    # and the pointer stays where it was let go.
    outside = p.evaluate("""async () => {
        const svg = document.querySelector('svg.dial'); const r = svg.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        let outside = 0;
        new MutationObserver(ms => { for (const m of ms) if (!svg.contains(m.target)) outside++; })
            .observe(document.body, {subtree: true, childList: true, attributes: true, characterData: true});
        const ev = (type, a) => svg.dispatchEvent(new PointerEvent(type, {bubbles: true, pointerId: 1,
            clientX: cx + 200 * Math.cos(a), clientY: cy - 200 * Math.sin(a), button: 0}));
        ev('pointerdown', 0);
        for (let i = 1; i < 20; i++) {
            ev('pointermove', i * 0.05);
            await new Promise(f => requestAnimationFrame(f));
        }
        return outside;
    }""")
    assert outside == 0, outside


def test_theme_editor(page: Page) -> None:
    page.go("/view")
    p = page.page
    p.get_by_role("tab", name="Themes").click()
    p.locator(".theme-card", has_text="Monochrome").get_by_role("button", name="Duplicate").click()
    p.wait_for_url(re.compile(r"/view/themes/"))
    # The chart area, wheel and dial follow the light or dark background: no colours of their own.
    expect(p.get_by_label("Canvas background (hex)")).to_have_count(0)
    expect(p.get_by_label("Dial background (hex)")).to_have_count(0)
    p.get_by_label("Lines (hex)", exact=True).fill("#2d3b2f")
    p.get_by_role("button", name="Save").click()
    p.wait_for_url("**/view")
    # Your own themes come last: on the next page where the fonts leave room for fewer cards.
    p.locator(".theme-card", has_text="Refined").wait_for()
    copy = p.locator(".theme-card", has_text="Monochrome copy")
    if not copy.count():
        p.get_by_role("button", name="Next").click()
    copy.get_by_role("button", name="Use").click()
    p.locator(".theme-card.is-active", has_text="Monochrome copy").wait_for()
    page.go(f"/charts/{page.chart_id()}")
    stage = p.locator(".workspace__stage")
    stage.wait_for()
    assert (
        p.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--t-line').trim()")
        == "#2d3b2f"
    )
    # As drawn: the app's light background, behind the chart and inside the wheel.
    pixel = """e => { const c = document.createElement('canvas').getContext('2d');
        c.fillStyle = getComputedStyle(e)[e instanceof SVGElement ? 'fill' : 'backgroundColor'];
        c.fillRect(0, 0, 1, 1);
        return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); }"""
    ui_bg = p.evaluate("""() => { const c = document.createElement('canvas').getContext('2d');
        c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ui-bg').trim();
        c.fillRect(0, 0, 1, 1);
        return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); }""")
    assert stage.evaluate(pixel) == ui_bg
    assert p.locator(".wheel__bg").first.evaluate(pixel) == ui_bg
    assert p.get_by_label("Background brightness").count() == 0


def test_presets(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.get_by_label("Chart type").select_option("dial")
    p.locator("svg.dial").wait_for()
    preset = p.get_by_label("Preset", exact=True)
    preset.select_option("__new")
    p.get_by_label("Name").fill("Dial work")
    p.get_by_role("button", name="Save preset").click()
    p.locator(".preset-notice").wait_for()
    p.get_by_label("Chart type").select_option("wheel")
    p.locator("svg.wheel:not(.dial)").wait_for()
    assert "(changed)" in preset.evaluate("s => s.options[s.selectedIndex].text")
    chosen = preset.evaluate("s => [...s.options].find(o => o.text.startsWith('Dial work')).value")
    preset.select_option(chosen)
    p.locator("svg.dial").wait_for()
    expect(p.get_by_label("Chart type")).to_have_value("dial")


def test_harmonic_chart(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.get_by_role("button", name="Add chart 2").click()
    p.get_by_role("tab", name="Derived chart").click()
    p.locator("select[id$=-kind]").select_option("harmonic")
    p.get_by_role("button", name="H7").click()
    p.get_by_role("button", name="Show").click()
    p.get_by_text("Harmonic 7: Jane Doe").first.wait_for()
    assert p.locator(".wheel__bodies--ring-1 .wheel__body").count() >= 10


def test_export_png(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    with p.expect_download() as download:
        p.get_by_role("button", name="PNG").click()
    assert download.value.suggested_filename.endswith(".png")


def test_downloading_data_and_deleting_an_account(page: Page, browser: object) -> None:
    from .conftest import PASSWORD

    page.api("POST", "/users", {"name": "Bea", "email": "bea@example.com", "password": PASSWORD})
    context = browser.new_context(viewport={"width": 1280, "height": 860}, accept_downloads=True)  # type: ignore[attr-defined]
    p = context.new_page()
    p.goto(page.base + "/")
    p.get_by_label("Email").fill("bea@example.com")
    p.get_by_label("Password").fill(PASSWORD)
    p.get_by_role("button", name="Log in").click()
    p.wait_for_url("**/charts")
    bea = Page(p, page.base)
    bea.api("PUT", "/account/ephemeral-key", {"api_key": "eph_test_key_123456"})
    # (The stand-in ephemeralREST has one chart list for every key, so Bea sees Jane: no welcome here.)
    bea.go("/account")
    p.get_by_role("tab", name="Your data").click()
    with p.expect_download() as download:
        p.get_by_role("link", name="Download my data").click()
    assert download.value.suggested_filename.endswith(".json")
    p.on("dialog", lambda d: d.accept())
    p.get_by_role("tab", name="Delete account").click()
    p.get_by_label("Your password, to confirm").fill(PASSWORD)
    p.get_by_role("button", name="Delete my account").click()
    p.get_by_text("Your account has been deleted.").wait_for()
    context.close()


def test_phone_width(page: Page) -> None:
    """At phone width nothing runs off the side, and the chart comes first."""
    p = page.page
    p.set_viewport_size({"width": 390, "height": 844})
    page.go(f"/charts/{page.chart_id()}")
    wheel = p.locator("svg.wheel").first
    wheel.wait_for()
    box = wheel.bounding_box()
    tabs = p.get_by_role("tablist", name="Reports").bounding_box()
    assert box is not None and tabs is not None
    assert box["width"] > 300 and box["y"] > tabs["y"]  # wheel full width, under the report tabs
    assert p.evaluate("document.documentElement.scrollWidth") <= 390
    report(p, "Aspects")
    p.locator(".aspect-grid").wait_for()
    assert p.evaluate("document.documentElement.scrollWidth") <= 390
    for path in ("/view", "/account", "/charts"):
        page.go(path)
        assert p.evaluate("document.documentElement.scrollWidth") <= 390, path


def test_composite_and_davison(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    for kind, name in (
        ("composite", "Jane Doe and John Smith: composite"),
        ("davison", "Jane Doe and John Smith: Davison"),
    ):
        p.get_by_role("button", name="Change", exact=True).first.click()
        p.get_by_role("tab", name="Derived chart").click()
        p.locator("select[id$=-kind]").select_option(kind)
        p.locator("select[id$=-other]").select_option(label="John Smith")
        p.get_by_role("button", name="Show").click()
        p.get_by_text(name).first.wait_for()
        assert p.locator(".wheel__body").count() >= 10
    # Both are kept under the From chart: they're in the Change dialog's list of saved charts.
    p.get_by_role("button", name="Change", exact=True).first.click()
    # Folded under the chart's arrow (1.47).
    p.get_by_role("dialog").get_by_role(
        "button", name=re.compile(r"^Show the \d+ derived charts? of Jane Doe$")
    ).click()
    saved = p.get_by_role("dialog").locator(".slot-list__derived")
    for name in ("composite", "Davison"):
        saved.get_by_role("button", name=re.compile(name)).first.wait_for()
    p.keyboard.press("Escape")
    listed = page.api("GET", "/charts")["data"]
    jane = next(c for c in listed if c["id"] == page.chart_id())
    for d in jane["derived"]:
        if "~" in d["id"]:
            page.api("DELETE", f"/charts/{d['id']}")


def test_midpoint_sort_and_search(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.get_by_label("Chart type").select_option("dial")
    p.locator("svg.dial").wait_for()
    # The positions have headings, and no house column on a dial: the eye column instead (1.46).
    heads = p.locator(".slot-positions-block thead th")
    assert heads.all_inner_texts() == ["BODY", "LONG.", "SHOWN ON THE DIAL"]
    report(p, "Midpoints")
    p.locator(".mp-tree").first.wait_for()
    assert p.get_by_role("tab", name="On the pointer").count() == 0
    p.get_by_role("tab", name="Midpoint sort").click()
    rows = p.locator(".midpoint-panel .sort-table tbody tr")
    # A page at a time, as many as fit: nothing in the report area scrolls.
    pager = p.locator(".midpoint-panel .pager")
    total = int(re.findall(r"\d+", pager.locator(".pager__total").inner_text())[0])
    assert total > 40 and 3 <= rows.count() < total
    # The list and its page buttons end inside the report area, without scrolling to them.
    assert p.evaluate(
        "(() => { const r = document.querySelector('.workspace__report').getBoundingClientRect();"
        " const pager = document.querySelector('.midpoint-panel .pager');"
        " return pager.getBoundingClientRect().bottom <= r.bottom; })()"
    )
    # It opens at the page with the pointer on it; from the start it's in order round the dial.
    assert p.locator(".midpoint-panel tr.is-focus").count() == 1
    pager.locator("select").select_option("0")

    def degrees() -> list[tuple[int, ...]]:
        texts = rows.locator("td:first-child").all_inner_texts()
        return [tuple(int(x) for x in re.findall(r"\d+", t)) for t in texts]

    dials = degrees()
    assert dials == sorted(dials)
    # The next page carries on round the dial; clicking a row there moves the pointer to it, and
    # the page stays with it.
    pager.get_by_role("button", name=re.compile("^Next")).click()
    assert degrees()[0] >= dials[-1]
    rows.nth(1).click()
    p.wait_for_function(
        "() => document.querySelectorAll('.midpoint-panel .sort-table tbody tr')[1]"
        ".classList.contains('is-focus')"
    )  # the pointer moved there
    assert pager.locator("select").input_value() == "1"
    # Closest to exact: midpoints on a factor, tightest first.
    p.get_by_role("button", name="Closest to exact").click()
    orbs = rows.locator("td.num").all_inner_texts()
    assert orbs and orbs == sorted(orbs, key=lambda t: tuple(int(x) for x in re.findall(r"\d+", t)))
    assert all("=" in r for r in rows.all_inner_texts())
    p.get_by_role("button", name="Round the dial").click()
    p.get_by_role("tab", name="Search").click()
    p.get_by_label("Degree to search").fill("12°30' Leo")
    p.get_by_role("button", name=re.compile("Put the pointer on")).wait_for()
    # The pointer stays where the report put it when you go back to the dial.
    report(p, "Chart")
    p.locator("svg.dial").wait_for()


def test_aspects_between_two_charts(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    p.get_by_role("button", name="Add chart 2").click()
    p.locator(".slot-list button", has_text="John Smith").first.click()
    p.locator(".wheel__bodies--ring-1 .wheel__body").first.wait_for()
    # A bi-wheel leaves its centre empty: no aspect lines, chart 2's bodies round chart 1's.
    assert p.locator("svg.wheel .wheel__aspect").count() == 0
    report(p, "Aspects")
    p.get_by_role("button", name="Between 1 and 2").click()
    p.get_by_text("Aspects between charts 1 and 2").first.wait_for()
    assert p.locator(".aspect-grid").count() == 1
    # The chart still draws no aspects, not even those between the charts.
    report(p, "Chart")
    p.locator(".wheel__bodies--ring-1 .wheel__body").first.wait_for()
    assert p.locator("svg.wheel .wheel__aspect").count() == 0
    # Two charts at most: chart 1 left of the chart and chart 2 right, on the canvas; the panel
    # holds positions only.
    assert p.locator(".workspace__dock .slot").count() == 2
    assert p.locator(".workspace__panel .slot").count() == 0
    # Clearing chart 2 goes back to one chart, with the offer to add it again.
    p.get_by_role("button", name="Clear chart 2", exact=True).click()
    p.get_by_role("button", name="Add chart 2").wait_for()


def test_natal_inside_on_the_dial(page: Page) -> None:
    """Chart 1 (the natal chart) is the inner ring on the dial, as on the bi-wheel; chart 2 outside."""
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    p.get_by_role("button", name="Add chart 2").click()
    p.locator(".slot-list button", has_text="John Smith").first.click()
    p.locator(".wheel__bodies--ring-1 .wheel__body").first.wait_for()
    p.get_by_label("Chart type").select_option("dial")
    p.locator("svg.dial").wait_for()

    def reach(ring: int) -> float:
        return float(
            p.locator(f"svg.dial .wheel__bodies--ring-{ring}").evaluate(
                """g => Math.max(...[...g.querySelectorAll('circle')].map(
                    c => Math.hypot(c.cx.baseVal.value - 300, c.cy.baseVal.value - 300)))"""
            )
        )

    assert reach(0) < reach(1)  # chart 1's dots sit inside chart 2's


def test_events_report(page: Page) -> None:
    p = page.page
    page.go(f"/charts/{page.chart_id()}/events")  # the old address opens the chart screen's Events tab
    p.get_by_role("button", name="List events").click()
    p.locator(".events-table tbody tr").first.wait_for()
    assert p.locator(".events-table .month-row").count() >= 1
    # Choose the bodies: Saturn alone, to the Sun alone.
    moving = p.get_by_role("group", name="Transiting")
    natal = p.get_by_role("group", name="To natal")
    expect(moving.get_by_role("button", name="Moon")).to_have_attribute("aria-pressed", "false")
    moving.get_by_role("button", name="None").click()
    assert p.get_by_role("button", name="List events").is_disabled()
    moving.get_by_role("button", name="Saturn").click()
    natal.get_by_role("button", name="None").click()
    natal.get_by_role("button", name="Sun").click()
    natal.get_by_role("button", name="Ascendant").click()
    p.get_by_role("textbox", name="To", exact=True).fill(
        f"{int(p.get_by_label('From').input_value()[:4]) + 2}-01-01"
    )
    p.get_by_role("button", name="List events").click()
    p.locator(".events-table tbody tr").first.wait_for()
    titles = p.locator(".events-table tbody tr:not(.month-row)").evaluate_all("rs => rs.map(r => r.title)")
    assert titles
    for t in titles:
        assert t.startswith("t Saturn") and (" natal Sun," in t or " natal Ascendant," in t)
    # Remembered when the page comes back.
    page.go(f"/charts/{page.chart_id()}/events")
    expect(moving.get_by_role("button", name="Saturn")).to_have_attribute("aria-pressed", "true")
    expect(moving.get_by_role("button", name="Jupiter")).to_have_attribute("aria-pressed", "false")
    moving.get_by_role("button", name="Usual").click()
    expect(moving.get_by_role("button", name="Jupiter")).to_have_attribute("aria-pressed", "true")
    report(p, "Aspects")
    p.locator(".aspect-grid").wait_for()


def test_app_frame(page: Page) -> None:
    """Tabs, menus and shortcuts: opening, switching and closing charts like documents."""
    p = page.page
    # Start with no tabs open, whatever earlier tests left.
    page.api("PATCH", "/preferences/remembered", {"values": {"open-tabs": []}})
    page.go("/charts")
    tabs = p.get_by_role("tablist", name="Open tabs")
    tabs.get_by_role("tab", name="Chart library").wait_for()
    assert p.locator(".library-pane").count() == 0  # no chart list down the side any more
    # A chart opens in its own tab; the page itself never scrolls.
    p.get_by_role("link", name="Jane Doe").click()
    p.locator("svg.wheel").first.wait_for()
    assert tabs.get_by_role("tab", name="Jane Doe").get_attribute("aria-selected") == "true"
    assert p.evaluate("document.documentElement.scrollHeight") <= p.evaluate("innerHeight")
    # The report tabs sit over the chart only: the panel runs up beside them.
    bar = p.locator(".workspace__bar").bounding_box()
    panel = p.locator(".workspace__panel").bounding_box()
    assert bar is not None and panel is not None
    assert panel["y"] <= bar["y"] + 1 and bar["x"] >= panel["x"] + panel["width"]
    # Ctrl+K goes to the chart library with the cursor in its search.
    p.keyboard.press("Control+k")
    p.wait_for_url("**/charts")
    p.keyboard.type("john")
    p.get_by_role("link", name="John Smith").click()
    tabs.get_by_role("tab", name="John Smith").wait_for()
    p.wait_for_url(re.compile(r"/charts/[^/]+$"))
    assert tabs.get_by_role("tab").count() == 3
    # Going back to a tab goes back to it.
    tabs.get_by_role("tab", name="Jane Doe").click()
    p.wait_for_url(f"**/charts/{page.chart_id()}")
    # Menus: only File, Chart, Tools and Help drop down; My View goes straight to its page.
    bar = p.get_by_role("menubar", name="Menu")
    names = [b.strip() for b in bar.locator(".menu__trigger").all_inner_texts()]
    assert names == ["File", "Chart", "Tools", "My View", "Owner", "Help"]
    bar.get_by_role("button", name="Chart", exact=True).click()
    assert [i.strip() for i in p.get_by_role("menu").locator(".menu__label").all_inner_texts()] == [
        "Edit details…",
        "Returns",
        "Client sheet",
    ]
    p.get_by_role("menuitem", name="Edit details…").click()
    p.get_by_role("dialog", name=re.compile(r"^Edit ")).wait_for()
    p.keyboard.press("Escape")
    p.wait_for_url(f"**/charts/{page.chart_id()}")
    bar.get_by_role("menuitem", name="My View").click()
    p.wait_for_url("**/view")
    expect(bar.get_by_role("menuitem", name="My View")).to_have_attribute("aria-current", "page")
    tabs.get_by_role("button", name="Close My View").click()
    tabs.get_by_role("tab", name="Jane Doe").click()
    p.wait_for_url(f"**/charts/{page.chart_id()}")
    # The chart type is the title bar's picker.
    p.get_by_label("Chart type").select_option("dial")
    p.locator("svg.dial").wait_for()
    # Alt+W closes the tab you're on and moves to its neighbour.
    p.keyboard.press("Alt+w")
    tabs.get_by_role("tab", name="Jane Doe").wait_for(state="detached")
    # Tabs can be dragged to a new place; the chart library stays first. (Reopen Jane from the
    # library rather than reloading the page: a reload straight after closing a tab can beat the
    # save of the open tabs to the server, and bring the closed tab back where it was.)
    tabs.get_by_role("tab", name="Chart library").click()
    p.get_by_role("link", name="Jane Doe").click()
    tabs.get_by_role("tab", name="Jane Doe").wait_for()

    def names() -> list[str]:
        return [n.replace("☉", "").strip() for n in tabs.get_by_role("tab").all_inner_texts()]

    def tabs_are(expected: list[str]) -> None:
        for _ in range(50):
            if names() == expected:
                return
            p.wait_for_timeout(100)
        assert names() == expected

    tabs_are(["Chart library", "John Smith", "Jane Doe"])
    jane = tabs.locator(".doc-tab", has_text="Jane Doe")
    jane.drag_to(tabs.locator(".doc-tab", has_text="John Smith"), target_position={"x": 5, "y": 5})
    tabs_are(["Chart library", "Jane Doe", "John Smith"])
    jane.drag_to(tabs.locator(".doc-tab", has_text="Chart library"), target_position={"x": 5, "y": 5})
    assert names()[0] == "Chart library"
    # The library can't be closed: closing every other tab leaves it, and Alt+W does nothing there.
    assert tabs.get_by_role("button", name="Close Chart library").count() == 0
    while tabs.get_by_role("button", name=re.compile("^Close ")).count():
        tabs.get_by_role("button", name=re.compile("^Close ")).first.click()
    p.wait_for_url(re.compile(r"/charts$"))
    p.keyboard.press("Alt+w")
    tabs_are(["Chart library"])
    # Opening the app's own address goes to the library.
    page.go("/")
    p.wait_for_url(re.compile(r"/charts$"))
    # The status bar says ephemeralREST is answering.
    p.locator(".status-bar__health.is-ok").wait_for()


def test_aspects_in_your_view(page: Page) -> None:
    """My View → Aspects: an aspect switched off isn't drawn or listed; your colour is used on
    the chart; each line carries its aspect's symbol."""
    p = page.page
    page.go(f"/charts/{page.chart_id()}")
    p.locator(".wheel__aspect").first.wait_for()
    assert p.locator(".wheel__aspect-glyph").count() > 0  # a symbol in the middle of the lines
    page.go("/view")
    p.get_by_role("tab", name="Aspects", exact=True).click()
    p.get_by_label("Trine colour").evaluate(
        "el => { el.value = '#22cc55'; el.dispatchEvent(new Event('change', {bubbles: true})); }"
    )
    p.get_by_role("button", name="Theme colour").wait_for()
    p.get_by_label("Use Trine").uncheck()
    p.wait_for_function(
        "() => fetch('/api/v1/preferences/calculation').then(r => r.json())"
        ".then(c => !c.profiles.find(x => x.id === c.active).aspects.trine.on)"
    )
    page.go(f"/charts/{page.chart_id()}")
    p.locator(".wheel__aspect").first.wait_for()
    names = p.evaluate("[...document.querySelectorAll('.wheel__aspect title')].map(t => t.textContent)")
    assert not any(" Trine " in n for n in names)
    report(p, "Aspects")
    p.locator(".aspect-list").wait_for()
    assert p.locator(".aspect-list").get_by_text("Trine", exact=True).count() == 0
    colour = p.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--t-aspect-trine')")
    assert colour.strip() == "#22cc55"
    # Back as they were, for the other tests.
    page.api("PATCH", "/preferences/calculation", {"aspects": {"trine": {"on": True}}})
    page.api("PATCH", "/preferences/view", {"aspect_colours": {"trine": None}})


def test_views_of_a_chart(page: Page) -> None:
    """Several views of one chart in its tab: each keeps its own chart type, report and chart 2,
    the title bar's pickers change only the view on screen, and they come back after a reload."""
    p = page.page
    page.go(f"/charts/{page.chart_id()}")
    p.locator("svg.wheel").first.wait_for()
    row = p.get_by_role("tablist", name=re.compile("^Views of"))
    assert row.count() == 0  # one view: nothing new on screen
    p.get_by_role("button", name="Add a view").click()
    p.get_by_role("menuitem", name="As a dial").click()
    p.locator("svg.dial").wait_for()
    chips = row.get_by_role("tab")
    assert chips.all_text_contents() == ["Western", "Dial 90°"]
    report(p, "Midpoints")
    p.locator(".mp-tree").first.wait_for()
    # Each view keeps its own report and chart type.
    chips.filter(has_text="Western").click()
    p.locator("svg.wheel").first.wait_for()
    chart_tab = p.get_by_role("tablist", name="Reports").get_by_role("tab", name="Chart", exact=True)
    assert chart_tab.get_attribute("aria-selected") == "true"
    # The chart type picker changes only the view on screen.
    p.get_by_label("Chart type").select_option("hellenistic")
    labels = "[...document.querySelectorAll('.view-chip')].map(c => c.textContent).join()"
    p.wait_for_function(f"() => {labels} === 'Hellenistic,Dial 90°'")
    chips.filter(has_text="Dial 90°").click()
    p.locator(".mp-tree").first.wait_for()
    # A view with another chart as chart 2.
    p.get_by_role("button", name="Add a view").click()
    p.get_by_role("menuitem", name="With another chart…").click()
    p.locator(".slot-list button", has_text="John Smith").first.click()
    p.wait_for_function("() => document.querySelectorAll('.view-chip').length === 3")
    p.locator(".view-chip.is-active", has_text="John Smith").wait_for()
    # Views come back after a reload, on the view last shown.
    p.wait_for_timeout(900)  # saved a moment after each change
    page.go(f"/charts/{page.chart_id()}")
    p.locator(".view-chip.is-active", has_text="John Smith").wait_for()
    # It was added from the dial view, so it's the dial with John Smith outside, on Midpoints.
    assert chips.all_text_contents() == ["Hellenistic", "Dial 90°", "Dial 90° + John Smith"]
    report(p, "Chart")
    p.locator("svg.dial .wheel__bodies--ring-1").first.wait_for()
    # Close a view from its right-click menu.
    chips.filter(has_text="Hellenistic").click(button="right")
    p.get_by_role("menuitem", name="Close view").click()
    p.wait_for_function("() => document.querySelectorAll('.view-chip').length === 2")
    # Or with its close button: with one view left the row goes away.
    p.get_by_role("button", name="Close view Dial 90° + John Smith").click()
    row.wait_for(state="detached")
    # Another chart keeps its own single view.
    john = next(c["id"] for c in page.api("GET", "/charts")["data"] if c["name"] == "John Smith")
    page.go(f"/charts/{john}")
    p.locator("svg.wheel").first.wait_for()
    assert row.count() == 0


def test_presets_as_sets_of_views(page: Page) -> None:
    """A preset holds a chart's views; new charts can open with it; a preset with several views
    asks whether to replace or add; "ask each time" opens the chart dialog for chart 2."""
    p = page.page
    page.go(f"/charts/{page.chart_id()}")
    p.locator("svg.wheel").first.wait_for()
    p.get_by_role("button", name="Add a view").click()
    p.get_by_role("menuitem", name="As a dial").click()
    p.locator("svg.dial").wait_for()
    p.get_by_role("button", name="Add a view").click()
    p.get_by_role("menuitem", name="With transits now").click()
    p.wait_for_function("() => document.querySelectorAll('.view-chip').length === 3")
    # The transits chart is worked out after the view appears: wait for it before saving.
    p.locator(".view-chip", has_text="Transits").wait_for()
    p.wait_for_timeout(300)
    # Save them; chart 2 stays "transits now", and new charts open with the preset.
    preset = p.get_by_label("Preset", exact=True)
    preset.select_option("__new")
    p.get_by_label("Name").fill("Full reading")
    p.get_by_role("button", name="Transits now").wait_for()
    p.get_by_label("Open new charts with this preset").check()
    p.get_by_role("button", name="Save preset").click()
    p.locator(".preset-notice").wait_for()
    presets = page.api("GET", "/preferences/appearance")["presets"]
    saved = next(x for x in presets if x["name"] == "Full reading")
    assert [v["display"] for v in saved["views"]] == ["wheel", "dial", "dial"]
    assert saved["views"][2]["partner"] == {"role": "transits_now"}
    expect(preset).to_have_value(saved["id"])  # the picker shows the chart's preset
    # A chart with no views yet opens with the default preset, transits worked out for now.
    john = next(c["id"] for c in page.api("GET", "/charts")["data"] if c["name"] == "John Smith")
    page.api("PATCH", "/preferences/remembered", {"values": {"preset-apply-mode": ""}})
    # The default is remembered a moment after it's chosen: wait until it's saved before opening
    # another chart (on a slow machine the next chart could otherwise open first).
    for _ in range(100):
        remembered = page.api("GET", "/preferences/remembered").get("values", {})
        if remembered.get("default-preset") == saved["id"]:
            break
        p.wait_for_timeout(100)
    else:
        raise AssertionError("the default preset was never saved")
    page.go(f"/charts/{john}")
    p.wait_for_function("() => document.querySelectorAll('.view-chip').length === 3")
    assert p.locator(".view-chip").last.text_content() == "Dial 90° + Transits"
    # A preset with several views on a chart with several asks first.
    preset.select_option(label="Full reading · 3 views")
    p.get_by_role("button", name="Add after them").click()
    p.wait_for_function("() => document.querySelectorAll('.view-chip').length === 6")
    # "Ask each time": the chart dialog opens for chart 2.
    page.api(
        "POST",
        "/preferences/presets",
        {"name": "Relationship", "views": [{"display": "wheel", "partner": {"role": "ask"}}]},
    )
    page.go(f"/charts/{page.chart_id()}")
    p.wait_for_function("() => document.querySelectorAll('.view-chip').length === 3")
    p.locator(".view-chip").first.click()
    preset.select_option(label="Relationship")
    p.locator(".slot-list button", has_text="John Smith").first.click()
    p.locator(".wheel__bodies--ring-1 .wheel__body").first.wait_for()
    assert p.locator(".view-chip").first.text_content() == "+ John Smith"


def test_presets_tab(page: Page) -> None:
    """My View → Presets: edit a preset's views, set the default, duplicate, reorder, delete."""
    p = page.page
    p.on("dialog", lambda d: d.accept())
    page.api("POST", "/preferences/presets", {"name": "Tab test", "views": [{"display": "wheel"}]})
    page.go(f"/charts/{page.chart_id()}")
    p.get_by_label("Preset", exact=True).select_option("__manage")
    p.get_by_role("tab", name="Presets").wait_for()
    expect(p.get_by_role("tab", name="Presets")).to_have_attribute("aria-selected", "true")
    row = p.locator(".preset-row", has_text="Tab test")
    # Presets come a page at a time: earlier tests' presets can put this one on a later page.
    # (The list settles how many fit after it first draws, so look again until it's there.)
    pager = p.locator(".presets-tab .pager")
    for _ in range(40):
        p.wait_for_timeout(250)
        if row.count():
            break
        following = pager.get_by_role("button", name=re.compile("^Next"))
        if pager.count() and following.is_enabled():
            following.click()
    row.get_by_role("button", name="Edit").click()
    p.get_by_role("button", name="Add a view").click()
    # The editor shows one view at a time; adding one shows it.
    expect(p.get_by_role("tab", name="View 2")).to_have_attribute("aria-selected", "true")
    view2 = p.locator(".preset-editor__view")
    expect(view2).to_have_count(1)
    view2.get_by_label("Chart type").select_option("dial")
    view2.get_by_label("Report tab").select_option("midpoints")
    view2.get_by_label("Chart 2 of view 2").select_option("transits_now")
    p.get_by_role("button", name="Save preset").click()
    p.locator(".preset-editor").wait_for(state="detached")
    saved = next(x for x in page.api("GET", "/preferences/appearance")["presets"] if x["name"] == "Tab test")
    assert [v["display"] for v in saved["views"]] == ["wheel", "dial"]
    assert saved["views"][1]["report"] == "midpoints"
    assert saved["views"][1]["partner"]["role"] == "transits_now"
    row.locator(".chip").nth(1).wait_for()
    # The default for new charts, and replace-or-add.
    p.get_by_label("Default preset for new charts").select_option(saved["id"])
    row.get_by_text("Default for new charts").wait_for()
    p.get_by_label("Preset with several views on a chart with several").select_option("add")
    for _ in range(30):  # remembered choices are saved a moment after they change
        remembered = page.api("GET", "/preferences/remembered")["values"]
        if remembered.get("preset-apply-mode") == "add":
            break
        p.wait_for_timeout(200)
    assert remembered["default-preset"] == saved["id"] and remembered["preset-apply-mode"] == "add"
    # Duplicate, move up, delete.
    row.get_by_role("button", name="Duplicate").click()
    copy = p.locator(".preset-row", has_text="Tab test copy")
    copy.wait_for()
    copy.get_by_role("button", name="Move Tab test copy up").click()

    def order() -> list[str]:
        return [x["name"] for x in page.api("GET", "/preferences/appearance")["presets"]]

    for _ in range(30):
        if order().index("Tab test copy") < order().index("Tab test"):
            break
        p.wait_for_timeout(200)
    assert order().index("Tab test copy") < order().index("Tab test")
    expect(copy).to_be_visible()  # the list stays on the moved preset's page
    copy.get_by_role("button", name="Delete").click()
    copy.wait_for(state="detached")


def test_self_selected_school(page: Page) -> None:
    """Self-selected comes first and is chosen to begin with; its button goes back to the most
    common techniques, and choosing another school changes no switches."""
    p = page.page
    page.go("/view?tab=features")
    schools = p.get_by_role("group", name="Default school").locator("label")
    schools.first.get_by_text("Self-selected").wait_for()
    expect(schools.first.locator("input")).to_be_checked()
    schools.first.get_by_text("Mix and match techniques from every school").wait_for()
    dials = p.get_by_role("checkbox", name="Cosmobiology dials")
    expect(dials).to_be_checked()
    p.on("dialog", lambda d: d.accept())
    p.get_by_role("button", name="Back to the most common techniques").click()
    expect(dials).not_to_be_checked()
    expect(p.get_by_role("checkbox", name="Transits")).to_be_checked()
    expect(p.get_by_role("checkbox", name="Midpoints")).to_be_checked()
    # Another school is a choice of where charts open; the switches stay as they are.
    schools.filter(has_text="Cosmobiology").locator("input").check()
    p.get_by_role("button", name="Show only what Cosmobiology uses").wait_for()
    expect(dials).not_to_be_checked()
    assert page.api("GET", "/preferences/view")["display"]["school"] == "cosmobiology"


def test_new_chart_dialog_and_defaults(page: Page) -> None:
    """Settings → Defaults sets the house system and place; New chart is a dialog in the middle of
    the screen that starts at the default place, with a house system of its own if chosen."""
    p = page.page
    page.go("/settings")
    p.get_by_label("Default house system").select_option("koch")
    p.get_by_label("Default location").fill("London, UK")
    p.get_by_role("button", name="Save defaults").click()
    p.get_by_text("Saved.", exact=True).wait_for()
    assert page.api("GET", "/preferences/defaults") == {"house_system": "koch", "place": "London, UK"}
    p.get_by_role("tab", name="Calculation").click()
    p.get_by_text("Koch houses (default)").first.wait_for()  # the profile follows the default

    page.go("/charts/new")
    dialog = p.get_by_role("dialog", name="New chart")
    dialog.wait_for()
    box = dialog.bounding_box()
    size = p.viewport_size
    assert box and size
    assert abs(box["x"] + box["width"] / 2 - size["width"] / 2) < 4
    assert abs(box["y"] + box["height"] / 2 - size["height"] / 2) < 4
    expect(dialog.locator("#field-place")).to_have_value("London, UK")
    dialog.get_by_role("tab", name="Details").click()  # house system is on the Details tab (1.48)
    houses = dialog.get_by_label("House system")
    assert houses.locator("option:checked").inner_text() == "Default (Koch)"
    houses.select_option("regiomontanus")
    dialog.get_by_role("tab", name="Birth data").click()
    dialog.locator("#field-name").fill("Dialog Test")
    dialog.locator("#field-date").fill("1990-01-02")
    dialog.locator("#field-time").fill("08:15")
    dialog.get_by_role("button", name="Calculate and save").click()
    p.wait_for_url(re.compile(r"/charts/[0-9a-f-]{36}$"))
    made = p.url.rsplit("/", 1)[1]
    chart = page.api("GET", f"/charts/{made}")
    assert chart["house_system"] == "regiomontanus" and chart["place"].startswith("London")
    page.api("DELETE", f"/charts/{made}")

    # Cancel closes the dialog and its tab.
    page.go("/charts/new")
    p.get_by_role("dialog", name="New chart").get_by_role("button", name="Cancel").click()
    p.wait_for_url(re.compile(r"/charts$"))
    assert p.get_by_role("dialog").count() == 0


def test_edit_chart_dialog(page: Page) -> None:
    """Edit opens as a dialog over the chart, in the middle of the screen."""
    p = page.page
    chart = page.chart_id()
    page.go(f"/charts/{chart}")
    p.locator("svg.wheel").first.wait_for()
    page.go(f"/charts/{chart}/edit")
    dialog = p.get_by_role("dialog", name=re.compile(r"^Edit "))
    dialog.wait_for()
    p.locator("svg.wheel").first.wait_for()  # the chart is behind it
    box = dialog.bounding_box()
    size = p.viewport_size
    assert box and size
    assert abs(box["x"] + box["width"] / 2 - size["width"] / 2) < 4
    assert abs(box["y"] + box["height"] / 2 - size["height"] / 2) < 4
    dialog.get_by_role("tab", name="Details").click()
    dialog.get_by_label("House system").select_option("koch")
    dialog.get_by_role("button", name="Save").click()
    dialog.wait_for(state="detached")
    p.wait_for_url(re.compile(rf"/charts/{chart}$"))
    assert page.api("GET", f"/charts/{chart}")["house_system"] == "koch"
    # Cancel (or Escape) goes back to the chart without changing anything.
    page.go(f"/charts/{chart}/edit")
    dialog.get_by_role("tab", name="Details").click()
    dialog.get_by_label("House system").select_option("")
    p.keyboard.press("Escape")
    p.wait_for_url(re.compile(rf"/charts/{chart}$"))
    assert page.api("GET", f"/charts/{chart}")["house_system"] == "koch"
    page.api("PATCH", f"/charts/{chart}", {"house_system": ""})


def test_edit_from_the_chart_library(page: Page) -> None:
    """1.48: Edit in the chart library opens over the library; Save opens the chart. Two tabs,
    Birth data and Details, and nothing to scroll."""
    p = page.page
    chart = page.chart_id()
    page.api("PATCH", f"/charts/{chart}", {"rating": "AA"})
    page.go("/charts")
    p.locator("tr", has_text="Jane Doe").get_by_role("button", name="Edit").click()
    dialog = p.get_by_role("dialog", name="Edit Jane Doe")
    dialog.get_by_label("Name").wait_for()
    assert p.url.endswith("/charts") and p.locator("svg.wheel").count() == 0
    assert dialog.get_by_role("tab", name="Birth data").get_attribute("aria-selected") == "true"
    assert dialog.get_by_role("tab", name=re.compile("^Details")).locator(".tab-dot").count() == 1
    for tab in ("Birth data", "Details"):
        dialog.get_by_role("tab", name=re.compile(f"^{tab}")).click()
        assert not dialog.locator(".modal__body").evaluate("b => b.scrollHeight > b.clientHeight + 1"), tab
    # Cancel leaves you in the library.
    dialog.get_by_role("button", name="Cancel").click()
    dialog.wait_for(state="detached")
    assert p.url.endswith("/charts")
    # A required field left empty on the other tab brings that tab back.
    p.locator("tr", has_text="Jane Doe").get_by_role("button", name="Edit").click()
    dialog.get_by_label("Name").fill("")
    dialog.get_by_role("tab", name=re.compile("^Details")).click()
    dialog.get_by_role("button", name="Save").click()
    expect(dialog.get_by_role("tab", name="Birth data")).to_have_attribute("aria-selected", "true")
    # Save opens the chart.
    dialog.get_by_label("Name").fill("Jane Doe")
    dialog.get_by_role("tab", name=re.compile("^Details")).click()
    dialog.get_by_role("textbox", name="Source").fill("Birth certificate")
    dialog.get_by_role("button", name="Save").click()
    p.wait_for_url(re.compile(rf"/charts/{chart}$"))
    p.locator("svg.wheel").first.wait_for()
    assert page.api("GET", f"/charts/{chart}")["note"]["source"] == "Birth certificate"
    page.api("PATCH", f"/charts/{chart}", {"rating": "", "source": ""})


def test_tags_as_badges(page: Page) -> None:
    """Tags are badges: added with Enter or a comma, taken off with their button or Backspace."""
    p = page.page
    chart = page.chart_id()
    page.go(f"/charts/{chart}/edit")
    dialog = p.get_by_role("dialog", name=re.compile(r"^Edit "))
    dialog.get_by_role("tab", name="Details").click()
    box = dialog.locator("#field-tags")
    box.fill("Family")
    box.press("Enter")
    box.type("clients,")
    box.type("rectify")
    box.press("Enter")
    badges = dialog.locator(".tag-input .badge--tag")

    def shown() -> list[str]:
        return badges.evaluate_all("bs => bs.map(b => b.firstChild.textContent.trim())")

    assert shown() == ["family", "clients", "rectify"]
    dialog.get_by_role("button", name="Remove tag clients").click()
    box.press("Backspace")  # takes off "rectify"
    assert shown() == ["family"]
    dialog.get_by_role("button", name="Save").click()
    dialog.wait_for(state="detached")
    assert page.api("GET", f"/charts/{chart}")["note"]["tags"] == ["family"]
    page.go("/charts")
    p.locator(".table .badge", has_text="family").first.wait_for()
    page.api("PATCH", f"/charts/{chart}", {"tags": []})


def test_choices_survive_an_immediate_reload(page: Page) -> None:
    """A tab closed just before reloading stays closed (the change is kept in the tab until the
    server has it)."""
    p = page.page
    page.api("PATCH", "/preferences/remembered", {"values": {"open-tabs": []}})
    page.go(f"/charts/{page.chart_id()}")
    tabs = p.get_by_role("tablist", name="Open tabs")
    tabs.get_by_role("tab", name="Jane Doe").wait_for()
    p.wait_for_timeout(1500)  # the open tab is saved
    tabs.get_by_role("button", name="Close Jane Doe").click()
    p.wait_for_url(re.compile(r"/charts$"))
    p.reload()
    tabs.get_by_role("tab", name="Chart library").wait_for()
    p.wait_for_timeout(300)
    assert tabs.get_by_role("tab", name="Jane Doe").count() == 0


def test_status_bar_switch_in_my_view(page: Page) -> None:
    """The status bar is switched on and off under My View → Display."""
    p = page.page
    page.go("/view?tab=display")
    switch = p.get_by_label(re.compile(r"^Show the status bar"))
    expect(switch).to_be_checked()
    switch.uncheck()
    expect(p.locator(".status-bar")).to_have_count(0)
    switch.check()
    expect(p.locator(".status-bar")).to_have_count(1)


def test_settings_sections(page: Page) -> None:
    """Settings is your Defaults and Calculation; everything only the owner sets is in the Owner
    area, one section at a time under tabs, and the address names the section, so a reload or a
    link (?section=email, even an old /settings one) opens on it."""
    p = page.page
    page.go("/settings")
    expect(p.get_by_role("tablist", name="Settings").get_by_role("tab")).to_have_text(
        ["Defaults", "Calculation"]
    )
    expect(p.get_by_label("Default house system")).to_be_visible()
    page.go("/owner")
    tabs = [
        "People",
        "Activity",
        "New accounts",
        "Email",
        "Email designs",
        "Business",
        "Site themes",
        "ephemeralREST",
    ]
    expect(p.get_by_role("tablist", name="Owner").get_by_role("tab")).to_have_text(tabs)
    expect(p.locator("#smtp-host")).to_have_count(0)
    p.get_by_role("tab", name="Email", exact=True).click()
    expect(p.locator("#smtp-host")).to_be_visible()
    assert p.url.endswith("/owner?section=email")
    p.reload()
    expect(p.get_by_role("tab", name="Email", exact=True)).to_have_attribute("aria-selected", "true")
    page.go("/settings?section=accounts")
    p.wait_for_url("**/owner?section=accounts")
    expect(p.get_by_label("Allow new people to create accounts")).to_be_visible()


def test_email_settings(page: Page) -> None:
    """Settings → Email (owner): save the SMTP details, the password is kept but never shown, and
    a test message that can't be sent says why."""
    p = page.page
    page.api("DELETE", "/email")
    page.go("/owner")
    p.get_by_role("tab", name="Email", exact=True).click()
    p.locator("#smtp-host").fill("localhost")
    p.locator("#smtp-security").select_option("none")
    expect(p.locator("#smtp-port")).to_have_value("25")
    p.locator("#smtp-port").fill("1")  # nothing listens there
    p.locator("#smtp-username").fill("studio")
    p.locator("#smtp-password").fill("s3cret")
    p.locator("#smtp-from").fill("studio@example.com")
    p.get_by_role("button", name="Save email settings").click()
    p.get_by_text("Saved. Send a test message").wait_for()
    expect(p.locator("#smtp-password")).to_have_value("")
    expect(p.locator("#smtp-password")).to_have_attribute("placeholder", re.compile("saved"))
    saved = page.api("GET", "/email")
    assert saved["has_password"] and "password" not in saved and saved["port"] == 1
    p.get_by_role("button", name="Send test").click()
    p.get_by_text("Couldn't reach the email server").wait_for()
    page.errors.clear()  # the browser logs the refused send (502) as an error; that's expected here
    page.api("DELETE", "/email")


def test_forgot_password(page: Page, browser: Any, server: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """With email set up, "Forgot your password?" emails a link that sets a new password."""
    from astrologystudio import mail

    from ..test_email import GOOD, FakeSMTP

    FakeSMTP.sent, FakeSMTP.calls, FakeSMTP.refuse_login = [], [], False
    monkeypatch.setattr(mail, "SMTP", FakeSMTP)
    monkeypatch.setattr(mail, "SMTP_SSL", FakeSMTP)
    page.api("PUT", "/email", GOOD)
    ann = page.api(
        "POST", "/users", {"name": "Ann", "email": "ann@example.com", "password": "first-password-1"}
    )

    # Ann, in a browser of her own.
    context = browser.new_context()
    try:
        p = context.new_page()
        p.goto(server + "/")
        p.get_by_role("button", name="Forgot your password?").click()
        p.locator("#forgot-email").fill("ann@example.com")
        p.get_by_role("button", name="Email me a link").click()
        p.get_by_role("heading", name="Check your email").wait_for()
        link = re.search(
            r"(/reset-password\?token=\S+)", FakeSMTP.sent[-1].get_body(("plain",)).get_content()
        )
        assert link
        p.goto(server + link.group(1))
        p.get_by_role("heading", name="Choose a new password").wait_for()
        p.locator("#reset-password").fill("second-password-2")
        p.locator("#reset-again").fill("second-password-2")
        p.get_by_role("button", name="Set new password").click()
        p.get_by_text("Your password has been changed.").wait_for()
        assert p.url.endswith("/")
        p.get_by_label("Password").fill("second-password-2")
        p.get_by_role("button", name="Log in").click()
        p.wait_for_url("**/charts")
        # The link is used up; opened while logged in, it goes to Account's Password tab.
        token = link.group(1).split("token=")[1]
        assert p.request.get(f"{server}/api/v1/auth/password-reset/{token}").status == 410
        p.goto(server + link.group(1))
        p.wait_for_url("**/account?section=password")
        expect(p.get_by_role("button", name="Change password")).to_be_visible()
    finally:
        context.close()
        page.api("DELETE", f"/users/{ann['id']}")
        page.api("DELETE", "/email")


def _png(width: int, height: int, rgba: tuple[int, int, int, int]) -> bytes:
    """A small solid-colour PNG, made by hand so the test needs nothing extra."""
    import struct
    import zlib

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    row = b"\0" + bytes(rgba) * width
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(row * height))
        + chunk(b"IEND", b"")
    )


def test_logo_on_saved_pictures_and_sheets(page: Page, tmp_path: Any) -> None:
    """Settings → Logo (owner): the logo goes in the bottom right of saved pictures, which name
    the charts across the top, and on the client sheet."""
    p = page.page
    logo = tmp_path / "logo.png"
    logo.write_bytes(_png(160, 40, (180, 83, 47, 255)))
    page.go("/owner?section=business")
    expect(p.get_by_text("No logo yet")).to_be_visible()
    p.get_by_label("Logo file").set_input_files(str(logo))
    p.get_by_text("Saved. It will be on chart images").wait_for()
    expect(p.locator(".logo-card__preview img")).to_be_visible()
    assert page.api("GET", "/branding")["logo"].startswith("data:image/png;base64,")

    chart = page.chart_id()
    page.go(f"/charts/{chart}")
    p.locator("svg.wheel").first.wait_for()
    with p.expect_download() as download:
        p.get_by_role("button", name="SVG").click()
    svg = open(download.value.path(), encoding="utf-8").read()  # noqa: SIM115
    assert "Jane Doe" in svg and "data:image/png;base64," in svg and "<image" in svg
    with p.expect_download() as download:
        p.get_by_role("button", name="PNG").click()
    head = open(download.value.path(), "rb").read(24)  # noqa: SIM115
    width, height = int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big")
    assert width == 1600 and height > 1600  # room above for the chart details and below for the logo

    page.go(f"/charts/{chart}/sheet")
    expect(p.locator(".sheet__business .sheet__logo")).to_be_visible()

    # Business details print with the logo in the box at the bottom right of the sheet.
    page.go("/owner?section=business")
    p.get_by_label("Business details").fill("Starlight Astrology\n0400 000 000")
    p.get_by_role("button", name="Save details").click()
    p.get_by_text("Saved. Your details").wait_for()
    assert page.api("GET", "/branding")["details"] == "Starlight Astrology\n0400 000 000"
    page.go(f"/charts/{chart}/sheet")
    expect(p.locator(".sheet__business .sheet__details")).to_have_text("Starlight Astrology\n0400 000 000")
    expect(p.locator(".sheet__brand")).to_have_count(0)

    page.go("/owner?section=business")
    p.on("dialog", lambda d: d.accept())
    p.get_by_role("button", name="Remove").click()
    expect(p.get_by_text("No logo yet")).to_be_visible()
    assert page.api("GET", "/branding")["logo"] is None


SHEET_HEIGHTS = (
    "[...document.querySelectorAll('article.sheet')].map((e) => e.getBoundingClientRect().height * 25.4 / 96)"
)


def test_client_sheet_pages(page: Page) -> None:
    """The client sheet prints on one portrait page of A4 or US Letter with the usual bodies, and on
    exactly two (the wheel across page 1 with the business box; the rest on page 2) with every body
    on. No page is ever taller than the space A4 and Letter share."""
    from astrologystudio import catalog

    p = page.page
    chart = page.chart_id()
    page.api("PUT", "/branding/details", {"details": "Starlight Astrology\n0400 000 000"})
    for bodies, expected in ((None, 1), (dict.fromkeys(catalog.BODY_KEYS, True), 2)):
        if bodies:
            page.api("PATCH", "/preferences/view", {"bodies": bodies})
        page.go(f"/charts/{chart}/sheet")
        expect(p.locator(".sheet .aspect-grid")).to_be_visible()
        expect(p.locator("article.sheet")).to_have_count(expected)
        expect(p.locator(".sheet__details")).to_be_visible()
        if expected == 2:
            expect(p.locator(".sheet--first .sheet__business")).to_be_visible()
            expect(p.locator(".sheet--second .aspect-grid")).to_be_visible()
        p.emulate_media(media="print")
        for size in ("A4", "Letter"):
            pages = len(re.findall(rb"/Type\s*/Page[^s]", p.pdf(format=size)))
            assert pages == expected, f"{size}: {pages} pages"
        heights = p.evaluate(SHEET_HEIGHTS)
        p.emulate_media(media="screen")
        # 255 mm is the height A4 and Letter share inside 10 mm margins.
        assert all(mm <= 255.5 for mm in heights), heights


def test_overview_tab(page: Page) -> None:
    """The Overview tab follows Chart: elements and modalities with the chart signature, and the
    rest of the basics; the counting choice is remembered and the client sheet shows the balance."""
    p = page.page
    chart = page.chart_id()
    page.go(f"/charts/{chart}")
    p.locator("svg.wheel").first.wait_for()
    tabs = p.get_by_role("tablist", name="Reports").get_by_role("tab")
    assert tabs.nth(0).get_attribute("aria-label") == "Chart"
    assert tabs.nth(1).get_attribute("aria-label") == "Overview"
    tabs.nth(1).click()
    # In tabs, so nothing scrolls: Balance first, with the table and the signature side by side.
    overview = p.get_by_role("tablist", name="Overview")
    expected = {
        "Balance": ("Elements and modalities", "Chart signature"),
        "Sun, Moon & rising": ("Sun, Moon, Ascendant and chart ruler", "Chart shape"),
        "Houses": ("Hemispheres", "Quadrants and house types"),
        "Patterns & rulers": ("Patterns", "Dignities and rulerships"),
    }
    for name, headings in expected.items():
        overview.get_by_role("tab", name=name).click()
        for heading in headings:
            expect(p.locator(".report__section", has_text=heading).first).to_be_visible()
        area = "document.querySelector('.workspace__report')"
        assert p.evaluate(f"{area}.scrollHeight - {area}.clientHeight") <= 1, f"{name} scrolls"
    overview.get_by_role("tab", name="Balance").click()
    total = p.locator(".em-table__totals .em-table__total")
    expect(total).to_have_text("10")
    p.get_by_label("What to count").select_option("angles")
    expect(total).to_have_text("12")
    page.go(f"/charts/{chart}/sheet")
    expect(p.locator(".sheet .em-table__totals .em-table__total")).to_have_text("12")
    expect(p.locator(".sheet__signature")).to_contain_text("Signature")


def test_choice_survives_reload_while_saving(page: Page) -> None:
    """A screen choice whose save is still on its way to the server when the page reloads isn't
    lost: it's sent again as the page closes, and put back after the reload."""
    p = page.page
    chart = page.chart_id()
    page.go(f"/charts/{chart}")
    p.locator("svg.wheel").first.wait_for()
    p.get_by_role("tablist", name="Reports").get_by_role("tab").nth(1).click()
    held: list[Any] = []

    def hold_first(route: Any) -> None:
        if route.request.method == "PATCH" and not held:
            held.append(route)  # never answered: still on its way when the page reloads
        else:
            route.continue_()

    p.route("**/api/v1/preferences/remembered", hold_first)
    p.get_by_label("What to count").select_option("angles")
    for _ in range(40):
        if held:
            break
        p.wait_for_timeout(50)
    assert held, "the choice was never sent"
    p.reload()
    p.wait_for_load_state("networkidle")
    p.unroute("**/api/v1/preferences/remembered")
    expect(p.get_by_label("What to count")).to_have_value("angles")
    for _ in range(30):
        if page.api("GET", "/preferences/remembered")["values"].get("overview-counting") == "angles":
            break
        p.wait_for_timeout(100)
    assert page.api("GET", "/preferences/remembered")["values"].get("overview-counting") == "angles"


def test_move_and_delete_ticked_charts(page: Page) -> None:
    for name in ("Tick One", "Tick Two"):
        page.api("POST", "/charts", {**JANE, "name": name})
    page.go("/charts")
    p = page.page
    move = p.get_by_role("button", name="Move", exact=True)
    delete = p.get_by_role("button", name="Delete", exact=True)
    assert move.is_disabled() and delete.is_disabled()
    for name in ("Tick One", "Tick Two"):
        p.get_by_label(f"Tick {name}").check()
    p.get_by_text("2 charts ticked").wait_for()
    # Move them into a new folder.
    move.click()
    dialog = p.get_by_role("dialog")
    dialog.get_by_label("Move to").select_option(label="A new folder…")
    dialog.get_by_label("New folder's name").fill("Ticked")
    dialog.get_by_role("button", name="Move").click()
    p.locator(".side-link", has_text="Ticked").click()
    p.wait_for_function("() => document.querySelectorAll('.table--picks tbody tr').length === 2")
    # Tick every chart on the page, then delete them, after "Are you sure?".
    p.get_by_label("Tick every chart on this page").check()
    delete.click()
    dialog.get_by_text("Are you sure?").wait_for()
    dialog.get_by_role("button", name="Cancel").click()
    assert p.locator(".table--picks tbody tr").count() == 2
    delete.click()
    dialog.get_by_role("button", name="Delete 2 charts").click()
    p.get_by_text("No charts match").wait_for()
    names = [c["name"] for c in page.api("GET", "/charts")["data"]]
    assert "Tick One" not in names and "Tick Two" not in names and JANE["name"] in names
    assert not page.errors


def test_panel_zodiac_houses_and_houses_tab(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    system = p.locator(".panel-heading__system")
    assert system.inner_text() == "Tropical · Placidus houses"
    panel = p.locator(".workspace__panel")
    panel.get_by_role("tab", name="Houses").click()
    cusps = p.locator(".slot-houses tbody tr")
    assert cusps.count() == 12
    assert cusps.first.locator("td").first.inner_text() == "1"
    # A dial has no houses: Geocentric and Heliocentric take the tabs' place (heliocentric is on
    # in these tests); the Hellenistic chart uses Whole Sign houses.
    p.get_by_label("Chart type").select_option("dial")
    p.locator("svg.dial").wait_for()
    assert p.locator(".positions-tabs [role=tab]").all_inner_texts() == ["Geocentric", "Heliocentric"]
    p.get_by_label("Chart type").select_option("hellenistic")
    p.wait_for_function(
        "() => document.querySelector('.panel-heading__system')?.textContent.includes('Whole Sign')"
    )
    panel.get_by_role("tab", name="Positions").click()
    assert not page.errors


def test_body_card_on_hover(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    card = p.locator(".body-tip text")
    sun = p.locator(".wheel__bodies--ring-0 .wheel__body", has_text="☉").first.locator(".wheel__glyph")
    sun.hover()
    texts = card.all_text_contents()
    assert texts[0] == "Sun in Gemini"
    assert texts[1:7:2] == ["Raw longitude", "Zodiacal longitude", "Declination"]
    assert re.fullmatch(r"\d\d° \S+ \d\d'", texts[4]) and texts[6].endswith(("N", "S"))
    p.mouse.move(5, 5)
    expect(p.locator(".body-tip")).to_have_count(0)
    # The dial too.
    p.get_by_label("Chart type").select_option("dial")
    p.locator("svg.dial").wait_for()
    p.locator(".dial__body .dial__glyph").first.hover()
    expect(p.locator(".body-tip")).to_have_count(1)
    # My View → Charts & dials → Planetary tips: minimal, then none.
    try:
        for choice, count in (("Minimal", 1), ("None", 0)):
            page.go("/view?tab=charts")
            tips = p.get_by_role("group", name="Planetary tips")
            tips.get_by_role("radio", name=re.compile(f"^{choice}")).check()
            page.go(f"/charts/{page.chart_id()}")
            p.get_by_label("Chart type").select_option("wheel")
            p.locator("svg.wheel").first.wait_for()
            sun.hover()
            expect(p.locator(".body-tip")).to_have_count(count)
            if count:
                assert card.first.text_content() == "Sun"
                assert re.fullmatch(r"\d\d° \S+ \d\d'", card.nth(1).text_content() or "")
    finally:
        page.api("PATCH", "/preferences/remembered", {"values": {"planet-tips": "full"}})
    assert not page.errors


def test_aspects_report_fits_with_pages(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    report(p, "Aspects")
    rows = p.locator(".report__list .aspect-list tbody tr")
    rows.first.wait_for()
    total = int(re.findall(r"\d+", p.locator(".report__list .pager__total").inner_text())[0])
    assert 3 <= rows.count() < total
    area = "document.querySelector('.workspace__report')"
    assert p.evaluate(f"{area}.scrollHeight - {area}.clientHeight") <= 1
    first = rows.first.inner_text()
    p.locator(".report__list .pager").get_by_role("button", name=re.compile("^Next")).click()
    assert rows.first.inner_text() != first
    assert not page.errors


def test_midpoints_split_handle(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    report(p, "Midpoints")
    p.locator(".mp-tree").first.wait_for()

    def left() -> int:
        return int(p.evaluate("document.querySelector('.midpoint-panel-card').offsetWidth"))

    start = left()
    handle = p.get_by_role("separator", name="Resize the midpoint panels")
    box = handle.bounding_box()
    assert box
    p.mouse.move(box["x"] + box["width"] / 2, box["y"] + 100)
    p.mouse.down()
    p.mouse.move(box["x"] + box["width"] / 2 - 120, box["y"] + 100, steps=6)
    p.mouse.up()
    dragged = left()
    assert start - 140 < dragged < start - 100
    handle.focus()
    p.keyboard.press("ArrowRight")
    assert left() == dragged + 16
    handle.dblclick()
    assert left() == 500
    assert not page.errors


def test_hellenistic_report_split_and_pages(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    report(p, "Hellenistic")
    p.locator(".timing-table tbody tr").first.wait_for()
    area = "document.querySelector('.workspace__report')"
    assert p.evaluate(f"{area}.scrollHeight - {area}.clientHeight") <= 1
    # Bodies and profection years page; the years open at the current one.
    assert p.locator(".report__columns--split .pager").count() == 2
    expect(p.locator(".timing-table tr.is-current")).to_have_count(1)
    # The handle between the panels resizes them.
    width = "document.querySelector('.report__columns--split > .report__card').offsetWidth"
    start = p.evaluate(width)
    handle = p.get_by_role("separator", name="Resize the Hellenistic panels")
    handle.focus()
    p.keyboard.press("Shift+ArrowLeft")
    assert p.evaluate(width) == start - 64
    handle.dblclick()
    assert abs(p.evaluate(width) - start) <= 1
    assert not page.errors


def test_events_two_panels_and_kept(page: Page) -> None:
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    report(p, "Events")
    p.get_by_role("button", name="List events").click()
    p.locator(".events-col--right .events-table tbody tr").first.wait_for()
    # Two panels, their bottoms level; nothing in the report scrolls.
    bottoms = p.locator(".events-col").evaluate_all(
        "cols => cols.map(e => Math.round(e.getBoundingClientRect().bottom))"
    )
    assert len(bottoms) == 2 and abs(bottoms[0] - bottoms[1]) <= 1
    area = "document.querySelector('.workspace__report')"
    assert p.evaluate(f"{area}.scrollHeight - {area}.clientHeight") <= 1
    left = p.locator(".events-col--left tbody tr")
    assert left.count() >= 2
    # The page buttons sit in the right panel and turn both.
    pager = p.locator(".events-col--right .pager")
    first = left.nth(1).get_attribute("title")
    pager.get_by_role("button", name=re.compile("^Next")).click()
    second = left.nth(1).get_attribute("title")
    assert second != first
    # Still there after another tab, at the same page.
    report(p, "Aspects")
    p.locator(".aspect-grid").wait_for()
    report(p, "Events")
    expect(left.nth(1)).to_have_attribute("title", second or "")
    expect(pager.locator("select")).to_have_value("1")
    assert not page.errors


def test_colours_palette(page: Page) -> None:
    page.go("/charts")
    p = page.page
    var = "getComputedStyle(document.documentElement).getPropertyValue('--ui-bg').trim()"
    standard = p.evaluate(var)
    # The palette button sits between light/dark and the account menu.
    order = p.locator(".title-bar__end > *").evaluate_all(
        "els => els.map(e => e.getAttribute('aria-label') || e.className)"
    )
    look = next(i for i, x in enumerate(order) if x == "Colours")
    assert "mode" in order[look - 1] and order[look + 1] == "Account"
    try:
        p.get_by_role("button", name="Colours").click()
        dialog = p.get_by_role("dialog")
        dialog.locator("label.look__bg", has_text="White").click()
        dialog.locator("label.look__dot[title=Teal]").click()
        dialog.get_by_role("button", name="Done").click()
        assert p.evaluate(var) == "#f7f7f8"
        page.go("/charts")
        assert p.evaluate(var) == "#f7f7f8"  # kept
        p.get_by_role("button", name="Colours").click()
        p.get_by_role("dialog").get_by_role("button", name="Standard colours").click()
        assert p.evaluate(var) == standard
    finally:
        page.api("PATCH", "/preferences/remembered", {"values": {"look": None}})
    assert not page.errors


def test_fit_to_screen(page: Page) -> None:
    """Text size Fit to screen (the default) scales the app to the window: on a big screen it is
    larger, still exactly fills the window, keeps its menus on screen, and a divider follows the
    pointer. Printing is at 100%."""
    p = page.page
    page.api("PATCH", "/preferences/appearance", {"text_size": 0})
    try:
        p.set_viewport_size({"width": 1920, "height": 1080})
        page.go(f"/charts/{page.chart_id()}")
        p.locator("svg.wheel").first.wait_for()
        assert p.evaluate("document.body.style.zoom") == "1.2"
        frame = "document.querySelector('.frame').getBoundingClientRect().bottom"
        assert abs(p.evaluate(frame) - 1080) <= 1
        assert p.evaluate("document.scrollingElement.scrollHeight") <= 1081
        # A menu opened from the views row sits on screen.
        p.get_by_role("button", name="Add a view").click()
        item = p.get_by_role("menuitem", name="As a dial")
        expect(item).to_be_in_viewport()
        p.keyboard.press("Escape")
        # A divider moves as far as the pointer does: 120 screen pixels, 100 of the app's at 120%.
        report(p, "Midpoints")
        p.locator(".mp-tree").first.wait_for()
        width = "document.querySelector('.midpoint-panel-card').getBoundingClientRect().width"
        start = p.evaluate(width)
        box = p.get_by_role("separator", name="Resize the midpoint panels").bounding_box()
        assert box
        p.mouse.move(box["x"] + box["width"] / 2, box["y"] + 100)
        p.mouse.down()
        p.mouse.move(box["x"] + box["width"] / 2 - 120, box["y"] + 100, steps=6)
        p.mouse.up()
        assert abs(start - p.evaluate(width) - 120) <= 4
        # Printing drops the zoom.
        p.emulate_media(media="print")
        p.wait_for_function("() => document.body.style.zoom === ''")
        p.emulate_media(media="screen")
        p.wait_for_function("() => document.body.style.zoom === '1.2'")
        # A smaller window, a smaller app; a set Text size stays put.
        p.set_viewport_size({"width": 1280, "height": 720})
        p.wait_for_function("() => document.body.style.zoom === '0.8'")
        page.api("PATCH", "/preferences/appearance", {"text_size": 100})
        page.go("/charts")
        p.locator(".frame").wait_for()
        assert p.evaluate("document.body.style.zoom") == ""
    finally:
        page.api("PATCH", "/preferences/appearance", {"text_size": 100})
        p.set_viewport_size({"width": 1400, "height": 900})
    assert not page.errors


GAP_TO_STATUS = """sel => { const bar = document.querySelector('.status-bar').getBoundingClientRect().top;
    return [...document.querySelectorAll(sel)]
        .map((e) => Math.round(bar - e.getBoundingClientRect().bottom)); }"""


def test_panels_end_above_the_status_bar(page: Page) -> None:
    """Events, Aspects and Midpoints panels end level, the same 16px above the status bar as the gap
    between them; Overview stays inside its area."""
    p = page.page
    page.go(f"/charts/{page.chart_id()}")
    p.locator("svg.wheel").first.wait_for()
    for name, cards in (
        ("Aspects", ".report__columns > .report__card"),
        ("Midpoints", ".report__columns > .report__card"),
        ("Events", ".events-pane"),
    ):
        report(p, name)
        p.locator(cards).first.wait_for()
        p.wait_for_timeout(300)
        gaps = p.evaluate(GAP_TO_STATUS, cards)
        assert gaps and all(14 <= g <= 20 for g in gaps), (name, gaps)
        assert len(set(gaps)) == 1, (name, gaps)
    report(p, "Overview")
    p.locator(".overview__tabs").wait_for()
    area = "document.querySelector('.workspace__report')"
    assert p.evaluate(f"{area}.scrollHeight - {area}.clientHeight") <= 1
    assert not page.errors


def test_ephemeris_tabs_and_heliocentric(page: Page) -> None:
    p = page.page
    page.go("/ephemeris")
    p.locator(".ephemeris-table").wait_for()
    content = "document.querySelector('.content')"
    assert p.evaluate(f"{content}.scrollHeight - {content}.clientHeight") <= 1
    assert all(14 <= g <= 20 for g in p.evaluate(GAP_TO_STATUS, ".fill-card"))
    moon = p.locator(".ephemeris-table th[title='Moon']")
    expect(moon).to_have_count(1)
    p.get_by_label("Geocentric or heliocentric").select_option("helio")
    expect(p.get_by_text("Heliocentric positions at noon UT each day.")).to_be_visible()
    expect(moon).to_have_count(0)
    p.get_by_role("tab", name="This month").click()
    expect(p.locator(".ephemeris-events .event-list li").first).to_be_visible()
    assert p.evaluate(f"{content}.scrollHeight - {content}.clientHeight") <= 1
    # The choice is remembered.
    page.go("/ephemeris")
    expect(p.get_by_label("Geocentric or heliocentric")).to_have_value("helio")
    p.get_by_label("Geocentric or heliocentric").select_option("geo")
    assert not page.errors


def test_account_fits_the_screen(page: Page) -> None:
    p = page.page
    page.go("/account")
    content = "document.querySelector('.content')"
    for name in ("ephemeralREST key", "Password", "Activity", "Your data"):
        p.get_by_role("tab", name=name).click()
        expect(p.get_by_role("tabpanel", name=name)).to_be_visible()
        p.wait_for_timeout(200)
        assert p.evaluate(f"{content}.scrollHeight - {content}.clientHeight") <= 1, name
        assert all(14 <= g <= 20 for g in p.evaluate(GAP_TO_STATUS, ".fill-card")), name
    assert p.url.endswith("/account?section=data")
    page.go("/account?section=password")
    expect(p.get_by_role("button", name="Change password")).to_be_visible()
    assert not page.errors


def test_my_view_fits_the_screen(page: Page) -> None:
    """Every My View tab fits the window: nothing scrolls, and its panels end 16px above the status
    bar. Long lists (presets) come a page at a time; old ?tab=appearance links open Themes."""
    p = page.page
    one_view = [{"display": "wheel"}]
    made = []
    for n in range(8):
        body = {"name": f"Fit {n}", "views": one_view}
        made.append(page.api("POST", "/preferences/presets", body)["created"])
    try:
        page.go("/view")
        content = "document.querySelector('.content')"
        panels = ".fill-row > .card, .fill-stack > .card:last-child"
        for name in (
            "Features",
            "Themes",
            "Display",
            "Charts & dials",
            "Bodies & points",
            "Aspects",
            "Presets",
        ):
            p.get_by_role("tab", name=name).click()
            expect(p.get_by_role("tabpanel", name=name)).to_be_visible()
            p.wait_for_timeout(300)
            assert p.evaluate(f"{content}.scrollHeight - {content}.clientHeight") <= 1, name
            gaps = p.evaluate(GAP_TO_STATUS, panels)
            assert gaps and all(14 <= g <= 20 for g in gaps), (name, gaps)
            inside = p.evaluate(
                f"[...document.querySelectorAll('{panels}')].map((e) => e.scrollHeight - e.clientHeight)"
            )
            assert all(x <= 1 for x in inside), (name, inside)
        expect(p.locator(".presets-tab .pager")).to_be_visible()
        page.go("/view?tab=appearance")
        expect(p.get_by_role("tab", name="Themes")).to_have_attribute("aria-selected", "true")
    finally:
        for pid in made:
            page.api("DELETE", f"/preferences/presets/{pid}")
    assert not page.errors


def test_settings_panels_fill_the_window_like_my_view(page: Page) -> None:
    """Settings is set out like My View: panels side by side, as tall as the window and ending
    level, nothing scrolling; Calculation is the profiles, the one picked, and its aspects."""
    p = page.page

    def bottoms(selector: str) -> list[float]:
        return p.locator(selector).evaluate_all(
            "els => els.map(e => Math.round(e.getBoundingClientRect().bottom))"
        )

    page.go("/view")
    my_view = bottoms(".fill-row > .card")
    page.go("/settings")
    defaults = bottoms(".fill-row--settings > .card")
    assert len(defaults) == 2 and len(set(defaults)) == 1
    assert defaults[0] == my_view[0]  # the same bottom edge as My View's panels
    assert p.evaluate("(c => c.scrollHeight <= c.clientHeight)(document.querySelector('.content'))")

    p.get_by_role("tab", name="Calculation").click()
    panels = p.locator(".fill-row--profiles > .card")
    expect(panels).to_have_count(3)
    assert len(set(bottoms(".fill-row--profiles > .card"))) == 1
    # The profile in use is open to start with; its zodiac (and ayanamsa) are right there.
    expect(panels.nth(1).get_by_role("heading", level=2)).to_have_text("Standard")
    expect(panels.nth(1).get_by_label("Zodiac")).to_be_visible()
    expect(panels.nth(2).get_by_label("Trine orb")).to_be_visible()


def test_chart_cards_stay_put_across_tabs(page: Page) -> None:
    """Chart 1 and chart 2 are in exactly the same place on every report tab, the same size, and
    the same distance from either side; a report starts below them."""
    page.go(f"/charts/{page.chart_id()}")
    p = page.page
    p.locator("svg.wheel").first.wait_for()
    cards = ".workspace__dock .slot-dock__side"

    def where() -> list[list[int]]:
        return p.locator(cards).evaluate_all(
            "els => els.map(e => { const b = e.getBoundingClientRect();"
            " return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; })"
        )

    first = where()
    assert len(first) == 2 and first[0][2:] == first[1][2:]  # same width and height
    body = p.locator(".workspace__body").bounding_box()
    assert body
    left = first[0][0] - body["x"]
    right = body["x"] + body["width"] - (first[1][0] + first[1][2])
    assert abs(left - right) <= 1  # symmetrical
    for name in ("Overview", "Aspects", "Midpoints", "Events", "Chart"):
        tab = p.get_by_role("tablist", name="Reports").get_by_role("tab", name=name, exact=True)
        if tab.count() == 0:
            continue
        tab.click()
        p.wait_for_timeout(300)
        assert where() == first, name
        if name != "Chart":
            below = p.locator(".workspace__report > .report > *").first.bounding_box()
            assert below and below["y"] >= first[0][1] + first[0][3]


def test_settings_aspects_never_scroll(page: Page) -> None:
    p = page.page
    for width in (1400, 1100, 900):
        p.set_viewport_size({"width": width, "height": 900})
        page.go("/settings?section=calculation")
        card = p.locator(".profile-aspects")
        card.wait_for()
        assert card.evaluate("c => c.scrollWidth <= c.clientWidth && c.scrollHeight <= c.clientHeight"), width

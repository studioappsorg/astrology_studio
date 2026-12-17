"""
AstrologyStudio ·
server/tests/e2e/test_phone.py

AstrologyStudio on a phone: the phone's own frame (top bar, bottom bar, sheets) instead of the
desktop menus and tabs, screens that scroll rather than squeeze, and what makes it installable
(manifest, icons, service worker).

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest

from ..conftest import PASSWORD
from .conftest import JANE, OWNER

expect = pytest.importorskip("playwright.sync_api").expect

pytestmark = pytest.mark.e2e


@pytest.fixture
def phone(server: str, browser: Any) -> Iterator[Any]:
    context = browser.new_context(
        viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True
    )
    p = context.new_page()
    errors: list[str] = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(server + "/")
    p.get_by_label("Email").fill(OWNER)
    p.get_by_label("Password").fill(PASSWORD)
    p.get_by_role("button", name="Log in").click()
    p.wait_for_url("**/charts")
    p.base = server  # type: ignore[attr-defined]
    yield p
    context.close()
    assert not errors, errors


def chart_id(p: Any) -> str:
    charts = p.evaluate("fetch('/api/v1/charts').then(r => r.json())")["data"]
    return str(next(c["id"] for c in charts if c["name"] == JANE["name"]))


def test_phone_frame(phone: Any) -> None:
    p = phone
    # No desktop menu bar, tabs or status bar; a top bar naming the screen and a bottom bar.
    assert p.locator(".title-bar, .doc-tabs, .status-bar").count() == 0
    expect(p.locator(".phone-bar__title")).to_have_text("Chart library")
    nav = p.get_by_role("navigation", name="Main")
    expect(nav.get_by_role("button", name="Charts")).to_be_visible()
    # The bottom bar sits at the bottom of the screen.
    box = nav.bounding_box()
    assert box and abs(box["y"] + box["height"] - 844) < 2

    # New chart from the bottom bar.
    nav.get_by_role("button", name="New chart").click()
    p.wait_for_url("**/charts/new")

    # The chart screen: its display choices are in a sheet.
    p.goto(f"{p.base}/charts/{chart_id(p)}")
    p.locator("svg.wheel").first.wait_for()
    expect(p.locator(".phone-bar__title")).to_contain_text(JANE["name"])
    p.get_by_role("button", name="Chart display").click()
    sheet = p.get_by_role("dialog", name="Chart display")
    expect(sheet.get_by_label("Layout for the chart wheel")).to_be_visible()
    sheet.get_by_role("button", name="Done").click()
    expect(sheet).to_have_count(0)

    # Open: the open tabs, as a list; one of them goes back to the library.
    nav.get_by_role("button", name="Open tabs", exact=False).click()
    opened = p.get_by_role("dialog", name="Open")
    expect(opened.get_by_text(JANE["name"])).to_be_visible()
    opened.get_by_role("button", name="Chart library").click()
    p.wait_for_url("**/charts")

    # More: the menus, appearance and the account.
    nav.get_by_role("button", name="More").click()
    more = p.get_by_role("dialog", name="More")
    expect(more.get_by_role("button", name="Settings")).to_be_visible()
    expect(more.get_by_role("button", name="Log out")).to_be_visible()
    assert more.get_by_role("button", name="Keyboard shortcuts").count() == 0
    more.get_by_role("button", name="Settings").click()
    p.wait_for_url("**/settings")
    expect(p.locator(".phone-bar__title")).to_have_text("Settings")


def test_phone_screens_scroll_rather_than_squeeze(phone: Any) -> None:
    """Screens that fill the window on a computer have every panel as tall as what's in it."""
    p = phone
    for path in ("/view", "/account"):
        p.goto(p.base + path)
        p.wait_for_load_state("networkidle")
        heights = p.locator(".fill-row > .card, .fill-card").evaluate_all(
            "cards => cards.map(c => c.scrollHeight - c.clientHeight)"
        )
        assert heights and all(h <= 1 for h in heights), (path, heights)  # nothing cut off inside


def test_installable(phone: Any) -> None:
    p = phone
    assert p.locator('link[rel="manifest"]').count() == 1
    manifest = p.evaluate("fetch('/manifest.webmanifest').then(r => r.json())")
    assert manifest["display"] == "standalone"
    assert manifest["start_url"] == "/charts"
    sizes = {i["sizes"] for i in manifest["icons"]}
    assert {"192x192", "512x512"} <= sizes
    assert any(i.get("purpose") == "maskable" for i in manifest["icons"])
    for icon in manifest["icons"]:
        assert p.evaluate(f"fetch('{icon['src']}').then(r => r.headers.get('content-type'))") == "image/png"
    # The service worker takes charge of the page, and leaves the API alone.
    p.wait_for_function("navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))")
    worker = p.evaluate("fetch('/sw.js').then(r => r.text())")
    assert "/api/" in worker and "__VERSION__" not in worker


def test_phone_chart_screen_is_symmetrical_and_uses_the_width(phone: Any) -> None:
    p = phone
    p.goto(f"{p.base}/charts/{chart_id(p)}")
    p.locator("svg.wheel").first.wait_for()
    cards = p.locator(".workspace__dock .slot-dock__side").evaluate_all(
        "els => els.map(e => { const b = e.getBoundingClientRect(); return [b.x, b.width, b.y + b.height]; })"
    )
    wheel = p.locator("svg.wheel").first.bounding_box()
    assert wheel
    assert abs(cards[0][1] - cards[1][1]) < 1  # the two cards share the width equally
    assert abs(cards[0][0] - wheel["x"]) < 1  # lined up with the chart's edges
    assert abs((cards[1][0] + cards[1][1]) - (wheel["x"] + wheel["width"])) < 1
    assert wheel["width"] >= 390 - 2 * 12 - 1  # the chart as wide as the screen allows
    assert wheel["y"] >= cards[0][2]  # below the cards, not under them
    # No scroll bars on a phone.
    assert p.evaluate("getComputedStyle(document.querySelector('.content')).scrollbarWidth") == "none"


def test_an_open_app_reloads_into_a_new_version(phone: Any) -> None:
    """An installed app left open in the background picks up a server update when it comes back to
    the screen: it reloads once into the new version (and only once, whatever the server says)."""
    p = phone
    p.wait_for_timeout(16000)  # past the check made on opening
    calls: list[str] = []

    def newer(route: Any) -> None:
        calls.append(route.request.url)
        route.fulfill(json={"status": "ok", "version": "99.0.0"})

    p.route("**/api/v1/health", newer)
    with p.expect_navigation():  # the page reloads
        p.evaluate("window.dispatchEvent(new Event('focus'))")
    p.wait_for_url("**/charts")
    p.evaluate("window.__before = true")
    p.wait_for_timeout(16000)
    p.evaluate("window.dispatchEvent(new Event('focus'))")
    p.wait_for_timeout(1500)
    assert p.evaluate("window.__before") is True  # not again for the same version
    assert calls

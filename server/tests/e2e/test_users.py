"""
AstrologyStudio ·
server/tests/e2e/test_users.py

The owner's user window (switch off, limits, activity), and that the browser never talks to
anywhere but this site.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

from urllib.parse import urlsplit

import pytest

from .conftest import Page

expect = pytest.importorskip("playwright.sync_api").expect

pytestmark = pytest.mark.e2e


def test_the_user_window(page: Page) -> None:
    p = page.page
    bea = page.api(
        "POST", "/users", {"name": "Bea", "email": "bea@example.com", "password": "bea-password-1"}
    )
    try:
        page.go("/users")  # an old address: the Owner area's People
        p.wait_for_url("**/owner")
        p.get_by_role("searchbox", name="Search people").fill("bea@")
        expect(p.locator("tbody tr")).to_have_count(1)
        p.get_by_role("button", name="Bea").click()
        dialog = p.get_by_role("dialog", name="Bea")
        expect(dialog.get_by_text("With a password here")).to_be_visible()
        dialog.locator("#disable-reason").fill("testing")
        dialog.get_by_label("Allowed to log in").uncheck()
        expect(dialog.get_by_text("Reason: testing")).to_be_visible()
        expect(dialog.locator(".activity__table")).to_contain_text("Switched off")
        dialog.get_by_label("Use site defaults").uncheck()
        dialog.locator("#user-limit-day").fill("100")
        dialog.get_by_role("button", name="Save limits").click()
        expect(dialog.get_by_text("0 of 100 today")).to_be_visible()
        expect(dialog.locator(".activity__table")).to_contain_text("Limits changed")
        dialog.get_by_role("button", name="Failures only").click()
        expect(dialog.get_by_text("Nothing matches.")).to_be_visible()
        dialog.get_by_role("button", name="Close", exact=True).last.click()
        expect(p.locator("tr.is-disabled")).to_contain_text("Bea")
        assert page.api("GET", f"/users/{bea['id']}")["limits"]["day"] == 100
    finally:
        page.api("DELETE", f"/users/{bea['id']}")
    assert not page.errors, page.errors


def test_the_browser_only_talks_to_this_site(page: Page) -> None:
    """connect-src 'self': every call to ephemeralREST is made by the server."""
    p = page.page
    seen: list[str] = []
    p.on("request", lambda r: seen.append(r.url))
    for path in ("/charts", f"/charts/{page.chart_id()}", "/ephemeris", "/settings", "/account", "/owner"):
        page.go(path)
    here = urlsplit(page.base).netloc
    elsewhere = [u for u in seen if urlsplit(u).scheme in ("http", "https") and urlsplit(u).netloc != here]
    assert elsewhere == []
    assert len(seen) > 10
    assert not page.errors, page.errors


def test_owner_activity_search_and_download(page: Page) -> None:
    """Owner → Activity: search, and Download CSV gets exactly what the filters show."""
    p = page.page
    page.go("/owner?section=activity")
    expect(p.locator(".activity__table")).to_be_visible()
    p.get_by_role("searchbox", name="Search activity").fill("no-such-person@")
    expect(p.get_by_text("Nothing matches.")).to_be_visible()
    link = p.get_by_role("link", name="Download CSV")
    expect(link).to_have_attribute("href", "/api/v1/users/activity/export.csv?q=no-such-person%40")
    p.get_by_role("button", name="Clear").click()
    expect(p.locator(".activity__table tbody tr").first).to_be_visible()
    with p.expect_download() as got:
        p.get_by_role("link", name="Download CSV").click()
    path = got.value.path()
    assert path is not None
    text = path.read_text(encoding="utf-8-sig")
    assert text.startswith("When (UTC),Email,Has an account,What,Result") and "Log in" in text
    assert not page.errors, page.errors


@pytest.mark.parametrize(
    "section", ["users", "activity", "accounts", "email", "designs", "business", "themes", "ephemeral"]
)
def test_every_owner_tab_fits_the_window(page: Page, section: str) -> None:
    """Like every screen: nothing scrolls, and the panels end level just above the status bar."""
    p = page.page
    page.go(f"/owner?section={section}")
    p.locator(".owner .card").first.wait_for()
    p.wait_for_timeout(400)
    fit = p.evaluate(
        """() => {
          const main = document.querySelector('main');
          const cards = [...document.querySelectorAll('.owner .card')];
          return {
            page: main.scrollHeight - main.clientHeight,
            panels: cards.map((c) => c.scrollHeight - c.clientHeight),
            // Each column's last panel (one above another in a stack ends where the next starts).
            bottoms: [...new Set(cards
              .filter((c) => !c.nextElementSibling || !c.parentElement.classList.contains('fill-stack'))
              .map((c) => Math.round(c.getBoundingClientRect().bottom)))],
            gap: document.querySelector('.status-bar').getBoundingClientRect().top
              - Math.max(...cards.map((c) => c.getBoundingClientRect().bottom)),
          };
        }"""
    )
    assert fit["page"] <= 0 and all(n <= 1 for n in fit["panels"]), fit
    assert len(fit["bottoms"]) == 1 and 8 <= fit["gap"] <= 24, fit
    assert not page.errors, page.errors

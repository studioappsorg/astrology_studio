"""
AstrologyStudio ·
server/tests/test_ephemeris_helio.py

The Ephemeris page's heliocentric view: positions from ephemeralREST's heliocentric month,
cached with the geocentric one; a month cached before them is fetched again once.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from astrologystudio.config import Settings
from astrologystudio.db import connect

from .fake_ephemeral import FakeEphemeral


def _asked(fake: FakeEphemeral) -> int:
    return sum(1 for _, path in fake.calls if path == "/ephemeris")


def test_heliocentric_ephemeris(client: TestClient, ready: dict[str, str], fake: FakeEphemeral) -> None:
    geo = client.get("/api/v1/ephemeris", params={"year": 2003, "month": 4}, headers=ready).json()
    asked = _asked(fake)
    helio = client.get(
        "/api/v1/ephemeris", params={"year": 2003, "month": 4, "helio": True}, headers=ready
    ).json()
    assert _asked(fake) == asked, "both come with one fetch"
    assert geo["helio"] is False and helio["helio"] is True
    day = "2003-04-10"
    assert "moon" in geo["days"][day] and "moon" not in helio["days"][day]
    assert abs((helio["days"][day]["mars"]["lon"] - geo["days"][day]["mars"]["lon"]) % 360 - 180) < 1e-6
    assert helio["lunations"] == geo["lunations"]


def test_a_month_cached_before_heliocentric_is_fetched_again(
    client: TestClient, ready: dict[str, str], fake: FakeEphemeral, settings: Settings
) -> None:
    client.get("/api/v1/ephemeris", params={"year": 2004, "month": 2}, headers=ready)
    conn = connect(settings.database_path)
    conn.execute("UPDATE ephemeris_months SET helio = NULL WHERE year = 2004 AND month = 2")
    conn.commit()
    conn.close()
    asked = _asked(fake)
    client.get("/api/v1/ephemeris", params={"year": 2004, "month": 2}, headers=ready)
    assert _asked(fake) == asked, "geocentric still comes from the cache"
    page = client.get(
        "/api/v1/ephemeris", params={"year": 2004, "month": 2, "helio": True}, headers=ready
    ).json()
    assert _asked(fake) == asked + 1
    assert page["days"]["2004-02-01"]

"""
AstrologyStudio ·
server/tests/test_owner_lists.py

The owner's people and activity lists at scale: searching, filtering, sorting, a page at a time,
and downloading them as CSV (only the owner, and nothing a spreadsheet would run).

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import csv
import io

from fastapi.testclient import TestClient

from astrologystudio import audit
from astrologystudio.config import Settings
from astrologystudio.db import connect

from .conftest import PASSWORD


def _many(settings: Settings, count: int) -> None:
    """`count` people straight into the database (much quicker than the API for thousands)."""
    db = connect(settings.database_path)
    db.executemany(
        "INSERT INTO users (id, email, name, password_hash, is_owner, created_at) VALUES (?, ?, ?, '', 0, ?)",
        [
            (
                f"user_{n:04d}",
                f"person{n:04d}@example.com",
                f"Person {n:04d}",
                f"2026-06-01T{n // 3600:02d}:{n // 60 % 60:02d}:{n % 60:02d}.000Z",
            )
            for n in range(count)
        ],
    )
    db.execute("UPDATE users SET disabled_at = '2026-01-01T00:00:00.000Z' WHERE email LIKE 'person00%'")
    db.commit()


def _csv(response) -> list[list[str]]:  # type: ignore[no-untyped-def]
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"].startswith("attachment;")
    return list(csv.reader(io.StringIO(response.content.decode("utf-8-sig"))))


def test_thousands_of_people_search_and_page(
    client: TestClient, owner: dict[str, str], settings: Settings
) -> None:
    _many(settings, 2500)
    first = client.get("/api/v1/users?limit=20").json()
    assert first["total"] == 2501 and len(first["data"]) == 20
    page = client.get("/api/v1/users?limit=20&offset=2480").json()
    assert len(page["data"]) == 20 and page["data"][-1]["email"] == "person2499@example.com"

    found = client.get("/api/v1/users?q=PERSON 12&limit=50").json()
    assert found["total"] == 100 and {u["name"] for u in found["data"]} >= {"Person 1200", "Person 1209"}
    assert client.get("/api/v1/users?q=person0042@&limit=5").json()["total"] == 1
    assert client.get("/api/v1/users?q=100%25&limit=5").json()["total"] == 0, "% is taken literally"

    off = client.get("/api/v1/users?status=off&limit=5").json()
    assert off["total"] == 100 and all(u["disabled"] for u in off["data"])
    assert client.get("/api/v1/users?status=active&limit=1").json()["total"] == 2401

    by_name = client.get("/api/v1/users?sort=name&desc=true&limit=1").json()["data"][0]
    assert by_name["name"] == "Person 2499"
    never = client.get("/api/v1/users?sort=last_login&desc=true&limit=1").json()["data"][0]
    assert never["is_owner"], "only the owner has logged in; never logged in sorts last"


def test_people_download_follows_the_search(
    client: TestClient, owner: dict[str, str], settings: Settings
) -> None:
    _many(settings, 30)
    db = connect(settings.database_path)
    db.execute("UPDATE users SET name = '=HYPERLINK(\"http://x\")' WHERE email = 'person0010@example.com'")
    db.commit()
    rows = _csv(client.get("/api/v1/users/export.csv?q=person001"))
    head, body = rows[0], rows[1:]
    assert head[:3] == ["Name", "Email", "Role"] and "Calls today" in head
    assert [r[1] for r in body] == [f"person{n:04d}@example.com" for n in range(10, 20)]
    assert body[0][0].startswith("'="), "a formula is written as plain text"
    everyone = _csv(client.get("/api/v1/users/export.csv?sort=email"))
    assert len(everyone) == 32 and everyone[1][1] == "owner@example.com" and everyone[1][2] == "Owner"


def test_activity_search_dates_and_download(
    client: TestClient, owner: dict[str, str], settings: Settings
) -> None:
    db = connect(settings.database_path)
    rows = [
        (f"a{n}@example.com", f"2026-0{1 + n % 3}-15T03:00:00.000Z", f"10.0.0.{n % 7}", "login",
         "bad-password" if n % 5 == 0 else "success")
        for n in range(3000)
    ]  # fmt: skip
    db.executemany("INSERT INTO auth_events (email, at, ip, event, outcome) VALUES (?, ?, ?, ?, ?)", rows)
    db.commit()
    all_ = client.get("/api/v1/users/activity?limit=25").json()
    assert all_["total"] >= 3000 and len(all_["data"]) == 25
    assert client.get("/api/v1/users/activity?q=a1234@&limit=5").json()["total"] == 1
    assert client.get("/api/v1/users/activity?q=10.0.0.6&limit=5").json()["total"] == len(
        [r for r in rows if r[2] == "10.0.0.6"]
    )
    feb = client.get("/api/v1/users/activity?since=2026-02-01&until=2026-02-28&limit=5").json()
    assert feb["total"] == 1000
    failed = client.get(
        "/api/v1/users/activity?failures=true&event=login&since=2026-01-01&until=2026-03-31&limit=5"
    )
    assert failed.json()["total"] == 600
    assert client.get("/api/v1/users/activity?since=15/02/2026&limit=5").status_code == 422

    got = _csv(
        client.get("/api/v1/users/activity/export.csv?failures=true&since=2026-01-01&until=2026-03-31")
    )
    assert got[0] == audit.CSV_HEAD and len(got) == 601
    assert got[1][3] == "Log in" and got[1][4] == "Wrong password" and got[1][5] == "yes"


def test_only_the_owner_gets_the_lists_or_downloads(client: TestClient, owner: dict[str, str]) -> None:
    made = client.post(
        "/api/v1/users", json={"name": "Bea", "email": "bea@example.com", "password": PASSWORD}, headers=owner
    )
    bea = made.json()["id"]
    mine = _csv(client.get(f"/api/v1/users/{bea}/activity/export.csv"))
    assert mine[0] == audit.CSV_HEAD
    browser = TestClient(client.app)
    browser.post("/api/v1/auth/login", json={"email": "bea@example.com", "password": PASSWORD})
    for path in (
        "/users",
        "/users/export.csv",
        "/users/activity/export.csv",
        f"/users/{bea}/activity/export.csv",
    ):
        assert browser.get("/api/v1" + path).status_code == 403, path
    assert TestClient(client.app).get("/api/v1/users/export.csv").status_code == 401

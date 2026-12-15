"""
AstrologyStudio ·
server/astrologystudio/audit.py

The activity log: logins, codes, sign-ups, password and key changes, and what the owner does
to an account. Never a password, code, token or key (a key's prefix at most).

Kept for 12 months unless the owner chooses otherwise; deleted with the account, and part of
the person's own data download.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import json
import random
import sqlite3
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import Request

from .csvout import like
from .db import now
from .errors import ProblemError

RETENTION_SETTING = "activity_retention_months"
DEFAULT_RETENTION_MONTHS = 12
PAGE = 50

# Outcomes that aren't failures (the rest show under "Failures only").
OK = frozenset({
    "success", "requested", "completed", "by-person", "by-owner", "by-disabling", "code-skipped",
    "saved", "switched", "forgotten", "done",
})  # fmt: skip


def _client(request: Request | None) -> tuple[str, str]:
    if request is None:
        return "", ""
    ip = request.client.host if request.client else ""
    return ip, (request.headers.get("user-agent") or "")[:300]


def record(
    conn: sqlite3.Connection,
    request: Request | None,
    event: str,
    outcome: str,
    *,
    user_id: str | None = None,
    email: str = "",
    detail: str = "",
) -> None:
    """Write one event. Outside a transaction it's written at once (the connection autocommits),
    so a failed login is kept even though the request then fails."""
    ip, agent = _client(request)
    if user_id and not email:
        row = conn.execute("SELECT email FROM users WHERE id = ?", (user_id,)).fetchone()
        email = row["email"] if row else ""
    if user_id is None and email:
        row = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        user_id = row["id"] if row else None
    conn.execute(
        "INSERT INTO auth_events (user_id, email, at, ip, user_agent, event, outcome, detail)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (user_id, email, now(), ip, agent, event, outcome, detail[:300]),
    )
    if random.random() < 0.02:  # now and then, rather than on a timer
        prune(conn)


def retention_months(conn: sqlite3.Connection) -> int:
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (RETENTION_SETTING,)).fetchone()
    value = json.loads(row["value"]) if row else None
    return int(value) if isinstance(value, int) and value > 0 else DEFAULT_RETENTION_MONTHS


def prune(conn: sqlite3.Connection, moment: datetime | None = None) -> int:
    """Remove events older than the retention period. Returns how many went."""
    moment = moment or datetime.now(UTC)
    cutoff = moment - timedelta(days=31 * retention_months(conn))
    stamp = cutoff.isoformat(timespec="milliseconds").replace("+00:00", "Z")
    gone = conn.execute("DELETE FROM auth_events WHERE at < ?", (stamp,)).rowcount
    return int(gone)


def _public(row: sqlite3.Row, with_user: bool) -> dict[str, Any]:
    event = {k: row[k] for k in ("id", "at", "event", "outcome", "detail", "ip", "user_agent")}
    event["failed"] = row["outcome"] not in OK
    if with_user:
        event["user_id"] = row["user_id"]
        event["email"] = row["email"]
    return event


EVENTS = {
    "login": "Log in",
    "login_code": "Emailed code",
    "trusted_device": "Trusted browser",
    "registration": "Sign-up",
    "registration_complete": "Sign-up finished",
    "logout": "Log out",
    "session_ended": "Logged out",
    "password_changed": "Password changed",
    "password_reset": "Password reset",
    "key_saved": "Key saved",
    "key_switched": "Key switched",
    "key_forgotten": "Key forgotten",
    "key_replaced": "Key replaced",
    "key_shown": "Key shown",
    "reauth": "Confirmed it was them",
    "disabled": "Switched off",
    "enabled": "Switched on",
    "limits_changed": "Limits changed",
    "limit_reached": "Limit reached",
    "email_failed": "Email couldn't be sent",
}
"""What each event is called on screen and in downloads (the web app has the same list)."""

OUTCOMES = {
    "success": "OK",
    "bad-password": "Wrong password",
    "bad-code": "Wrong code",
    "throttled": "Too many tries",
    "disabled": "Account switched off",
    "password-not-set": "Password not set yet",
    "code-sent": "Code sent",
    "code-skipped": "Code skipped",
    "requested": "Asked for",
    "completed": "Done",
    "link-expired": "Link expired",
    "by-person": "By them",
    "by-owner": "By the owner",
    "by-disabling": "Switched off",
    "done": "Done",
    "not-saved": "Couldn't be saved",
    "hour": "This hour",
    "day": "Today",
    "week": "This week",
    "month": "This month",
}


def _filter(
    conn: sqlite3.Connection,
    *,
    user_id: str | None,
    every_user: bool,
    before: int | None = None,
    failures: bool = False,
    q: str = "",
    event: str = "",
    since: str = "",
    until: str = "",
) -> tuple[str, list[Any]]:
    """The WHERE clause for a list or a download. `q`: part of an email, address or detail;
    `since`/`until`: dates (YYYY-MM-DD, both included) in the site's time zone."""
    where: list[str] = []
    args: list[Any] = []
    if not every_user:
        where.append("user_id = ?")
        args.append(user_id)
    if before:
        where.append("id < ?")
        args.append(before)
    if failures:
        where.append(f"outcome NOT IN ({','.join('?' * len(OK))})")
        args.extend(sorted(OK))
    if q.strip():
        pattern = like(q.strip())
        where.append(
            "(lower(email) LIKE ? ESCAPE '\\' OR ip LIKE ? ESCAPE '\\' OR lower(detail) LIKE ? ESCAPE '\\')"
        )
        args += [pattern, pattern, pattern]
    if event:
        where.append("event = ?")
        args.append(event)
    if since:
        where.append("at >= ?")
        args.append(_day_start(conn, since))
    if until:
        where.append("at < ?")
        args.append(_day_start(conn, until, 1))
    return (" WHERE " + " AND ".join(where) if where else ""), args


def _day_start(conn: sqlite3.Connection, day: str, add: int = 0) -> str:
    """Midnight starting `day` (+ `add` days) in the site's time zone, as stored (UTC)."""
    from .limits import _zone

    try:
        start = datetime.strptime(day, "%Y-%m-%d") + timedelta(days=add)
    except ValueError:
        raise ProblemError(422, "bad-date", "Dates are YYYY-MM-DD", None) from None
    moment = start.replace(tzinfo=_zone(conn)).astimezone(UTC)
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def page(
    conn: sqlite3.Connection,
    *,
    user_id: str | None,
    before: int | None = None,
    failures: bool = False,
    every_user: bool = False,
    limit: int | None = None,
    offset: int = 0,
    q: str = "",
    event: str = "",
    since: str = "",
    until: str = "",
) -> dict[str, Any]:
    """Newest first, 50 at a time; `next` is the `before` for the next page (null at the end).
    With `limit`, that many from `offset` instead, with `total` (how many there are in all)."""
    where, args = _filter(
        conn, user_id=user_id, every_user=every_user, before=before, failures=failures,
        q=q, event=event, since=since, until=until,
    )  # fmt: skip
    sql = "SELECT * FROM auth_events" + where
    if limit is not None:
        total = conn.execute("SELECT COUNT(*) FROM auth_events" + where, args).fetchone()[0]
        found = conn.execute(sql + " ORDER BY id DESC LIMIT ? OFFSET ?", (*args, limit, offset))
        return {"data": [_public(r, every_user) for r in found], "total": total}
    rows = conn.execute(sql + " ORDER BY id DESC LIMIT ?", (*args, PAGE + 1)).fetchall()
    more = len(rows) > PAGE
    rows = rows[:PAGE]
    return {
        "data": [_public(r, every_user) for r in rows],
        "next": rows[-1]["id"] if more and rows else None,
    }


CSV_HEAD = [
    "When (UTC)",
    "Email",
    "Has an account",
    "What",
    "Result",
    "Failed",
    "Detail",
    "IP address",
    "Browser",
]


def csv_rows(
    conn: sqlite3.Connection,
    *,
    user_id: str | None,
    every_user: bool,
    failures: bool = False,
    q: str = "",
    event: str = "",
    since: str = "",
    until: str = "",
) -> Iterator[list[Any]]:
    """Every matching event, newest first, for a download (read a batch at a time)."""
    where, args = _filter(
        conn, user_id=user_id, every_user=every_user, failures=failures,
        q=q, event=event, since=since, until=until,
    )  # fmt: skip
    found = conn.execute("SELECT * FROM auth_events" + where + " ORDER BY id DESC", args)
    while batch := found.fetchmany(500):
        for r in batch:
            yield [
                r["at"],
                r["email"],
                "yes" if r["user_id"] else "no",
                EVENTS.get(r["event"], r["event"]),
                OUTCOMES.get(r["outcome"], r["outcome"]),
                "yes" if r["outcome"] not in OK else "",
                r["detail"],
                r["ip"],
                r["user_agent"],
            ]


def for_export(conn: sqlite3.Connection, user_id: str) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM auth_events WHERE user_id = ? ORDER BY id", (user_id,)).fetchall()
    return [_public(r, False) for r in rows]

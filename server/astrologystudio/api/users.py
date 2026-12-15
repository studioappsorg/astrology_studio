"""
AstrologyStudio ·
server/astrologystudio/api/users.py

/api/v1/users:

the people who can log in. Only the owner sees, adds or removes them.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import EmailStr, Field

from .. import accounts, audit, limits
from ..csvout import download, like
from ..db import now, transaction
from ..deps import Db, OwnerPrincipal
from ..errors import ProblemError, not_found
from ..schemas import Strict, normalise_email

router = APIRouter(prefix="/users", tags=["Users"])


class UserCreate(Strict):
    name: Annotated[str, Field(min_length=1, max_length=200)]
    email: EmailStr
    password: Annotated[str, Field(min_length=1, max_length=200)]
    """A starting password to pass on to them; they can change it after logging in."""


def _listed(row: sqlite3.Row) -> dict[str, Any]:
    """What the owner sees of someone: with whether they're switched off, and why."""
    return {
        **accounts.public_user(row),
        "disabled": bool(row["disabled_at"]),
        "disabled_at": row["disabled_at"],
        "disabled_reason": row["disabled_reason"],
    }


def _user(conn: sqlite3.Connection, user_id: str) -> sqlite3.Row:
    row: sqlite3.Row | None = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if row is None:
        raise not_found("User", user_id)
    return row


Status = Literal["all", "active", "off"]
Sort = Literal["name", "email", "joined", "last_login"]
SORTS = {"name": "lower(name)", "email": "email", "joined": "created_at", "last_login": "last_login_at"}


def _people(q: str, status: Status, signs_in: str) -> tuple[str, list[Any]]:
    """`q` matches part of a name or email."""
    where: list[str] = []
    args: list[Any] = []
    if q.strip():
        pattern = like(q.strip())
        where.append("(lower(name) LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')")
        args += [pattern, pattern]
    if status == "active":
        where.append("disabled_at IS NULL")
    elif status == "off":
        where.append("disabled_at IS NOT NULL")
    if signs_in in ("password", "ephemeral"):
        where.append("signs_in_with = ?")
        args.append(signs_in)
    return (" WHERE " + " AND ".join(where) if where else ""), args


def _order(sort: Sort, desc: bool) -> str:
    way = "DESC" if desc else "ASC"
    # Never logged in sorts last either way round; the id keeps pages steady.
    nulls = f"{SORTS[sort]} IS NULL, " if sort == "last_login" else ""
    return f" ORDER BY {nulls}{SORTS[sort]} {way}, id"


@router.get("", summary="List users: search, filter, sort, a page at a time")
def list_users(
    conn: Db,
    _: OwnerPrincipal,
    q: Annotated[str, Query(max_length=200)] = "",
    status: Status = "all",
    signs_in: Annotated[str, Query(max_length=20)] = "",
    sort: Sort = "joined",
    desc: bool = False,
    limit: Annotated[int, Query(ge=1, le=500)] | None = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> dict[str, Any]:
    """Without `limit`, everyone who matches."""
    where, args = _people(q, status, signs_in)
    total = conn.execute("SELECT COUNT(*) FROM users" + where, args).fetchone()[0]
    sql = "SELECT * FROM users" + where + _order(sort, desc)
    if limit is not None:
        rows = conn.execute(sql + " LIMIT ? OFFSET ?", (*args, limit, offset))
    else:
        rows = conn.execute(sql, args)
    return {"data": [_listed(r) for r in rows], "total": total}


PEOPLE_HEAD = [
    "Name", "Email", "Role", "Login", "Switched off at (UTC)", "Reason", "Logs in with", "Joined (UTC)",
    "Last login (UTC)", "Limits", "Calls this hour", "Calls today", "Calls this week", "Calls this month",
]  # fmt: skip


@router.get("/export.csv", summary="Download people as CSV (the same search, filters and order as the list)")
def export_users(
    conn: Db,
    _: OwnerPrincipal,
    q: Annotated[str, Query(max_length=200)] = "",
    status: Status = "all",
    signs_in: Annotated[str, Query(max_length=20)] = "",
    sort: Sort = "joined",
    desc: bool = False,
) -> Response:
    where, args = _people(q, status, signs_in)
    used = limits.used_now(conn)
    own = {r["user_id"] for r in conn.execute("SELECT user_id FROM user_limits")}
    found = conn.execute("SELECT * FROM users" + where + _order(sort, desc), args)

    def rows() -> Iterator[list[Any]]:
        while batch := found.fetchmany(500):
            for r in batch:
                calls = used.get(r["id"], {})
                yield [
                    r["name"],
                    r["email"],
                    "Owner" if r["is_owner"] else "",
                    "Switched off" if r["disabled_at"] else "Allowed",
                    r["disabled_at"] or "",
                    r["disabled_reason"] or "",
                    "ephemeralREST account" if r["signs_in_with"] == "ephemeral" else "Password here",
                    r["created_at"],
                    r["last_login_at"] or "",
                    "None" if r["is_owner"] else ("Own" if r["id"] in own else "Site defaults"),
                    *(calls.get(p, 0) for p in limits.PERIODS),
                ]

    return download("people", PEOPLE_HEAD, rows())


def _activity_filters(
    failures: bool = False,
    q: Annotated[str, Query(max_length=200)] = "",
    event: Annotated[str, Query(max_length=40)] = "",
    since: Annotated[str, Query(max_length=10)] = "",
    until: Annotated[str, Query(max_length=10)] = "",
) -> dict[str, Any]:
    """`q`: part of an email, IP address or detail; `since`/`until`: YYYY-MM-DD (both included)
    in the site's time zone."""
    return {"failures": failures, "q": q, "event": event, "since": since, "until": until}


ActivityFilters = Annotated[dict[str, Any], Depends(_activity_filters)]


@router.get("/activity", summary="Everyone's activity, newest first (with addresses that have no account)")
def all_activity(
    conn: Db,
    _: OwnerPrincipal,
    filters: ActivityFilters,
    before: int | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] | None = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> dict[str, Any]:
    return audit.page(
        conn, user_id=None, before=before, every_user=True, limit=limit, offset=offset, **filters
    )


@router.get("/activity/export.csv", summary="Download everyone's activity as CSV (the same filters)")
def export_activity(conn: Db, _: OwnerPrincipal, filters: ActivityFilters) -> Response:
    return download(
        "activity", audit.CSV_HEAD, audit.csv_rows(conn, user_id=None, every_user=True, **filters)
    )


@router.get("/{user_id}", summary="One person, for the user window")
def get_user(user_id: str, conn: Db, _: OwnerPrincipal) -> dict[str, Any]:
    """Their details, their key's prefix and ephemeralREST's own limits for it, and their limits
    here with what they've used."""
    row = _user(conn, user_id)
    key = conn.execute("SELECT prefix, identity FROM ephemeral_keys WHERE user_id = ?", (user_id,)).fetchone()
    identity = json.loads(key["identity"]) if key and key["identity"] else None
    own = limits.own_limits(conn, user_id)
    return {
        **_listed(row),
        "key_prefix": key["prefix"] if key else None,
        "ephemeral_limits": (identity or {}).get("rate_limits") if isinstance(identity, dict) else None,
        "limits": own,
        "uses_site_defaults": own is None,
        "site_defaults": limits.site_defaults(conn),
        "usage": limits.usage(conn, user_id),
    }


@router.get("/{user_id}/activity", summary="One person's activity, newest first")
def user_activity(
    user_id: str,
    conn: Db,
    _: OwnerPrincipal,
    filters: ActivityFilters,
    before: int | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] | None = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> dict[str, Any]:
    _user(conn, user_id)
    return audit.page(conn, user_id=user_id, before=before, limit=limit, offset=offset, **filters)


@router.get("/{user_id}/activity/export.csv", summary="Download one person's activity as CSV")
def export_user_activity(user_id: str, conn: Db, _: OwnerPrincipal, filters: ActivityFilters) -> Response:
    row = _user(conn, user_id)
    rows = audit.csv_rows(conn, user_id=user_id, every_user=False, **filters)
    return download("activity-" + row["id"], audit.CSV_HEAD, rows)


class StatusChange(Strict):
    enabled: bool
    reason: Annotated[str, Field(max_length=300)] = ""
    """Only the owner sees it. The person is told the same thing whatever it says."""


@router.put("/{user_id}/status", summary="Allow someone to log in, or switch their account off")
def set_status(
    user_id: str, body: StatusChange, request: Request, conn: Db, person: OwnerPrincipal
) -> dict[str, Any]:
    """Switching off ends their sessions at once and makes the next login ask for a code even on
    a trusted browser. Their charts, settings and ephemeralREST key are left as they are."""
    row = _user(conn, user_id)
    if not body.enabled and (row["is_owner"] or user_id == person.id):
        raise ProblemError(409, "cant-disable-owner", "The owner can't be switched off", None)
    reason = body.reason.strip()
    ended = 0
    with transaction(conn):
        if body.enabled:
            conn.execute(
                "UPDATE users SET disabled_at = NULL, disabled_by = NULL, disabled_reason = NULL"
                " WHERE id = ?",
                (user_id,),
            )
        else:
            conn.execute(
                "UPDATE users SET disabled_at = ?, disabled_by = ?, disabled_reason = ?, ignore_device = 1"
                " WHERE id = ?",
                (now(), person.id, reason or None, user_id),
            )
            ended = conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,)).rowcount
    was = bool(row["disabled_at"])
    if body.enabled != (not was):
        audit.record(
            conn,
            request,
            "enabled" if body.enabled else "disabled",
            "by-owner",
            user_id=user_id,
            detail=reason,
        )
        if not body.enabled and ended:
            audit.record(conn, request, "session_ended", "by-disabling", user_id=user_id)
        from .auth import _tell  # optional, off unless the owner switches it on in Email designs

        _tell(
            conn,
            request,
            user_id,
            "account_status",
            {"status": "switched on" if body.enabled else "switched off"},
        )
    return _listed(_user(conn, user_id))


class Limits(Strict):
    hour: Annotated[int, Field(ge=0, le=1_000_000)] | None = None
    day: Annotated[int, Field(ge=0, le=1_000_000)] | None = None
    week: Annotated[int, Field(ge=0, le=10_000_000)] | None = None
    month: Annotated[int, Field(ge=0, le=10_000_000)] | None = None


class UserLimits(Strict):
    use_site_defaults: bool = False
    limits: Limits = Field(default_factory=Limits)
    """Empty (null) for no limit in that period."""


@router.get("/{user_id}/limits", summary="Someone's limits, and what they've used")
def get_limits(user_id: str, conn: Db, _: OwnerPrincipal) -> dict[str, Any]:
    _user(conn, user_id)
    own = limits.own_limits(conn, user_id)
    return {"use_site_defaults": own is None, "limits": own, "usage": limits.usage(conn, user_id)}


@router.put("/{user_id}/limits", summary="Set someone's limits")
def set_limits(
    user_id: str, body: UserLimits, request: Request, conn: Db, _: OwnerPrincipal
) -> dict[str, Any]:
    row = _user(conn, user_id)
    if row["is_owner"]:
        raise ProblemError(409, "owner-unlimited", "The owner has no limits", None)
    values = None if body.use_site_defaults else body.limits.model_dump()
    with transaction(conn):
        limits.set_own_limits(conn, user_id, values)
    shown = (
        "site defaults"
        if values is None
        else ", ".join(f"{v} a {k}" for k, v in values.items() if v is not None) or "no limits"
    )
    audit.record(conn, request, "limits_changed", "by-owner", user_id=user_id, detail=shown)
    return get_limits(user_id, conn, _)


@router.post("", status_code=201, summary="Add a user")
def add_user(body: UserCreate, conn: Db, _: OwnerPrincipal) -> dict[str, Any]:
    email = normalise_email(body.email)
    problem = accounts.password_problem(body.password, email)
    if problem:
        raise ProblemError(422, "weak-password", "Choose a stronger password", problem)
    try:
        with transaction(conn):
            user_id = accounts.create_user(conn, email=email, name=body.name, password=body.password)
    except sqlite3.IntegrityError:
        raise ProblemError(409, "email-exists", "Already a user", f"{email} can already log in.") from None
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return accounts.public_user(row)


@router.delete("/{user_id}", status_code=204, summary="Remove a user")
def remove_user(user_id: str, conn: Db, person: OwnerPrincipal) -> Response:
    """Logs them out everywhere. You can't remove yourself, so there's always someone left."""
    if user_id == person.id:
        raise ProblemError(
            409, "cant-remove-self", "Can't remove yourself", "Ask another user to remove you."
        )
    with transaction(conn):
        if not conn.execute("DELETE FROM users WHERE id = ?", (user_id,)).rowcount:
            raise not_found("User", user_id)
    return Response(status_code=204)

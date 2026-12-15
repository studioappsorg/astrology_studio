"""
AstrologyStudio ·
server/astrologystudio/csvout.py

CSV downloads for the owner (people, activity), with a byte-order mark so Excel reads the
accents, and any cell a spreadsheet would run as a formula (=, +, -, @) made plain text.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import csv
import io
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Any

from fastapi import Response

FORMULA = ("=", "+", "-", "@", "\t", "\r")


def cell(value: Any) -> str:
    text = "" if value is None else str(value)
    return "'" + text if text.startswith(FORMULA) else text


def text(head: list[str], rows: Iterable[list[Any]]) -> str:
    out = io.StringIO()
    out.write("\ufeff")
    writer = csv.writer(out)
    writer.writerow(head)
    for row in rows:
        writer.writerow([cell(v) for v in row])
    return out.getvalue()


def download(name: str, head: list[str], rows: Iterable[list[Any]]) -> Response:
    """`name`-2026-12-15.csv. Written out in full while the request's database connection is
    open (tens of thousands of rows are a few megabytes)."""
    stamp = datetime.now(UTC).strftime("%Y-%m-%d")
    return Response(
        text(head, rows).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{name}-{stamp}.csv"',
            "Cache-Control": "no-store",
        },
    )


def like(text: str) -> str:
    """A LIKE pattern for "contains", with %, _ and \\ taken literally (ESCAPE '\\')."""
    escaped = text.lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"

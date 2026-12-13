"""
AstrologyStudio ·
server/astrologystudio/astro/relationships.py

Composite (midpoint) charts and the Davison time-and-space midpoint.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from .midpoints import midpoint


def composite_points(a: dict[str, dict[str, Any]], b: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Each body at the nearer midpoint of its two natal positions."""
    out = {}
    for key in a.keys() & b.keys():
        pa, pb = a[key], b[key]
        speeds = [s for s in (pa.get("speed"), pb.get("speed")) if isinstance(s, int | float)]
        out[key] = {
            "lon": midpoint(pa["lon"], pb["lon"]),
            "lat": (float(pa.get("lat") or 0) + float(pb.get("lat") or 0)) / 2.0,
            "speed": sum(speeds) / len(speeds) if len(speeds) == 2 else None,
            "decl": None,
            "ra": None,
            "retro": False,
        }
    return out


def composite_houses(
    a: list[float] | None, b: list[float] | None, house_system: str | None = None
) -> list[float] | None:
    """Cusp by cusp midpoints, kept in zodiac order.

    Every cusp has two midpoints, opposite each other, and taking the nearer one for each cusp
    on its own can put them out of order (the MC's nearer midpoint after the Ascendant's, say).
    So the composite MC is the nearer midpoint of the two MCs; the Ascendant is whichever of its
    two midpoints lies in the half of the zodiac after the MC (the eastern side), as usual for
    composite charts; and houses 11, 12, 2 and 3 are whichever of their two midpoints falls
    between the angles on either side. Houses 4 to 9 are opposite 10 to 3. Whole sign houses
    are the signs from the composite Ascendant's sign."""
    if not a or not b:
        return None
    cusps: dict[int, float] = {10: midpoint(a[9], b[9])}
    cusps[1] = _between(midpoint(a[0], b[0]), cusps[10], cusps[10] + 180.0)
    if house_system == "whole_sign":
        start = (cusps[1] // 30.0) * 30.0
        return [(start + 30.0 * i) % 360.0 for i in range(12)]
    for house, lo, hi in ((11, 10, 1), (12, 10, 1), (2, 1, 4), (3, 1, 4)):
        low = cusps[lo]
        high = cusps[hi] if hi in cusps else cusps[10] + 180.0
        cusps[house] = _between(midpoint(a[house - 1], b[house - 1]), low, high)
    for house in (10, 11, 12, 1, 2, 3):
        cusps[(house + 5) % 12 + 1] = (cusps[house] + 180.0) % 360.0
    return [cusps[i] % 360.0 for i in range(1, 13)]


def _between(point: float, low: float, high: float) -> float:
    """Of a midpoint and its opposite, the one on the arc from low forward to high (if
    neither, the one nearer that arc's middle)."""
    span = (high - low) % 360.0
    for p in (point % 360.0, (point + 180.0) % 360.0):
        if (p - low) % 360.0 <= span:
            return p
    middle = low + span / 2.0
    return min(
        (point % 360.0, (point + 180.0) % 360.0), key=lambda p: abs(((p - middle) + 180.0) % 360.0 - 180.0)
    )


def composite_angles(points: dict[str, dict[str, Any]], houses: list[float] | None) -> None:
    """Make the composite ASC and MC points the composite houses' ones (the nearer midpoints
    alone may be the opposite points)."""
    if not houses:
        return
    for key, lon in (("asc", houses[0]), ("mc", houses[9])):
        if key in points:
            points[key]["lon"] = lon


def davison_moment(a: datetime, b: datetime) -> datetime:
    return a + (b - a) / 2


def davison_place(lat_a: float, lon_a: float, lat_b: float, lon_b: float) -> tuple[float, float]:
    """Halfway in latitude, and halfway along the shorter way round in longitude."""
    d = (lon_b - lon_a) % 360.0
    if d > 180.0:
        d -= 360.0
    lon = lon_a + d / 2.0
    lon = (lon + 180.0) % 360.0 - 180.0
    return (lat_a + lat_b) / 2.0, lon

"""
AstrologyStudio ·
web/icons/make-icons.py

Draws the app's icons (home screen, browser tab, iPhone), the logo's ✶ in white on the accent
colour inside a chart wheel. Run it again after changing the design: python3 make-icons.py
(needs cairocffi: pip install cairocffi). The PNGs and SVG it writes are kept in the repository.

Copyright (c) 2026 Gavin Melhuish
MIT License; see LICENSE in the project root.
SPDX-License-Identifier: MIT
"""

from __future__ import annotations

import math
from pathlib import Path

import cairocffi as cairo

HERE = Path(__file__).resolve().parent
ACCENT = (0xB4 / 255, 0x53 / 255, 0x2F / 255)  # --ui-accent (light)
WHITE = (1, 1, 1)


def star_points(cx: float, cy: float, outer: float, inner: float, n: int = 6) -> list[tuple[float, float]]:
    pts = []
    for i in range(n * 2):
        r = outer if i % 2 == 0 else inner
        a = -math.pi / 2 + i * math.pi / n
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def draw(ctx: cairo.Context, size: float, *, safe: float, rounded: bool) -> None:
    """safe: how much of the icon the design may use (maskable icons keep to the middle 80%)."""
    if rounded:
        r = size * 0.22
        ctx.new_sub_path()
        ctx.arc(size - r, r, r, -math.pi / 2, 0)
        ctx.arc(size - r, size - r, r, 0, math.pi / 2)
        ctx.arc(r, size - r, r, math.pi / 2, math.pi)
        ctx.arc(r, r, r, math.pi, 3 * math.pi / 2)
        ctx.close_path()
    else:
        ctx.rectangle(0, 0, size, size)
    ctx.set_source_rgb(*ACCENT)
    ctx.fill()
    c = size / 2
    unit = size * safe / 2  # radius of the design
    ctx.set_source_rgb(*WHITE)
    # The wheel: an outer ring and twelve ticks between it and an inner ring.
    ctx.set_line_width(unit * 0.07)
    ctx.arc(c, c, unit * 0.86, 0, 2 * math.pi)
    ctx.stroke()
    ctx.set_line_width(unit * 0.035)
    ctx.arc(c, c, unit * 0.68, 0, 2 * math.pi)
    ctx.stroke()
    for i in range(12):
        a = i * math.pi / 6
        ctx.move_to(c + unit * 0.68 * math.cos(a), c + unit * 0.68 * math.sin(a))
        ctx.line_to(c + unit * 0.86 * math.cos(a), c + unit * 0.86 * math.sin(a))
    ctx.stroke()
    # The ✶ in the middle.
    pts = star_points(c, c, unit * 0.5, unit * 0.2)
    ctx.move_to(*pts[0])
    for p in pts[1:]:
        ctx.line_to(*p)
    ctx.close_path()
    ctx.fill()


def png(name: str, size: int, *, safe: float = 0.78, rounded: bool = False) -> None:
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    draw(cairo.Context(surface), size, safe=safe, rounded=rounded)
    surface.write_to_png(str(HERE / name))


def svg(name: str, size: int = 64) -> None:
    surface = cairo.SVGSurface(str(HERE / name), size, size)
    draw(cairo.Context(surface), size, safe=0.86, rounded=True)
    surface.finish()


if __name__ == "__main__":
    png("icon-192.png", 192, rounded=True)
    png("icon-512.png", 512, rounded=True)
    png("icon-maskable-512.png", 512, safe=0.62)  # full bleed; the design inside the safe zone
    png("apple-touch-icon.png", 180, safe=0.72)  # iOS rounds the corners itself
    png("favicon-32.png", 32, safe=0.95, rounded=True)
    svg("favicon.svg")

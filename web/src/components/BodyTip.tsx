/**
 * AstrologyStudio ·
 * web/src/components/BodyTip.tsx
 *
 * The card shown beside a body on the wheel or dial while the pointer is over it:
 *
 * its name, raw longitude (0–360°), zodiacal longitude and declination. Drawn inside the chart's
 * own SVG (600 across), kept within it, and never in the way of the pointer.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import type { Point } from '../api';
import { degrees, dm, zodiacLong } from '../astro';
import { retroMark } from '../fmt';

const W = 214;
const H = 86;
const SIZE = 600;

export interface Tip {
  key: string;
  point: Point;
  /** Where the body's symbol is, in the chart's own units. */
  x: number;
  y: number;
}

export function BodyTip({ tip, name }: { tip: Tip; name: string }) {
  const { point, x, y } = tip;
  // Beside the symbol, on whichever side has room.
  const left = x + 18 + W > SIZE - 4 ? x - 18 - W : x + 18;
  const top = Math.min(Math.max(y - H / 2, 4), SIZE - H - 4);
  const decl = point.decl;
  const rows: Array<[string, string]> = [
    ['Raw longitude', degrees(point.lon)],
    ['Zodiacal longitude', `${zodiacLong(point.lon)}${point.retro ? ` ${retroMark()}` : ''}`],
    ['Declination', decl === null || decl === undefined ? '—' : `${dm(Math.abs(decl))} ${decl < 0 ? 'S' : 'N'}`],
  ];
  return (
    <g class="body-tip" transform={`translate(${left} ${top})`} aria-hidden="true">
      <rect width={W} height={H} rx={8} class="body-tip__box" />
      <text x={12} y={21} class="body-tip__name">{name}</text>
      {rows.map(([label, value], i) => (
        <g key={label}>
          <text x={12} y={42 + i * 16} class="body-tip__label">{label}</text>
          <text x={W - 12} y={42 + i * 16} class="body-tip__value" text-anchor="end">{value}</text>
        </g>
      ))}
    </g>
  );
}

/** A body's name for people: "Sun", "Mean node". */
export function bodyName(key: string, label?: string): string {
  const name = label ?? key.replace(/_/g, ' ');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

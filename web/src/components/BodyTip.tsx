/**
 * AstrologyStudio ·
 * web/src/components/BodyTip.tsx
 *
 * The card shown beside a body on the wheel or dial while the pointer is over it:
 *
 * full ("Sun in Libra", raw longitude, zodiacal longitude as degree, sign, minutes, and
 * declination) or minimal (the name and its degree, sign and minutes on one line), as chosen in
 * My View → Charts & dials. Drawn inside the chart's own SVG (600 across), kept within it, and
 * never in the way of the pointer.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import type { Point } from '../api';
import { degrees, dm, norm, SIGN_GLYPHS, SIGNS, textGlyph } from '../astro';
import type { PlanetTips } from '../display';
import { retroMark } from '../fmt';

const SIZE = 600;

export interface Tip {
  key: string;
  point: Point;
  /** Where the body's symbol is, in the chart's own units. */
  x: number;
  y: number;
}

/** Degree, sign and minutes within the sign: 24° ♎ 16'. */
function Position({ lon, retro }: { lon: number; retro: boolean }) {
  const l = norm(lon);
  const sign = Math.floor(l / 30) % 12;
  const within = l - sign * 30;
  let deg = Math.floor(within);
  let min = Math.round((within - deg) * 60);
  if (min === 60) { deg += 1; min = 0; }
  return (
    <>
      {`${String(deg).padStart(2, '0')}° `}
      <tspan class="glyph body-tip__sign">{textGlyph(SIGN_GLYPHS[sign]!)}</tspan>
      {` ${String(min).padStart(2, '0')}'${retro ? ` ${retroMark()}` : ''}`}
    </>
  );
}

export function BodyTip({ tip, name, kind }: { tip: Tip; name: string; kind: PlanetTips }) {
  if (kind === 'none') return null;
  const { point, x, y } = tip;
  const sign = SIGNS[Math.floor(norm(point.lon) / 30) % 12];
  const minimal = kind === 'minimal';
  const W = minimal ? Math.max(120, name.length * 8 + 92) : 214;
  const H = minimal ? 32 : 86;
  // Beside the symbol, on whichever side has room.
  const left = x + 18 + W > SIZE - 4 ? x - 18 - W : x + 18;
  const top = Math.min(Math.max(y - H / 2, 4), SIZE - H - 4);
  if (minimal) {
    return (
      <g class="body-tip body-tip--minimal" transform={`translate(${left} ${top})`} aria-hidden="true">
        <rect width={W} height={H} rx={8} class="body-tip__box" />
        <text x={12} y={21} class="body-tip__name">{name}</text>
        <text x={W - 12} y={21} class="body-tip__value" text-anchor="end"><Position lon={point.lon} retro={point.retro} /></text>
      </g>
    );
  }
  const decl = point.decl;
  const rows: Array<[string, preact.ComponentChildren]> = [
    ['Raw longitude', degrees(point.lon)],
    ['Zodiacal longitude', <Position lon={point.lon} retro={point.retro} />],
    ['Declination', decl === null || decl === undefined ? '—' : `${dm(Math.abs(decl))} ${decl < 0 ? 'S' : 'N'}`],
  ];
  return (
    <g class="body-tip" transform={`translate(${left} ${top})`} aria-hidden="true">
      <rect width={W} height={H} rx={8} class="body-tip__box" />
      <text x={12} y={21} class="body-tip__name">{`${name} in ${sign}`}</text>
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

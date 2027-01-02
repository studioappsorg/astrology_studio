/**
 * AstrologyStudio ·
 * web/src/components/Wheel.tsx
 *
 * The chart wheel, drawn as SVG:
 *
 * zodiac, houses, one or two rings of bodies and, for one chart, its aspect lines, each with its
 * aspect's symbol in the middle unless switched off in My View → Aspects. Hovering a body shows
 * only its aspects. Each body is drawn as in the classic chart programs: its symbol, then its
 * degree, sign and minutes stacked towards the centre, with a tick at its place. With two charts
 * (a bi-wheel), chart 2 goes round chart 1 and the centre is left empty: no aspect lines.
 * The theme's design (design.ts) sets the proportions, the sign band and the scale.
 * The Ascendant sits at nine o'clock when there are houses; otherwise 0° Aries does. Colours come
 * from --wheel-* tokens.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useState } from 'preact/hooks';
import type { FoundAspect, Point } from '../api';
import { aspectStroke, bodyFill, signFill, useChartStyle, type ChartStyle, type LayoutOptions } from '../appearance';
import { ASPECT_INFO, element, norm, SIGN_GLYPHS, textGlyph } from '../astro';
import { SYMBOLS, type Design } from '../design';
import { spread } from '../geometry';

export { spread };
import { angleParts, retroMark } from '../fmt';
import { useLeaderLines, useLineGlyphs, usePlanetTips } from '../display';
import { useBodyLabels } from '../view';
import { BodyTip, bodyName, type Tip } from './BodyTip';

/** What a wheel layout can change (see appearance.py WHEEL_OPTIONS). */
export interface WheelOptions {
  sign_band: boolean;
  scale: '1' | '5' | 'none';
  houses: boolean;
  house_numbers: boolean;
  angles: 'badges' | 'lines';
  labels: 'deg' | 'degmin' | 'none';
  retro: boolean;
  aspects: 'all' | 'hard' | 'hover' | 'none';
  rings: 'compact' | 'roomy';
  glyphs: 'normal' | 'large';
}

export const WHEEL_DEFAULTS: WheelOptions = {
  sign_band: true, scale: '1', houses: true, house_numbers: true, angles: 'badges', labels: 'degmin', retro: true,
  aspects: 'all', rings: 'compact', glyphs: 'normal',
};

/** The options to draw with: what the layout says, then the design's own choices, then the usual ones. */
export const wheelOptions = (o?: LayoutOptions | null, d?: Design): WheelOptions => ({ ...WHEEL_DEFAULTS, ...d?.defaults, ...(o ?? {}) } as WheelOptions);

export interface WheelRing {
  points: Record<string, Point>;
  /** Which bodies to draw, in order. */
  keys: string[];
  label?: string;
}

interface WheelProps {
  rings: WheelRing[];
  houses: number[] | null;
  aspects: FoundAspect[];
  /** Draw these aspects instead: `a` is a body in `from`, `b` a body in the inner ring. */
  cross?: { aspects: FoundAspect[]; from: Record<string, Point>; fromKeys?: string[] } | null;
  glyphs: Record<string, string>;
  size?: number;
  /** Highlight one body (e.g. when hovering a table row). */
  focus?: string | null;
  onFocus?: (key: string | null) => void;
  title?: string;
  /** Which ring the aspects belong to (default 0, the innermost). */
  aspectRing?: number;
  /** Tint one ring's band, to show which chart is selected. */
  highlight?: number | null;
  /** Mark signs in the zodiac band (0 = Aries): the value is a style, such as "primary". */
  marks?: Record<number, string>;
  /** The layout's choices: rings, scale, labels and so on. */
  options?: LayoutOptions | null;
}

const C = 300;
const AXIS_DOT = 11;
/** With two charts the centre holds only the house numbers round an empty circle. */
const R_CENTRE_MANY = 48;

const ANGLE_KEYS = new Set(['asc', 'mc', 'vertex', 'east_point']);

/** The inside of the zodiac band (with no band, just inside the outer circle). */
const signIn = (o: WheelOptions, d: Design) => d.out - (o.sign_band ? d.band : 6);

/** The band each ring of bodies gets, for this many rings. */
function bandFor(ringCount: number, o: WheelOptions, d: Design): { inner: number; width: number; aspect: number } {
  const aspect = ringCount > 1 ? R_CENTRE_MANY : o.rings === 'roomy' ? d.aspectRoomy : d.aspect;
  const inner = aspect + d.numberRing;
  return { inner, width: (signIn(o, d) - 8 - inner) / Math.max(ringCount, 1), aspect };
}

/** The size of the bodies' symbols, in the wheel's own units (it is 600 across). */
function wheelGlyphSize(ringCount: number, o: WheelOptions, style: ChartStyle): number {
  const d = style.design;
  // The same in every design, unless the rings are too narrow for it.
  const base = Math.max(13, Math.min(SYMBOLS.wheel, bandFor(ringCount, o, d).width * 0.27));
  return base * (o.glyphs === 'large' ? SYMBOLS.large : 1) * style.glyphScale;
}

export function Wheel({ rings, houses: allHouses, aspects: allAspects, cross, glyphs, size, focus, onFocus, title, aspectRing = 0, highlight = null, marks, options }: WheelProps) {
  const style = useChartStyle();
  const d = style.design;
  const plain = d.key === 'studio';
  const o = wheelOptions(options, d);
  const [tip, setTip] = useState<Tip | null>(null);
  const labels = useBodyLabels();
  const [tips] = usePlanetTips();
  const R_SIGN_IN = signIn(o, d);
  const R_OUT = d.out;
  // Without houses drawn, the Ascendant still sits at nine o'clock.
  const houses = o.houses ? allHouses : null;
  // A bi-wheel's centre is left empty.
  const aspects = o.aspects === 'none' || rings.length > 1 ? []
    : o.aspects === 'hard' ? allAspects.filter((a) => ASPECT_INFO[a.aspect]?.kind === 'hard')
    : o.aspects === 'hover' ? allAspects.filter((a) => focus && (a.a === focus || a.b === focus))
    : allAspects;
  const sun = rings[0]?.points.sun?.lon;
  // The Ascendant itself, not the first cusp: with Whole Sign houses the first cusp is 0° of its sign.
  const ascPoint = rings[0]?.points.asc?.lon;
  const mcPoint = rings[0]?.points.mc?.lon;
  const asc = allHouses ? ascPoint ?? allHouses[0]! : ascPoint ?? 0;
  const band = bandFor(rings.length, o, d);
  const R_ASPECT = band.aspect;
  const angle = (lon: number) => ((180 + norm(lon - asc)) * Math.PI) / 180;
  const at = (lon: number, r: number): [number, number] => {
    const a = angle(lon);
    return [C + r * Math.cos(a), C - r * Math.sin(a)];
  };

  // Rings of bodies share the band between the zodiac and the aspect circle; ring 0 is innermost.
  const bandInner = band.inner;
  const bandWidth = band.width;
  const aspectOf = rings[aspectRing] ?? rings[0];

  return (
    <svg class={plain ? 'wheel' : `wheel wheel--design wheel--${d.key}`} viewBox="0 0 600 600" width={size} height={size} role="img" aria-label={title ?? 'Chart wheel'}>
      <circle cx={C} cy={C} r={R_OUT} class="wheel__bg" />
      {d.shadedHouses && houses && <HouseShades houses={houses} at={at} inner={R_ASPECT} outer={R_SIGN_IN} />}
      <ZodiacBand at={at} marks={marks} o={o} style={style} signInner={R_SIGN_IN} />
      {highlight !== null && rings.length > 1 && rings[highlight] && (
        <path class="wheel__ring-highlight" fill-rule="evenodd"
              d={annulus(bandInner + bandWidth * highlight, bandInner + bandWidth * (highlight + 1))} />
      )}
      {rings.map((_, i) => i > 0 && (
        <circle key={i} cx={C} cy={C} r={bandInner + bandWidth * i} class="wheel__ring-line" />
      ))}
      {d.cusps === 'full' && <circle cx={C} cy={C} r={bandInner} class="wheel__ring-line" />}
      <circle cx={C} cy={C} r={R_ASPECT} class="wheel__aspect-bg" />
      {houses && <Houses houses={houses} at={at} inner={R_ASPECT} outer={R_SIGN_IN} bandInner={bandInner} numbers={o.house_numbers} design={d}
                         angles={[ascPoint ?? houses[0]!, mcPoint ?? houses[9]!]} />}
      {rings.length > 1 ? null : cross ? (
        <AspectLines aspects={cross.aspects} points={rings[0]?.points ?? {}} from={cross.from} keys={new Set(rings[0]?.keys ?? [])}
                     fromKeys={new Set(cross.fromKeys ?? rings[1]?.keys ?? Object.keys(cross.from))} at={at} focus={focus ?? null} r={R_ASPECT} style={style} />
      ) : (
        <AspectLines aspects={aspects}
                     points={aspectOf?.points ?? {}} keys={new Set(aspectOf?.keys ?? [])} at={at} focus={focus ?? null} r={R_ASPECT} style={style} />
      )}
      {rings.map((ring, i) => (
        <BodyRing key={i} ring={allHouses ? { ...ring, keys: ring.keys.filter((k) => i > 0 || (k !== 'asc' && k !== 'mc')) } : ring}
                  top={i === rings.length - 1 ? R_SIGN_IN : bandInner + bandWidth * (i + 1)} bottom={bandInner + bandWidth * i} at={at} glyphs={glyphs}
                  focus={focus ?? null} onFocus={onFocus} ringIndex={i} o={o} style={style}
                  fontSize={wheelGlyphSize(rings.length, o, style)} sun={sun} onTip={setTip}
                  houses={houses} tinted={rings.length > 1 && highlight === i} />
      ))}
      {allHouses && (o.angles === 'lines'
        ? <AngleLines asc={ascPoint ?? allHouses[0]!} mc={mcPoint ?? allHouses[9]!} at={at} inner={R_ASPECT} out={R_OUT} tag={plain ? 9 : 13} />
        : !plain ? <AngleTags asc={ascPoint ?? allHouses[0]!} mc={mcPoint ?? allHouses[9]!} at={at} out={R_OUT} />
        : <Axes asc={ascPoint ?? allHouses[0]!} mc={mcPoint ?? allHouses[9]!} at={at} out={R_OUT} />)}
      {tip && <BodyTip tip={tip} name={bodyName(tip.key, labels(tip.key))} kind={tips} />}
    </svg>
  );
}

type At = (lon: number, r: number) => [number, number];

/** A ring between two radii, as one path (drawn with fill-rule evenodd). */
function annulus(inner: number, outer: number): string {
  const circle = (r: number) => `M${C - r} ${C} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
  return `${circle(outer)} ${circle(inner)}`;
}

function ZodiacBand({ at, marks, o, style, signInner: R_SIGN_IN }: { at: At; marks?: Record<number, string>; o: WheelOptions; style: ChartStyle; signInner: number }) {
  const d = style.design;
  const R_OUT = d.out;
  const sectors = [];
  // A thin coloured edge takes this much of the band, and moves the signs in to match.
  const edge = d.bandStyle === 'edge' ? 6 : 0;
  const ruled = d.scale === 'ruled' && o.sign_band && o.scale !== 'none' ? 9 : 0;
  for (let s = 0; s < 12; s++) {
    const start = s * 30;
    const [x1, y1] = at(start, R_OUT);
    const [x2, y2] = at(start + 30, R_OUT);
    const [x3, y3] = at(start + 30, R_SIGN_IN);
    const [x4, y4] = at(start, R_SIGN_IN);
    const [gx, gy] = at(start + 15, (R_OUT - edge + R_SIGN_IN + ruled) / 2 + (edge ? 3 : 0));
    if (!o.sign_band && !marks?.[s]) continue;
    sectors.push(
      <g key={s}>
        <path class={`wheel__sign wheel__sign--${['fire', 'earth', 'air', 'water'][s % 4]}${marks?.[s] ? ` is-marked is-marked--${marks[s]}` : ''}`}
              style={{ fill: o.sign_band && d.bandStyle === 'fill' ? signFill(style, s) : 'transparent' }}
              d={`M${x1} ${y1} A${R_OUT} ${R_OUT} 0 0 0 ${x2} ${y2} L${x3} ${y3} A${R_SIGN_IN} ${R_SIGN_IN} 0 0 1 ${x4} ${y4} Z`} />
        {o.sign_band && edge > 0 && <path class="wheel__sign-edge" style={{ fill: signFill(style, s) }} d={sector(at, start + 0.35, start + 29.65, R_OUT - edge, R_OUT)} />}
        {o.sign_band && <text x={gx} y={gy} class="wheel__sign-glyph"
                              style={{ fontSize: `${SYMBOLS.sign * style.glyphScale}px`,
                                ...(d.bandStyle !== 'fill' && style.signs === 'element' ? { fill: `var(--t-ink-${element(s)})` } : {}) }} dominant-baseline="central" text-anchor="middle">{SIGN_GLYPHS[s]}</text>}
      </g>,
    );
  }
  const ticks = [];
  for (let deg = 0; deg < 360; deg++) {
    if (o.scale === 'none' || (o.scale === '5' && deg % 5 !== 0)) continue;
    const [x1, y1] = at(deg, R_SIGN_IN);
    const [x2, y2] = at(deg, R_SIGN_IN - tickLength(deg, d, o));
    ticks.push(<line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} class="wheel__tick" />);
  }
  return <g>{sectors}{ticks}{ruled > 0 && <circle cx={C} cy={C} r={R_SIGN_IN + ruled} class="wheel__rule" />}<circle cx={C} cy={C} r={R_SIGN_IN} class="wheel__line" /><circle cx={C} cy={C} r={R_OUT} class="wheel__line" /></g>;
}

/** One stretch of a ring, from one longitude to another. */
function sector(at: At, from: number, to: number, inner: number, outer: number): string {
  const [x1, y1] = at(from, outer);
  const [x2, y2] = at(to, outer);
  const [x3, y3] = at(to, inner);
  const [x4, y4] = at(from, inner);
  const big = norm(to - from) > 180 ? 1 : 0;
  return `M${x1} ${y1} A${outer} ${outer} 0 ${big} 0 ${x2} ${y2} L${x3} ${y3} A${inner} ${inner} 0 ${big} 1 ${x4} ${y4} Z`;
}

/** How far a degree's tick reaches in from the sign band; negative where the scale is drawn out into it. */
function tickLength(deg: number, d: Design, o: WheelOptions): number {
  if (d.scale === 'out' && o.sign_band) return deg % 30 === 0 ? 0 : deg % 10 === 0 ? -7 : deg % 5 === 0 ? -5 : -2.5;
  if (d.scale === 'ruled' && o.sign_band) return deg % 5 === 0 ? -9 : -5;
  if (d.key !== 'studio' && o.scale === '5') return deg % 10 === 0 ? 6 : 3.5;
  return deg % 10 === 0 ? 9 : deg % 5 === 0 ? 6 : 3;
}

/** Every other house lightly shaded, from the first. */
function HouseShades({ houses, at, inner, outer }: { houses: number[]; at: At; inner: number; outer: number }) {
  return <g>{[0, 2, 4, 6, 8, 10].map((i) => <path key={i} class="wheel__house-shade" d={sector(at, houses[i]!, houses[i + 1]!, inner, outer)} />)}</g>;
}

function Houses({ houses, at, inner, outer, bandInner, numbers, design, angles }: {
  houses: number[]; at: At; inner: number; outer: number; bandInner: number; numbers: boolean; design: Design;
  /** The Ascendant's and the Midheaven's longitudes. */
  angles: [number, number];
}) {
  if (design.key !== 'studio') return <DesignHouses houses={houses} at={at} inner={inner} outer={outer} bandInner={bandInner} numbers={numbers} design={design} angles={angles} />;
  return (
    <g>
      {houses.map((cusp, i) => {
        const [x1, y1] = at(cusp, inner);
        const [x2, y2] = at(cusp, outer);
        const next = houses[(i + 1) % 12]!;
        const mid = cusp + norm(next - cusp) / 2;
        const [nx, ny] = at(mid, inner + 11);
        const angular = i % 3 === 0;
        return (
          <g key={i}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} class={angular ? 'wheel__cusp wheel__cusp--angle' : 'wheel__cusp'} />
            {numbers && <text x={nx} y={ny} class="wheel__house-number" dominant-baseline="central" text-anchor="middle">{i + 1}</text>}
          </g>
        );
      })}
      <circle cx={C} cy={C} r={bandInner} class="wheel__line" />
    </g>
  );
}

/** The newer designs' houses: strong lines on the angles themselves (which with Whole Sign or Equal
 * houses needn't be cusps), and the other cusps right across or as short marks. */
function DesignHouses({ houses, at, inner, outer, bandInner, numbers, design, angles }: {
  houses: number[]; at: At; inner: number; outer: number; bandInner: number; numbers: boolean; design: Design; angles: [number, number];
}) {
  const [asc, mc] = angles;
  const axes = [asc, mc, norm(asc + 180), norm(mc + 180)];
  const onAxis = (lon: number) => axes.some((a) => Math.abs(norm(lon - a + 180) - 180) < 0.05);
  const line = (lon: number, to: number, cls: string, key: string) => {
    const [x1, y1] = at(lon, inner);
    const [x2, y2] = at(lon, to);
    return <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} class={cls} />;
  };
  const arrow = (lon: number) => {
    const [x, y] = at(lon, outer);
    const [x1, y1] = at(lon - 1.7, outer - 13);
    const [x2, y2] = at(lon + 1.7, outer - 13);
    return `M${x} ${y} L${x1} ${y1} L${x2} ${y2} Z`;
  };
  return (
    <g>
      {houses.map((cusp, i) => !onAxis(cusp) && line(cusp, design.cusps === 'short' ? bandInner + 4 : outer, 'wheel__cusp', `c${i}`))}
      {axes.map((lon, i) => line(lon, outer, 'wheel__cusp wheel__axis-line', `a${i}`))}
      {design.arrows && [asc, mc].map((lon, i) => <path key={i} class="wheel__axis-arrow" d={arrow(lon)} />)}
      {numbers && houses.map((cusp, i) => {
        const [x, y] = at(cusp + norm(houses[(i + 1) % 12]! - cusp) / 2, (inner + bandInner) / 2);
        return <text key={`n${i}`} x={x} y={y} class="wheel__house-number" style={{ fontSize: `${design.houseNumber}px` }}
                     dominant-baseline="central" text-anchor="middle">{i + 1}</text>;
      })}
    </g>
  );
}

/** The angles' names just outside the wheel, AC and MC the stronger pair. */
function AngleTags({ asc, mc, at, out }: { asc: number; mc: number; at: At; out: number }) {
  const labels: Array<[number, string]> = [[asc, 'AC'], [mc, 'MC'], [norm(asc + 180), 'DC'], [norm(mc + 180), 'IC']];
  return (
    <g>
      {labels.map(([lon, label], i) => {
        const [x, y] = at(lon, out + 13);
        return <text key={label} x={x} y={y} class={`wheel__angle-name${i > 1 ? ' wheel__angle-name--far' : ''}`} dominant-baseline="central" text-anchor="middle">{label}</text>;
      })}
    </g>
  );
}

function Axes({ asc, mc, at, out: R_OUT }: { asc: number; mc: number; at: At; out: number }) {
  const labels: Array<[number, string]> = [[asc, 'AC'], [mc, 'MC'], [norm(asc + 180), 'DC'], [norm(mc + 180), 'IC']];
  return (
    <g>
      {labels.map(([lon, label]) => {
        const [x, y] = at(lon, R_OUT);
        return (
          <g key={label}>
            <circle cx={x} cy={y} r={AXIS_DOT} class="wheel__axis-dot" />
            <text x={x} y={y} class="wheel__axis-label" dominant-baseline="central" text-anchor="middle">{label}</text>
          </g>
        );
      })}
    </g>
  );
}

/** The angles as strong lines with small tags, instead of badges. */
function AngleLines({ asc, mc, at, inner, out: R_OUT, tag }: { asc: number; mc: number; at: At; inner: number; out: number; tag: number }) {
  const labels: Array<[number, string]> = [[asc, 'AC'], [mc, 'MC'], [norm(asc + 180), 'DC'], [norm(mc + 180), 'IC']];
  return (
    <g>
      {labels.map(([lon, label]) => {
        const [x1, y1] = at(lon, inner);
        const [x2, y2] = at(lon, R_OUT);
        const [tx, ty] = at(lon, R_OUT + tag);
        return (
          <g key={label}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} class="wheel__angle-line" />
            <text x={tx} y={ty} class="wheel__angle-tag" dominant-baseline="central" text-anchor="middle">{label}</text>
          </g>
        );
      })}
    </g>
  );
}

function AspectLines({ aspects, points, from, keys, fromKeys, at, focus, r, style }: {
  aspects: FoundAspect[]; points: Record<string, Point>; from?: Record<string, Point>; keys: Set<string>;
  fromKeys?: Set<string>; at: At; focus: string | null; r: number; style: ChartStyle;
}) {
  const [wantGlyphs] = useLineGlyphs();
  const design = style.design;
  const plain = design.key === 'studio';
  const showGlyphs = wantGlyphs && design.aspectSymbols;
  const source = from ?? points;
  const sourceKeys = fromKeys ?? keys;
  const lines = aspects.flatMap((a) => {
    if ((!from && a.aspect === 'conjunction') || !sourceKeys.has(a.a) || !keys.has(a.b)) return [];
    const pa = source[a.a];
    const pb = points[a.b];
    if (!pa || !pb) return [];
    // Hovering a body shows only its own aspects: the others are hidden, not faded.
    if (focus !== null && focus !== a.a && focus !== a.b) return [];
    const [x1, y1] = at(pa.lon, r);
    const [x2, y2] = at(pb.lon, r);
    return [{ a, x1, y1, x2, y2, dim: false }];
  });
  // Each aspect's symbol sits in the middle of its line. Where that's taken (every opposition
  // crosses the centre), it slides along the line to the nearest free place.
  const size = SYMBOLS.aspect * style.glyphScale;
  /** In the newer designs, the closer the aspect, the heavier and stronger its line. */
  const weight = (a: FoundAspect) => {
    if (!ASPECT_INFO[a.aspect]?.major) return { strokeWidth: 'calc(.9px * var(--lw))', strokeOpacity: 0.6 };
    const close = a.by_sign ? 0.5 : Math.max(0, 1 - a.orb / 8);
    return { strokeWidth: `calc(${((0.7 + 1.5 * close) * design.aspectWeight).toFixed(2)}px * var(--lw))`, strokeOpacity: 0.55 + 0.45 * close };
  };
  const placed: Array<[number, number]> = [];
  const marks = showGlyphs ? lines.map(({ x1, y1, x2, y2 }) => {
    for (const t of [0.5, 0.4, 0.6, 0.32, 0.68, 0.25, 0.75, 0.18, 0.82]) {
      const x = x1 + (x2 - x1) * t;
      const y = y1 + (y2 - y1) * t;
      if (placed.every(([px, py]) => Math.hypot(px - x, py - y) > size * 1.25)) {
        placed.push([x, y]);
        return [x, y] as const;
      }
    }
    return null; // nowhere free: the line alone
  }) : [];
  return (
    <g>
      {lines.map(({ a, x1, y1, x2, y2, dim }) => {
        const info = ASPECT_INFO[a.aspect];
        return (
          <line key={`${a.a}-${a.b}`} x1={x1} y1={y1} x2={x2} y2={y2}
                class={`wheel__aspect wheel__aspect--${info?.kind ?? 'neutral'}${info?.major ? '' : ' wheel__aspect--minor'}${dim ? ' is-dim' : ''}`}
                style={{ ...aspectStroke(style, a.aspect), strokeOpacity: dim ? 0.12 : a.by_sign ? 0.75 : Math.max(0.35, 1 - a.orb / 9), ...(plain ? {} : weight(a)) }}>
            <title>{a.by_sign ? `${a.a} ${info?.name ?? a.aspect} ${a.b} (by sign)` : `${a.a} ${info?.name ?? a.aspect} ${a.b} (orb ${a.orb.toFixed(1)}°)`}</title>
          </line>
        );
      })}
      {marks.map((m, i) => {
        if (!m) return null;
        const { a, dim } = lines[i]!;
        return (
          <g key={`g-${a.a}-${a.b}`} class={`wheel__aspect-glyph${dim ? ' is-dim' : ''}`} aria-hidden="true">
            <circle cx={m[0]} cy={m[1]} r={size * 0.62} class="wheel__aspect-glyph-bg" />
            <text x={m[0]} y={m[1]} class="glyph" font-size={size} text-anchor="middle" dominant-baseline="central"
                  fill={`var(--t-aspect-${a.aspect})`}>{textGlyph(ASPECT_INFO[a.aspect]?.glyph ?? '?')}</text>
          </g>
        );
      })}
    </g>
  );
}

/** One chart's bodies in its ring, between `bottom` and `top`: each body's tick at the top of the
 * ring, on its place, then its symbol, degree, sign and minutes towards the centre. Symbols that
 * would overlap are spread apart, their labels with them. */
function BodyRing({ ring, top, bottom, at, glyphs, focus, onFocus, ringIndex, o, style, fontSize, sun, onTip, houses, tinted }: {
  ring: WheelRing; top: number; bottom: number; at: At; glyphs: Record<string, string>;
  focus: string | null; onFocus?: (key: string | null) => void; ringIndex: number; o: WheelOptions; style: ChartStyle;
  fontSize: number; sun?: number; onTip?: (tip: Tip | null) => void;
  houses: number[] | null;
  /** The selected ring of a bi-wheel, whose band is tinted. */
  tinted: boolean;
}) {
  const design = style.design;
  const plain = design.key === 'studio';
  const keys = ring.keys.filter((k) => ring.points[k]);
  const lons = keys.map((k) => ring.points[k]!.lon);
  // The stack, from the top of the ring inwards: tick, symbol, degree, sign, minutes.
  const tick = 7;
  const seconds = angleParts(0)[1].length > 3;
  /** Degrees with seconds or decimals are wider than degrees and minutes, so they're spaced by
   * their own width, and a little smaller in a narrow ring. */
  const wide = o.labels === 'degmin' && (seconds || !angleParts(0)[1]);
  const small = fontSize * SYMBOLS.label * (wide && top - bottom < 100 ? 0.87 : 1);
  const glyphR = top - tick - 2 - fontSize * 0.55;
  const lines = o.labels === 'none' ? 0 : o.labels === 'deg' || (wide && !seconds) ? 2 : 3;
  /** Where the labels go: `across` is 1 where the stack runs across the page (3 and 9 o'clock),
   * so each label needs its width rather than its height, and 0 where it runs up and down. */
  const stack = (across: number) => {
    const degR = glyphR - fontSize * (0.55 + 0.15 * across) - small * (0.75 + 0.4 * across);
    const step = small * (1.1 + 0.7 * across);
    const wanted = [degR, degR - step, degR - 2 * step];
    let half = small * 0.6;
    if (wide) {
      // Side by side: half the symbol, then each label's width, a hair apart.
      const first = small * (seconds ? 1.7 : 2.95);
      const sign = small * 1.25;
      const last = seconds ? small * 2.45 : 0;
      const one = fontSize * 0.5 + 1.5 + first / 2;
      const two = one + first / 2 + 1 + sign / 2;
      const flat = [one, two, two + sign / 2 + 1 + last / 2];
      const upright = [0, 1, 2].map((i) => fontSize * 0.55 + small * (0.75 + 1.1 * i));
      flat.forEach((f, i) => { wanted[i] = glyphR - upright[i]! - (f - upright[i]!) * across; });
      half = (seconds ? last : sign) / 2 - small * 0.6;
    }
    // Kept inside the ring: a stack that would run past its inner edge is closed up.
    const last = wanted[Math.max(0, lines - 1)]!;
    const floor = bottom + small * 0.6 + half * across;
    if (!lines || last >= floor) return wanted;
    const k = Math.max(0.5, (glyphR - floor) / (glyphR - last));
    return wanted.map((r) => glyphR - (glyphR - r) * k) as unknown as typeof wanted;
  };
  const lowest = [glyphR, ...stack(wide ? 0 : 1)][wide && !seconds ? 1 : lines]!;
  // Far enough apart that neither the symbols nor the labels (about three characters) touch.
  const apart = Math.max(fontSize * 1.05 / glyphR, small * (!wide ? 1.9 : seconds ? 2.6 : 3.1) / Math.max(lowest, bottom + 4)) * (180 / Math.PI);
  const minGap = Math.min(apart, (360 / Math.max(keys.length, 1)) * 0.92);
  // A retrograde body needs room for its mark as well, as far as the circle allows.
  const mark = retroMark();
  const markSize = fontSize * (mark === 'R' ? 0.5 : 0.95);
  const isRetro = (k: string) => o.retro && ring.points[k]!.retro;
  const room = Math.max(0, 345 / Math.max(keys.length, 1) - minGap);
  const beside = Math.min(room, (fontSize * 0.5 / glyphR) * (180 / Math.PI));
  const shown = spread(lons, minGap, keys.map((k) => (isRetro(k) ? beside : 0)));
  // The tick always marks each body's place; the line from a symbol that's been moved aside back
  // to it only when switched on in My View → Charts & dials.
  const [leaders] = useLeaderLines();
  // The newer designs' house lines are strong enough to need a gap where a symbol or label sits on
  // one: each text is first drawn, thickened, in the background's colour. (Two texts rather than
  // paint-order, which some programs that open a saved SVG ignore.)
  const halos: Array<{ x: number; y: number; text: string; cls: string; size: number; shaded: boolean }> = [];
  const halo = (lon: number, r: number, text: string, cls: string, size: number) => haloAt(...at(lon, r), lon, text, cls, size);
  const haloAt = (x: number, y: number, lon: number, text: string, cls: string, size: number) => {
    if (plain) return;
    const house = houses?.findIndex((c, i) => norm(lon - c) < norm(houses[(i + 1) % 12]! - c)) ?? -1;
    halos.push({ x, y, text, cls, size, shaded: design.shadedHouses && house >= 0 && house % 2 === 0 });
  };
  const bodies = keys.map((key, i) => {
        const p = ring.points[key]!;
        const [tx1, ty1] = at(p.lon, top);
        const [tx2, ty2] = at(p.lon, top - tick);
        const [lx, ly] = at(shown[i]!, glyphR + fontSize * 0.5);
        const [gx, gy] = at(shown[i]!, glyphR);
        const [degR, signR, minR] = stack(Math.abs(at(shown[i]!, 1)[0] - C));
        const isAngle = ANGLE_KEYS.has(key) || /^[A-Za-z]/.test(glyphs[key] ?? '');
        const lon = norm(p.lon);
        const sign = Math.floor(lon / 30) % 12;
        const within = lon - sign * 30;
        // As My View has degrees; a layout that labels the degree alone has just that.
        const [whole, rest] = o.labels === 'degmin' ? angleParts(within) : [`${String(Math.floor(within)).padStart(2, '0')}°`, ''];
        const active = focus === key;
        const fill = ringIndex > 0 ? undefined : { '--body-fill': bodyFill(style, key, p.lon, sun) };
        const label = (r: number, text: string, cls: string, size: number, extra?: Record<string, string>) => {
          const [x, y] = at(shown[i]!, r);
          halo(shown[i]!, r, text, cls, size);
          return <text x={x} y={y} class={cls} style={{ fontSize: `${size}px`, ...extra }} dominant-baseline="central" text-anchor="middle">{text}</text>;
        };
        const glyph = textGlyph(glyphs[key] ?? key.slice(0, 2));
        const glyphClass = `wheel__glyph${isAngle ? ' wheel__glyph--angle' : ''}`;
        const glyphSize = isAngle ? fontSize * 0.62 : fontSize;
        halo(shown[i]!, glyphR, glyph, glyphClass, glyphSize);
        // The retrograde mark is always on the symbol's right: its lower right, or its upper right in
        // the two quarters of the wheel where the degree or the scale is at the lower right.
        const retro = isRetro(key);
        const raised = (C - gx) * (C - gy) > 0;
        const markX = gx + fontSize * 0.7;
        const markY = gy + fontSize * (raised ? -0.36 : 0.36);
        const markClass = `wheel__retro${mark === 'R' ? ' wheel__retro--letter' : ''}`;
        if (retro) haloAt(markX, markY, shown[i]!, mark, markClass, markSize);
        return (
          <g key={key} class={`wheel__body${active ? ' is-focus' : ''}${focus && !active ? ' is-dim' : ''}`} style={fill}
             onMouseEnter={() => { onFocus?.(key); onTip?.({ key, point: p, x: gx, y: gy }); }}
             onMouseLeave={() => { onFocus?.(null); onTip?.(null); }}>
            <line x1={tx1} y1={ty1} x2={tx2} y2={ty2} class="wheel__body-tick" />
            {leaders && Math.abs(norm(shown[i]! - p.lon + 180) - 180) > 1.5 && (
              <line x1={tx2} y1={ty2} x2={lx} y2={ly} class="wheel__leader" />
            )}
            <text x={gx} y={gy} class={glyphClass} style={{ fontSize: `${glyphSize}px` }}
                  dominant-baseline="central" text-anchor="middle">{glyph}</text>
            {retro && <text x={markX} y={markY} class={markClass} style={{ fontSize: `${markSize}px` }}
                            dominant-baseline="central" text-anchor="middle">{mark}</text>}
            {lines >= 1 && label(degR, whole, 'wheel__degree', whole.length > 3 ? small * 0.9 : small)}
            {lines >= 2 && label(signR, textGlyph(SIGN_GLYPHS[sign]!), 'wheel__body-sign glyph', small * 1.15, { fill: `var(--t-ink-${element(sign)}, var(--wheel-text))` })}
            {rest && label(minR, rest, 'wheel__degree wheel__minutes', small * (rest.length > 3 ? 0.78 : 0.92))}
          </g>
        );
      });
  return (
    <g class={`wheel__bodies wheel__bodies--ring-${ringIndex}`}>
      {halos.length > 0 && (
        <g class={`wheel__halos${tinted ? ' is-tinted' : ''}`} aria-hidden="true">
          {halos.map((h, i) => (
            <text key={i} x={h.x} y={h.y} class={`${h.cls} wheel__halo${h.shaded ? ' wheel__halo--shaded' : ''}`} style={{ fontSize: `${h.size}px` }}
                  dominant-baseline="central" text-anchor="middle">{h.text}</text>
          ))}
        </g>
      )}
      {bodies}
    </g>
  );
}

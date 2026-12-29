/**
 * AstrologyStudio ·
 * web/src/components/EbertinDial.tsx
 *
 * The dial in the plain black and white of the cosmobiology books (the Ebertin dial layout), in
 * the same colours whatever the theme.
 *
 * From the outside in: the fixed scale, numbered in dial degrees; an open track with each body
 * ticked to its exact place on the scales either side; the turning dial, which moves with the
 * pointer and reads both ways from its arrow, with wedges a quarter of the way round and a bar at
 * the far end of the axis; and an open centre with the axis and the lines joining the bodies
 * whose midpoint is on it. With two charts the track is shared: chart 1 beside the turning dial
 * and chart 2, in grey, beside the fixed scale.
 *
 * Dial.tsx owns the drawing's <svg> and the dragging of the pointer; this draws what's in it.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import type { ComponentChildren } from 'preact';
import { textGlyph } from '../astro';
import { sizeLabel, spread, steps } from '../geometry';
import type { Tip } from './BodyTip';
import type { DialOptions, DialRing } from './Dial';

const C = 300;
/** The fixed scale: the edge, then the ruled ring between `scale` and `inside`. */
const R = { edge: 291, numbers: 279.5, scale: 268, inside: 257, turning: 215, turningIn: 191, centre: 184, open: 180, hub: 32 };
const TICK = 11;

/** Where one chart's symbols go, how large they may be, and its ticks (each from one radius to another). */
interface Track { r: number; size: number; most: number; ticks: Array<[number, number]> }
const ALONE: Track = { r: 236, size: 26, most: 30, ticks: [[R.inside, 250], [R.turning, 221]] };
const FIRST: Track = { r: 226, size: 17.5, most: 19.5, ticks: [[R.turning, 217.5]] };
const SECOND: Track = { r: 245.6, size: 17.5, most: 19.5, ticks: [[R.inside, 254.5]] };
const BETWEEN = 235.5;

type At = (v: number, r: number) => [number, number];
const near = (v: number) => Math.abs(v - Math.round(v)) < 1e-9;
const plainNumber = (v: number) => sizeLabel(v).replace('°', '');

export function EbertinDial({ modulus, rings, pointer, selected, lines, options: o, at, glyphs, glyphScale, focus, onPick, onTip }: {
  modulus: number;
  /** As for the dial: chart 1 last. */
  rings: DialRing[];
  pointer: number;
  selected: number;
  /** The selected chart's pairs with a midpoint on the pointer, as exact dial positions. */
  lines: Array<[number, number]>;
  options: DialOptions;
  at: At;
  glyphs: Record<string, string>;
  glyphScale: number;
  focus: string | null;
  onPick?: (key: string) => void;
  onTip: (tip: Tip | null) => void;
}) {
  const [step, long] = steps(modulus, o.scale);
  const quarters = o.numbers === 'quarters';
  const turned: At = (v, r) => at(pointer + v, r);
  const line = (place: At, v: number, r1: number, r2: number, cls: string, key?: string) => {
    const [x1, y1] = place(v, r1);
    const [x2, y2] = place(v, r2);
    return <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} class={cls} />;
  };
  const number = (place: At, v: number, r: number, text: string, cls: string, key: string) => {
    const [x, y] = place(v, r);
    return <text key={key} x={x} y={y} class={`ebertin__number${cls}`} dominant-baseline="central" text-anchor="middle">{text}</text>;
  };
  /** A triangle with its point at `tip` and its base, `half` pixels either side, at `base`. */
  const wedge = (v: number, tip: number, base: number, half: number, key?: string) => {
    const spreadBy = ((half / base) / (2 * Math.PI)) * modulus;
    const [x, y] = turned(v, tip);
    const [x1, y1] = turned(v - spreadBy, base);
    const [x2, y2] = turned(v + spreadBy, base);
    return <path key={key} class="ebertin__wedge" d={`M${x} ${y} L${x1} ${y1} L${x2} ${y2} Z`} />;
  };

  const fixed: ComponentChildren[] = [];
  const turning: ComponentChildren[] = [];
  const isLong = (d: number) => near(d / long);
  const isQuarter = (d: number) => near((d / modulus) * 4);
  for (let i = 0; i < Math.round(modulus / step); i++) {
    const d = i * step;
    fixed.push(line(at, d, R.scale, R.scale - (isLong(d) ? TICK : 6), `ebertin__tick${isLong(d) ? ' ebertin__tick--long' : ''}`, `f${i}`));
  }
  for (let d = 0; d < modulus - 1e-9; d += quarters ? modulus / 4 : long) {
    fixed.push(number(at, d, R.numbers, plainNumber(d), `${near(d / (long * 3)) ? ' ebertin__number--main' : ''}${plainNumber(d).length > 2 ? ' ebertin__number--long' : ''}`, `n${d}`));
  }
  // The turning dial, both ways from the arrow to the far end of the axis.
  const far = modulus / 2;
  const reading = (R.turning + R.turningIn) / 2 - 3.5;
  for (let i = 1; i * step < far - 1e-9; i++) {
    for (const way of [1, -1]) {
      const d = i * step;
      turning.push(line(turned, way * d, R.turning, R.turning - (isLong(d) ? 9 : 5), 'ebertin__tick', `t${way * i}`));
      // Not where it would run into the far end's number.
      if (isLong(d) && (!quarters || isQuarter(d)) && ((far - d) / modulus) * 360 > 8) {
        turning.push(number(turned, way * d, reading, plainNumber(d), ' ebertin__number--turning', `tn${way * i}`));
      }
    }
  }

  const two = rings.length > 1;
  const trackOf = (i: number) => (!two ? ALONE : i === rings.length - 1 ? FIRST : SECOND);
  const chosen = rings[selected];
  const [hx, hy] = turned(0, R.open);
  const [tx, ty] = turned(far, R.open);
  return (
    <>
      <circle cx={C} cy={C} r={R.edge} class="ebertin__ground" />
      {two && <path class="ebertin__chosen" fill-rule="evenodd" d={selected === rings.length - 1 ? annulus(R.turning, BETWEEN) : annulus(BETWEEN, R.inside)} />}
      <circle cx={C} cy={C} r={R.scale} class="ebertin__ring" />
      <circle cx={C} cy={C} r={R.inside} class="ebertin__ring ebertin__ring--strong" />
      {two && <circle cx={C} cy={C} r={BETWEEN} class="ebertin__ring ebertin__ring--soft" />}
      {fixed}
      <circle cx={C} cy={C} r={R.turning} class="ebertin__ring ebertin__ring--heavy" />
      <circle cx={C} cy={C} r={R.turningIn} class="ebertin__ring" />
      <circle cx={C} cy={C} r={R.centre} class="ebertin__ring ebertin__ring--heavy" />
      <circle cx={C} cy={C} r={R.open} class="ebertin__ring" />
      {/* The axis across the centre, and the quarter axis at right angles to it. */}
      <g class="dial__pointer ebertin__pointer">
        <line x1={o.pointer === 'arrow' ? C : tx} y1={o.pointer === 'arrow' ? C : ty} x2={hx} y2={hy} />
      </g>
      {line(turned, modulus / 4, R.open, R.hub, 'ebertin__quarter')}
      {line(turned, -modulus / 4, R.open, R.hub, 'ebertin__quarter')}
      <g class="dial__midpoint-lines ebertin__midpoints">
        {lines.map(([a, b], i) => {
          const [x1, y1] = at(a, R.open - 2);
          const [x2, y2] = at(b, R.open - 2);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
      </g>
      {chosen?.keys.map((k) => chosen.points[k] && line(at, chosen.points[k]!.lon, R.open, R.open - 8, 'ebertin__mark', k))}
      <circle cx={C} cy={C} r={R.hub} class="ebertin__hub" />
      <text x={C} y={C} class="ebertin__size" dominant-baseline="central" text-anchor="middle">{sizeLabel(modulus)}</text>
      {turning}
      {/* A long one (22.5, 180) wouldn't fit beside the bar. */}
      {plainNumber(far).length <= 2 && number(turned, far, reading, plainNumber(far), ' ebertin__number--turning ebertin__number--main', 'far')}
      {line(turned, far, R.turning, R.turning - 9, 'ebertin__bar')}
      {wedge(modulus / 4, R.turning - TICK, R.turning, 6, 'q1')}
      {wedge(-modulus / 4, R.turning - TICK, R.turning, 6, 'q2')}
      {o.pointer !== 'line' && wedge(0, R.turning + 1, R.turningIn + 1.5, 11)}
      {rings.map((ring, i) => (
        <TrackBodies key={i} ring={ring} track={trackOf(i)} index={two && i < rings.length - 1 ? 1 : 0} modulus={modulus} at={at} glyphs={glyphs}
                     scale={glyphScale} focus={focus} onPick={onPick} onTip={onTip} />
      ))}
    </>
  );
}

function annulus(inner: number, outer: number): string {
  const circle = (r: number) => `M${C - r} ${C} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
  return `${circle(outer)} ${circle(inner)}`;
}

/** One chart's bodies on its track: symbols spread so none overlap, ticks at their exact places. */
function TrackBodies({ ring, track, index, modulus, at, glyphs, scale, focus, onPick, onTip }: {
  ring: DialRing; track: Track; index: number; modulus: number; at: At; glyphs: Record<string, string>; scale: number;
  focus: string | null; onPick?: (key: string) => void; onTip: (tip: Tip | null) => void;
}) {
  const keys = ring.keys.filter((k) => ring.points[k]);
  const size = Math.min(track.size * scale, track.most);
  const exact = keys.map((k) => ((ring.points[k]!.lon % modulus) + modulus) % modulus);
  const gap = Math.min(((size * 1.35) / track.r) * (180 / Math.PI), (360 / Math.max(keys.length, 1)) * 0.9);
  const shown = spread(exact.map((v) => (v / modulus) * 360), gap).map((v) => (v / 360) * modulus);
  return (
    <g class={`wheel__bodies dial__bodies ebertin__bodies wheel__bodies--ring-${index}`}>
      {keys.map((key, i) => {
        const glyph = glyphs[key] ?? key.slice(0, 2);
        const letters = /^[A-Za-z]/.test(glyph);
        const [x, y] = at(shown[i]!, track.r);
        return (
          <g key={key} class={`wheel__body dial__body${focus === key ? ' is-focus' : ''}`}
             onPointerDown={(e) => { e.stopPropagation(); onPick?.(key); }}
             onMouseEnter={() => onTip({ key, point: ring.points[key]!, x, y })} onMouseLeave={() => onTip(null)}>
            {track.ticks.map(([from, to]) => {
              const [x1, y1] = at(exact[i]!, from);
              const [x2, y2] = at(exact[i]!, to);
              return <line key={from} x1={x1} y1={y1} x2={x2} y2={y2} class="ebertin__mark" />;
            })}
            <text x={x} y={y} class={`wheel__glyph dial__glyph${letters ? ' wheel__glyph--angle' : ''}`}
                  style={{ fontSize: `${letters ? size * 0.56 : size}px` }} dominant-baseline="central" text-anchor="middle">{textGlyph(glyph)}</text>
          </g>
        );
      })}
    </g>
  );
}

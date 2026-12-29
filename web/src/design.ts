/**
 * AstrologyStudio ·
 * web/src/design.ts
 *
 * The chart designs: how a theme draws the wheel and the dial, as well as what it colours.
 *
 * "studio" is the original drawing. The other four (1.50) share one set of line weights and differ in
 * their sign band, symbol sizes and scale. A theme's design comes from the built-in theme it
 * started from, so a copy of Open is drawn like Open. All sizes are in the drawing's own units
 * (it is 600 across).
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

export type DesignKey = 'studio' | 'refined' | 'bold' | 'open' | 'instrument';

export interface Design {
  key: DesignKey;
  /** The outer circle, and the width of the sign band inside it. */
  out: number;
  band: number;
  /** The sign band: filled, a thin coloured edge, or only outlined. */
  bandStyle: 'fill' | 'edge' | 'outline';
  signSize: number;
  /** The aspect circle for one chart, in compact and roomy layouts, and the ring of house numbers round it. */
  aspect: number;
  aspectRoomy: number;
  numberRing: number;
  houseNumber: number;
  /** The bodies' symbols, how much a "large symbols" layout enlarges them, and their labels as a share of them. */
  glyph: number;
  large: number;
  label: number;
  /** Where the degree scale is drawn: inwards, out into the sign band, or in a ruled ring. */
  scale: 'in' | 'out' | 'ruled';
  /** House cusps between the angles: right across, or short marks by the aspect circle. */
  cusps: 'full' | 'short';
  shadedHouses: boolean;
  arrows: boolean;
  aspectSymbols: boolean;
  aspectWeight: number;
  /** What the standard layouts mean in this design, where it differs. */
  defaults: { scale?: '5'; labels?: 'deg'; numbers?: 'spaced' };
}

const NEW = {
  out: 276, band: 40, bandStyle: 'fill', signSize: 25, aspect: 108, aspectRoomy: 84, numberRing: 18, houseNumber: 11.5,
  glyph: 25, large: 1.2, label: 0.488, scale: 'in', cusps: 'full', shadedHouses: false, arrows: false,
  aspectSymbols: true, aspectWeight: 1, defaults: {},
} as const;

export const DESIGNS: Record<DesignKey, Design> = {
  studio: {
    ...NEW, key: 'studio', out: 285, signSize: 20, aspect: 138, aspectRoomy: 116, numberRing: 16, houseNumber: 11,
    glyph: 20, label: 0.56,
  },
  refined: { ...NEW, key: 'refined', bandStyle: 'edge', signSize: 24, scale: 'out' },
  bold: { ...NEW, key: 'bold', signSize: 27, aspectWeight: 1.25, defaults: { scale: '5', numbers: 'spaced' } },
  open: {
    ...NEW, key: 'open', band: 36, bandStyle: 'outline', signSize: 26, aspect: 118, glyph: 30, large: 1.1, cusps: 'short',
    aspectSymbols: false, aspectWeight: 1.1, defaults: { scale: '5', labels: 'deg', numbers: 'spaced' },
  },
  instrument: { ...NEW, key: 'instrument', band: 44, signSize: 24, scale: 'ruled', shadedHouses: true, arrows: true },
};

export const designOf = (key?: string | null): Design => DESIGNS[key as DesignKey] ?? DESIGNS.studio;

/**
 * A layout's options as the wheel or dial should draw them. The built-in layouts leave a design's
 * own scale, numbers and (Default layout) labels to it; what someone chose in their own layout
 * always stands.
 */
export function drawnOptions(layout: { id: string; kind: string; options: Record<string, string | boolean> }): Record<string, string | boolean> {
  if (layout.kind !== 'builtin') return layout.options;
  const options = { ...layout.options };
  if (options.scale === '1') delete options.scale;
  if (options.numbers === 'all') delete options.numbers;
  if (layout.id.endsWith(':default')) delete options.labels;
  return options;
}

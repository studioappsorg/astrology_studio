/**
 * AstrologyStudio ·
 * web/src/design.ts
 *
 * The chart designs: how a theme draws the wheel and the dial, as well as what it colours.
 *
 * "studio" is the original drawing, which Classic, Monochrome and High contrast use. The other four
 * (1.50) share one set of line weights and differ in their sign band and scale. Symbols are the same
 * size in every design (SYMBOLS), so the size chosen in My View means the same in every theme.
 * A theme's design comes from the built-in theme it started from, so a copy of Open is drawn like
 * Open. All sizes are in the drawing's own units (it is 600 across).
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

export type DesignKey = 'studio' | 'refined' | 'bold' | 'open' | 'instrument';

/** The symbols' sizes in every design, at My View's Medium, before a layout's "large symbols". */
export const SYMBOLS = {
  /** Bodies and signs on the wheel, and bodies on the dial. */
  wheel: 20, sign: 20, dial: 19, aspect: 12,
  /** The labels under a body (degree, sign, minutes), as a share of its symbol. */
  label: 0.56,
  /** How much a layout with large symbols enlarges the bodies. */
  large: 1.2,
} as const;

export interface Design {
  key: DesignKey;
  /** The outer circle, and the width of the sign band inside it. */
  out: number;
  band: number;
  /** The sign band: filled, a thin coloured edge, or only outlined. */
  bandStyle: 'fill' | 'edge' | 'outline';
  /** The aspect circle for one chart, in compact and roomy layouts, and the ring of house numbers round it. */
  aspect: number;
  aspectRoomy: number;
  numberRing: number;
  houseNumber: number;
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
  out: 276, band: 40, bandStyle: 'fill', aspect: 126, aspectRoomy: 104, numberRing: 18, houseNumber: 11.5,
  scale: 'in', cusps: 'full', shadedHouses: false, arrows: false,
  aspectSymbols: true, aspectWeight: 1, defaults: {},
} as const;

export const DESIGNS: Record<DesignKey, Design> = {
  studio: {
    ...NEW, key: 'studio', out: 285, aspect: 138, aspectRoomy: 116, numberRing: 16, houseNumber: 11,
  },
  refined: { ...NEW, key: 'refined', bandStyle: 'edge', scale: 'out' },
  bold: { ...NEW, key: 'bold', aspectWeight: 1.25, defaults: { scale: '5', numbers: 'spaced' } },
  open: {
    ...NEW, key: 'open', band: 36, bandStyle: 'outline', aspect: 130, cusps: 'short',
    aspectSymbols: false, aspectWeight: 1.1, defaults: { scale: '5', labels: 'deg', numbers: 'spaced' },
  },
  instrument: { ...NEW, key: 'instrument', band: 44, aspect: 122, scale: 'ruled', shadedHouses: true, arrows: true },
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

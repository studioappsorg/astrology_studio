/**
 * AstrologyStudio ·
 * web/src/palette.ts
 *
 * The Studio Apps palettes (as in StudioHub's look.js): the light and dark backgrounds, the
 * accent colours, and the sums that turn a choice into every --ui-* colour, with every text colour
 * meeting WCAG AA (4.5:1; tests/look.test.ts checks). No browser needed; look.ts puts it on the page.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

export type Mode = 'light' | 'dark';
export interface Look { light: string; dark: string; accent: string }

interface Background { name: string; bg: string; surface: string; hover: string; border: string; input: string; text: string; label: string; muted: string }

/** A first choice: AstrologyStudio's accent, on Studio Apps' usual backgrounds. */
export const STANDARD: Look = { light: 'linen', dark: 'navy', accent: 'app' };

export const BACKGROUNDS: Record<Mode, Record<string, Background>> = {
  light: {
    linen: { name: 'Linen', bg: '#f1ece2', surface: '#faf7f1', hover: '#f2ede3', border: '#e2d9c8', input: '#d5cab6', text: '#2f2a22', label: '#5c5244', muted: '#6b6050' },
    white: { name: 'White', bg: '#f7f7f8', surface: '#ffffff', hover: '#f0f1f3', border: '#e2e4e8', input: '#cdd1d8', text: '#22252b', label: '#4a505b', muted: '#5f6672' },
    mist: { name: 'Mist', bg: '#e6ecf2', surface: '#f6f9fb', hover: '#eaf0f5', border: '#d2dce6', input: '#bccad7', text: '#212b36', label: '#44525f', muted: '#54616e' },
  },
  dark: {
    navy: { name: 'Navy', bg: '#172338', surface: '#1f2e4a', hover: '#283a5a', border: '#31446a', input: '#435a85', text: '#e9eef8', label: '#c2cde2', muted: '#9dabc6' },
    charcoal: { name: 'Charcoal', bg: '#1e1f22', surface: '#292b2f', hover: '#34373c', border: '#404349', input: '#565a62', text: '#ededee', label: '#c9cacd', muted: '#a9abb0' },
    black: { name: 'Black', bg: '#0b0c0e', surface: '#16181b', hover: '#212327', border: '#2c2f34', input: '#464a51', text: '#ececee', label: '#c4c6ca', muted: '#9a9da3' },
  },
};

export const ACCENTS: Array<[string, string]> = [
  ['d64541', 'Red'], ['f58220', 'Orange'], ['e5a50a', 'Amber'], ['2e8b57', 'Green'], ['1f8a8a', 'Teal'], ['2d9cdb', 'Sky'],
  ['4768da', 'Blue'], ['5b4fcf', 'Indigo'], ['8e44ad', 'Purple'], ['d6478f', 'Pink'], ['a34d26', 'Rust'], ['5d6b7e', 'Slate'],
];
/** AstrologyStudio's own accent, light and dark, for 'app'. */
const OWN_ACCENT: Record<Mode, string> = { light: '#b4532f', dark: '#d36e47' };

const STATUS: Record<Mode, Record<string, string>> = {
  light: { danger: '#b02f27', success: '#1d6b41' },
  dark: { danger: '#f4a69f', success: '#86d6a8' },
};

// ---- Colour sums (as in StudioHub's look.js) --------------------------------------------------

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
function mix(a: string, b: string, share: number): string {
  const x = rgb(a), y = rgb(b);
  return `#${x.map((v, i) => `0${Math.round(v + (y[i]! - v) * share).toString(16)}`.slice(-2)).join('')}`;
}
function brightness(hex: string): number {
  const c = rgb(hex).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
export function contrast(a: string, b: string): number {
  const x = brightness(a), y = brightness(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** `colour`, moved towards `to` only as far as it takes to stand out from every one of `from`. */
function until(colour: string, to: string, from: string[], ratio: number): string {
  for (let i = 0; i <= 50; i++) {
    const tried = mix(colour, to, i / 50);
    if (from.every((f) => contrast(tried, f) >= ratio)) return tried;
  }
  return to;
}

const INK = '#17130d';
function accentTones(accent: string, p: Background, mode: Mode): Record<string, string> {
  const away = mode === 'dark' ? '#ffffff' : '#000000';
  let fill = until(accent, away, [p.surface], 2);
  let on = contrast('#ffffff', fill) >= 4.5 ? '#ffffff' : INK;
  if (contrast(on, fill) < 4.5) { on = '#ffffff'; fill = until(fill, '#000000', [on], 4.5); }
  let hover = mix(fill, '#000000', 0.14);
  if (contrast(on, hover) < 4.5) hover = mix(fill, '#ffffff', 0.18);
  const soft = mix(p.surface, accent, mode === 'dark' ? 0.22 : 0.13);
  const text = until(accent, away, [p.bg, p.surface, p.hover, soft], 4.5);
  return { 'accent': fill, 'accent-hover': hover, 'on-accent': on, 'accent-soft': soft, 'accent-text': text, 'link': text, 'focus': `${fill}4d` };
}

/** Every --ui-* colour for a look, in light or dark. */
export function tokens(look: Look, mode: Mode): Record<string, string> {
  const p = BACKGROUNDS[mode][look[mode]] ?? Object.values(BACKGROUNDS[mode])[0]!;
  const t: Record<string, string> = {
    'bg': p.bg, 'surface': p.surface, 'surface-hover': p.hover, 'border': p.border, 'input-border': p.input,
    'text': p.text, 'label': p.label, 'muted': p.muted, 'scrollbar': `${p.text}38`, 'scrollbar-hover': `${p.text}6b`,
  };
  for (const [k, v] of Object.entries(STATUS[mode])) {
    t[k] = v;
    t[`${k}-soft`] = mix(p.surface, v, mode === 'dark' ? 0.16 : 0.1);
  }
  return { ...t, ...accentTones(look.accent === 'app' ? OWN_ACCENT[mode] : `#${look.accent}`, p, mode) };
}

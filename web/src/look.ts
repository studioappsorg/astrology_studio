/**
 * AstrologyStudio ·
 * web/src/look.ts
 *
 * Your own colours for the app (the palette button beside light/dark in the title bar):
 *
 * the same palettes as the Studio Apps (StudioHub's Appearance): a light background, a dark
 * background and one accent colour. The hover, link, highlight and button-text colours are worked
 * out from the accent for the background they're on, so every text colour meets WCAG AA (4.5:1).
 * The chart's own colours come from its theme (My View → Appearance) and aren't changed.
 *
 * Kept per person with the other remembered choices (`look`); none chosen leaves AstrologyStudio's
 * own colours.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { BACKGROUNDS, tokens, type Look } from './palette';
import { getPref, onPrefChange, setPref } from './prefs';

export { ACCENTS, BACKGROUNDS, contrast, STANDARD, tokens, type Look, type Mode } from './palette';

export const LOOK_KEY = 'look';

const vars = (t: Record<string, string>) => Object.entries(t).map(([k, v]) => `--ui-${k}:${v}`).join(';');

/** Puts a look on the page (null: AstrologyStudio's own colours). */
export function applyLook(look: Look | null): void {
  let el = document.getElementById('look') as HTMLStyleElement | null;
  if (!look) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('style');
    el.id = 'look';
    document.head.appendChild(el);
  }
  el.textContent = `:root:root:root{${vars(tokens(look, 'light'))}}\n:root:root:root[data-theme="dark"]{${vars(tokens(look, 'dark'))}}`;
}

export const isLook = (v: unknown): v is Look | null => v === null || (
  typeof v === 'object' && v !== null
  && typeof (v as Look).light === 'string' && (v as Look).light in BACKGROUNDS.light
  && typeof (v as Look).dark === 'string' && (v as Look).dark in BACKGROUNDS.dark
  && typeof (v as Look).accent === 'string' && /^(app|[0-9a-f]{6})$/.test((v as Look).accent));

export const currentLook = (): Look | null => getPref<Look | null>(LOOK_KEY, null, isLook);

/** Your choice: shown at once and remembered (null: back to the standard colours). */
export function chooseLook(look: Look | null): void {
  applyLook(look);
  setPref(LOOK_KEY, look);
}

// Changes made in another tab, and logging in or out, put the right colours on.
if (typeof window !== 'undefined') onPrefChange(LOOK_KEY, () => applyLook(currentLook()));

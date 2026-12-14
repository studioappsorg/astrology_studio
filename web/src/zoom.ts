/**
 * AstrologyStudio ·
 * web/src/zoom.ts
 *
 * The app's zoom (Text size, or Fit to screen): the body is scaled with CSS zoom. Positions read
 * from the screen (getBoundingClientRect, the pointer's clientX/Y, innerWidth/innerHeight) are in
 * the window's pixels; sizes set in styles are in the app's own, smaller or larger by the zoom.
 * These turn one into the other.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

/** How much the app is scaled (1 at 100%). */
export function zoom(): number {
  if (typeof document === 'undefined') return 1;
  return parseFloat(document.body.style.zoom) || 1;
}

/** A length measured on the screen, in the app's own pixels (for a style). */
export const toCss = (windowPx: number): number => windowPx / zoom();

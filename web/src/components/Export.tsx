/**
 * AstrologyStudio ·
 * web/src/components/Export.tsx
 *
 * Saving a wheel or dial as an SVG or PNG file. The drawing takes its colours from the
 * page's styles, so they're copied onto each element before it leaves the page: it's the wheel or
 * dial as it's drawn at that moment. The saved picture has the chart cards' details in the top
 * corners (chart 1 on the left, chart 2 on the right), without the cards' frames, and the
 * branding in the bottom right corner: the owner's logo, or AstrologyStudio's name without one.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import type { RefObject } from 'preact';
import { tokenVars, useAppearance, type Theme } from '../appearance';
import { currentLogo } from '../branding';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** The chart is drawn 600 units across; the bands above and below are in the same units. */
const SIZE = 600;
const MARGIN = 18;
const NAME_PX = 16;
const LINE_PX = 11.5;
const LOGO = { width: 170, height: 40 };
const BRAND_PX = 15;
const WHITE = 'rgb(255, 255, 255)';

/** A chart named in a top corner of a saved picture, as on its card. */
export interface ExportChart {
  name: string;
  /** "12 Jun 1985 - 02:30 pm", or what it is. */
  when: string;
  where: string;
  /** Its zodiac, when it isn't the usual tropical one. */
  zodiac?: string;
}

const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-opacity', 'stroke-linejoin', 'fill-opacity', 'opacity',
  'font-size', 'font-family', 'font-weight', 'letter-spacing'] as const;

let fontFace: Promise<string> | null = null;

/** The symbol font as an @font-face rule with the file inlined, so a saved chart draws the same
 * symbols anywhere (and so the PNG, drawn from the SVG as an image, can use it at all). */
function symbolFontFace(): Promise<string> {
  fontFace ??= fetch('/fonts/StudioAstroGlyphs.woff2')
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((buffer) => {
      let binary = '';
      const bytes = new Uint8Array(buffer);
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return `@font-face { font-family: "Studio Astro Glyphs"; src: url(data:font/woff2;base64,${btoa(binary)}) format("woff2"); }`;
    })
    .catch(() => {
      fontFace = null; // try again next time; meanwhile the system symbol fonts stand in
      return '';
    });
  return fontFace;
}

const portable = new Map<string, string>();

/**
 * A colour every SVG viewer understands. Browsers report mixed colours as color(srgb …), which
 * Inkscape, Illustrator and the like draw as black, so those become rgb() or rgba().
 */
function portableColour(value: string): string {
  if (!value.startsWith('color(') && !/^(ok)?(lab|lch)\(/.test(value)) return value;
  let found = portable.get(value);
  if (found === undefined) {
    found = value;
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      found = a === 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${(a! / 255).toFixed(3)})`;
    }
    portable.set(value, found);
  }
  return found;
}

/** A copy of the drawing with every style written onto its elements. */
function styledCopy(svg: SVGSVGElement): SVGSVGElement {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const sources = [svg, ...Array.from(svg.querySelectorAll('*'))];
  const targets = [copy, ...Array.from(copy.querySelectorAll('*'))];
  sources.forEach((el, i) => {
    const style = getComputedStyle(el);
    const target = targets[i] as SVGElement;
    // The page's own custom properties mean nothing elsewhere.
    for (const name of Array.from(target.style)) if (name.startsWith('--')) target.style.removeProperty(name);
    for (const p of PROPS) {
      const value = style.getPropertyValue(p);
      if (value) target.style.setProperty(p, p === 'fill' || p === 'stroke' ? portableColour(value) : value);
    }
    target.removeAttribute('class');
  });
  copy.removeAttribute('style');
  copy.removeAttribute('width');
  copy.removeAttribute('height');
  return copy;
}

/**
 * Draw the theme's light version on white, for a saved picture with a white background: a dark
 * canvas's colours can't be read on white. It's measured on a copy that's never seen.
 */
function onWhite<T>(svg: SVGSVGElement, theme: Theme, use: (copy: SVGSVGElement) => T): T {
  const root = document.documentElement;
  const mode = root.dataset.theme;
  const box = document.createElement('div');
  box.className = 'themed';
  box.style.cssText = 'position:absolute;left:-9999px;top:0;width:600px;';
  for (const [k, v] of Object.entries(tokenVars(theme, 'light'))) box.style.setProperty(k, v);
  box.style.setProperty('--ui-bg', WHITE);
  const copy = svg.cloneNode(true) as SVGSVGElement;
  box.appendChild(copy);
  document.body.appendChild(box);
  root.dataset.theme = 'light';
  try {
    return use(copy);
  } finally {
    if (mode === undefined) delete root.dataset.theme;
    else root.dataset.theme = mode;
    box.remove();
  }
}

const el = <K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number> = {}) => {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};

let measurer: CanvasRenderingContext2D | null = null;
function textWidth(text: string, px: number, weight: number, family: string): number {
  measurer ??= document.createElement('canvas').getContext('2d');
  if (!measurer) return text.length * px * 0.55;
  measurer.font = `${weight} ${px}px ${family}`;
  return measurer.measureText(text).width;
}

/** Text broken into lines no wider than `width`; anything past `most` lines ends in "…". */
function wrap(text: string, width: number, most: number, px: number, weight: number, family: string): string[] {
  const fits = (t: string) => textWidth(t, px, weight, family) <= width;
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next) || !line) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  if (lines.length > most) {
    lines.length = most;
    let last = lines[most - 1]!;
    while (last && !fits(`${last}…`)) last = last.slice(0, -1).trimEnd();
    lines[most - 1] = `${last}…`;
  }
  return lines.map((l) => {
    let out = l;
    while (out.length > 1 && !fits(out)) out = out.slice(0, -2) + '…';
    return out;
  });
}

/** Dark text on a light background and light text on a dark one. */
function inkFor(background: string): { strong: string; soft: string } {
  const [r = 255, g = 255, b = 255] = (background.match(/\d+/g) ?? []).map(Number);
  const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55;
  return light ? { strong: '#1f2733', soft: '#55606e' } : { strong: '#f1f4f8', soft: '#b9c2ce' };
}

export interface Layout {
  width: number;
  height: number;
  /** Where the logo goes, in the picture's own units; null when there's no logo. */
  logoBox: { x: number; y: number; width: number; height: number } | null;
}

/**
 * A standalone SVG of the drawing: the chart details above it, the branding in the bottom right
 * corner, and the background and symbol font built in. `canvas` is the colour it was drawn on, for
 * the text when there's no background. `leaveLogoOut` keeps the room for the
 * logo without drawing it (the PNG draws it itself, which every browser allows).
 */
export function standaloneSvg(svg: SVGSVGElement, background: string | null, fontCss = '', options: {
  charts?: Array<ExportChart | null>; logo?: string | null; leaveLogoOut?: boolean; canvas?: string;
} = {}): { text: string; layout: Layout } {
  const family = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  const ink = inkFor(background ?? options.canvas ?? WHITE);
  const half = SIZE / 2 - MARGIN * 1.5;
  const sides = (options.charts ?? []).slice(0, 2).map((c, i) => c && {
    anchor: i === 0 ? 'start' : 'end',
    x: i === 0 ? MARGIN : SIZE - MARGIN,
    name: wrap(c.name, half, 2, NAME_PX, 600, family),
    line: [c.when, c.where, c.zodiac ?? ''].filter(Boolean).flatMap((t) => wrap(t, half, 2, LINE_PX, 400, family)),
  });
  const rows = Math.max(0, ...sides.map((s) => (s ? s.name.length * NAME_PX * 1.25 + s.line.length * LINE_PX * 1.35 : 0)));
  const top = rows ? Math.ceil(rows + MARGIN * 1.6) : 0;
  const bottom = (options.logo ? LOGO.height : BRAND_PX) + MARGIN * 1.5;
  const height = top + SIZE + bottom;

  const out = el('svg', { xmlns: SVG_NS, viewBox: `0 0 ${SIZE} ${height}`, width: SIZE * 2, height: height * 2 });
  if (fontCss) {
    const style = el('style');
    style.textContent = fontCss;
    out.appendChild(style);
  }
  if (background) out.appendChild(el('rect', { width: SIZE, height, fill: background }));

  for (const side of sides) {
    if (!side) continue;
    const text = el('text', { 'text-anchor': side.anchor, 'font-family': family });
    let y = MARGIN;
    side.name.forEach((l) => {
      y += NAME_PX * 1.05;
      const span = el('tspan', { x: side.x, y: y.toFixed(1), 'font-size': NAME_PX, 'font-weight': 600, fill: ink.strong });
      span.textContent = l;
      text.appendChild(span);
      y += NAME_PX * 0.2;
    });
    y += 2;
    side.line.forEach((l) => {
      y += LINE_PX * 1.3;
      const span = el('tspan', { x: side.x, y: y.toFixed(1), 'font-size': LINE_PX, fill: ink.soft });
      span.textContent = l;
      text.appendChild(span);
    });
    out.appendChild(text);
  }

  const chart = styledCopy(svg);
  chart.setAttribute('x', '0');
  chart.setAttribute('y', String(top));
  chart.setAttribute('width', String(SIZE));
  chart.setAttribute('height', String(SIZE));
  if (!chart.getAttribute('viewBox')) chart.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
  out.appendChild(chart);

  const logoBox = options.logo
    ? { x: SIZE - MARGIN - LOGO.width, y: top + SIZE + MARGIN * 0.5, width: LOGO.width, height: LOGO.height }
    : null;
  if (options.logo && logoBox && !options.leaveLogoOut) {
    out.appendChild(el('image', {
      href: options.logo, x: logoBox.x, y: logoBox.y, width: logoBox.width, height: logoBox.height,
      preserveAspectRatio: 'xMaxYMid meet',
    }));
  }
  if (!options.logo) {
    const name = el('text', {
      x: SIZE - MARGIN, y: height - MARGIN, 'text-anchor': 'end', 'font-family': family, 'font-size': BRAND_PX, 'font-weight': 700, fill: ink.soft,
    });
    name.textContent = 'AstrologyStudio';
    out.appendChild(name);
  }
  return { text: new XMLSerializer().serializeToString(out), layout: { width: SIZE, height, logoBox } };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image'));
    image.src = src;
  });
}

/** Any CSS colour (including color-mix results) as rgb(), which every SVG viewer understands. */
function plainColour(css: string): string | null {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx || !css) return null;
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return a ? `rgb(${r}, ${g}, ${b})` : null;
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const safeName = (name: string) => name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'chart';

export function ExportButtons({ target, name, charts }: {
  target: RefObject<HTMLElement>; name: string;
  /** Named in the picture's top corners: chart 1 on the left, chart 2 (if shown) on the right. */
  charts?: Array<ExportChart | null>;
}) {
  const svg = () => target.current?.querySelector<SVGSVGElement>('svg.wheel, svg.dial') ?? null;
  const { appearance, theme } = useAppearance();
  /** The chart area's own background. */
  const canvasColour = (): string => {
    const stage = target.current?.closest('.workspace__stage');
    return (stage && plainColour(getComputedStyle(stage).backgroundColor))
      ?? plainColour(getComputedStyle(document.documentElement).getPropertyValue('--ui-bg').trim()) ?? WHITE;
  };
  /** The picture, on the background chosen in My View: as it's seen, white, or none. */
  const picture = async (leaveLogoOut: boolean) => {
    const [font, logo] = await Promise.all([symbolFontFace(), currentLogo()]);
    const drawing = svg();
    if (!drawing) return null;
    const canvas = canvasColour();
    const options = { charts, logo, leaveLogoOut, canvas };
    const made = appearance.export_bg === 'white'
      ? onWhite(drawing, theme, (copy) => standaloneSvg(copy, WHITE, font, options))
      : standaloneSvg(drawing, appearance.export_bg === 'transparent' ? null : canvas, font, options);
    return { ...made, logo };
  };
  const asSvg = async () => {
    const made = await picture(false);
    if (made) download(new Blob([made.text], { type: 'image/svg+xml' }), `${safeName(name)}.svg`);
  };
  const asPng = async () => {
    const made = await picture(true);
    if (!made) return;
    const { text, layout, logo } = made;
    const scale = 1600 / layout.width;
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = Math.round(layout.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`), 0, 0, canvas.width, canvas.height);
    if (logo && layout.logoBox) {
      const mark = await loadImage(logo).catch(() => null);
      if (mark) {
        const box = layout.logoBox;
        const w = mark.naturalWidth || box.width;
        const h = mark.naturalHeight || box.height;
        const fit = Math.min(box.width / w, box.height / h);
        const [dw, dh] = [w * fit, h * fit];
        // Right-aligned in its box and centred up and down, as in the SVG.
        ctx.drawImage(mark, (box.x + box.width - dw) * scale, (box.y + (box.height - dh) / 2) * scale, dw * scale, dh * scale);
      }
    }
    canvas.toBlob((blob) => blob && download(blob, `${safeName(name)}.png`), 'image/png');
  };
  return (
    <div class="export">
      <span class="muted small">Save as</span>
      <button type="button" class="link-button" onClick={asPng}>PNG</button>
      <button type="button" class="link-button" onClick={asSvg}>SVG</button>
    </div>
  );
}

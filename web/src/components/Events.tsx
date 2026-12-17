/**
 * AstrologyStudio ·
 * web/src/components/Events.tsx
 *
 * The Events report:
 *
 * every exact transit, progression or solar arc aspect to chart 1 over a range of dates, by month.
 * Which bodies move, and which natal ones they aspect, can be chosen (and are remembered for each
 * kind). The list runs down two panels, as many as fit (one under the choices, one beside them),
 * a page at a time with the page buttons in the right-hand panel. The dates, the list and the page
 * are kept for each chart while you're signed in, so they're still there when you come back.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { api } from '../api';
import { ASPECT_INFO, textGlyph, zodiac } from '../astro';
import { date as fmtDate, retroMark, time as fmtTime } from '../fmt';
import { oneOf, usePref } from '../prefs';
import type { CatalogBody as BodyInfo } from '../api';
import { Button, Checkbox, describe } from '../ui';
import { useView } from '../view';
import { Pager } from './Pages';
import { toCss } from '../zoom';

type Layer = 'transits' | 'progressions' | 'solar_arc';
interface Event { at: string; mover: string; target: string; aspect: string; retro: boolean; lon: number }

const iso = (d: Date) => d.toISOString().slice(0, 10);
const LIMIT_YEARS: Record<Layer, number> = { transits: 2, progressions: 100, solar_arc: 100 };
/** A chosen set of bodies, or null for the usual set. */
type Choice = string[] | null;
const isChoice = (v: unknown): v is Choice => v === null || (Array.isArray(v) && v.every((x) => typeof x === 'string'));
/** Points that only exist in the birth chart: transiting or progressed bodies can't be them. */
const FIXED_GROUPS = new Set(['Angles', 'Lots']);

/** What's kept for each chart while you're signed in (this tab, until it's reloaded). */
interface Kept { start: string; end: string; minor: boolean; list: Event[] | null; layer: Layer | null; page: number }
const kept = new Map<string, Kept>();

/** A line of a panel: a month's heading, or an event. */
type Line = { month: string } | { event: Event };
const ROW = 31;

/** The list cut into pages of two panels, filled in turn: `left` and `right` lines each. A panel
 * that starts part-way through a month starts with that month's heading again. */
function paginate(list: Event[], left: number, right: number): Line[][][] {
  const pages: Line[][][] = [];
  let i = 0;
  let last = '';
  const fill = (room: number): Line[] => {
    const lines: Line[] = [];
    while (i < list.length && lines.length < room) {
      const m = list[i]!.at.slice(0, 7);
      if (m !== last || lines.length === 0) {
        if (lines.length + 1 >= room) break; // no room for the heading and an event under it
        lines.push({ month: m });
        last = m;
      }
      lines.push({ event: list[i]! });
      i += 1;
    }
    return lines;
  };
  while (i < list.length) {
    const before = i;
    const page = [left >= 2 ? fill(left) : [], fill(Math.max(right, 2))];
    pages.push(page);
    if (i === before) break; // nothing fitted: stop rather than loop
  }
  return pages;
}

export function EventsPane({ chartId, glyphs, onFocus }: {
  chartId: string; glyphs: Record<string, string>; onFocus: (key: string | null) => void;
}) {
  const { feature, catalog, body } = useView();
  const layers = ([['transits', 'Transits'], ['progressions', 'Progressions'], ['solar_arc', 'Solar arc']] as Array<[Layer, string]>)
    .filter(([l]) => feature(l));
  const [layerPref, setLayer] = usePref<Layer>('events-layer', 'transits', oneOf<Layer>('transits', 'progressions', 'solar_arc'));
  const layer = layers.some(([l]) => l === layerPref) ? layerPref : layers[0]?.[0] ?? 'transits';
  const today = new Date();
  const was = kept.get(chartId);
  const [start, setStart] = useState(was?.start ?? iso(today));
  const [end, setEnd] = useState(was?.end ?? iso(new Date(today.getFullYear() + 1, today.getMonth(), today.getDate())));
  const [minor, setMinor] = useState(was?.minor ?? false);
  const [listed, setListed] = useState<{ list: Event[] | null; layer: Layer | null }>({ list: was?.list ?? null, layer: was?.layer ?? null });
  const [page, setPage] = useState(was?.page ?? 0);
  // A list made for another kind of event isn't shown.
  const list = listed.layer === layer ? listed.list : null;
  const setList = (next: Event[] | null) => { setListed({ list: next, layer }); setPage(0); };
  useEffect(() => { kept.set(chartId, { start, end, minor, list: listed.list, layer: listed.layer, page }); }, [chartId, start, end, minor, listed, page]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = (k: string) => catalog.bodies.find((b) => b.key === k)?.label ?? k;
  // The bodies on offer: the ones switched on in My View. Transits and progressions move only
  // real bodies; solar arc moves everything, angles and lots included.
  const shown = catalog.bodies.filter((b) => body(b.key) && b.key !== 'earth');
  const movable = layer === 'solar_arc' ? shown : shown.filter((b) => !FIXED_GROUPS.has(b.group) && b.key !== 'aries_point');
  const usualMovers = layer === 'transits' ? movable.filter((b) => b.key !== 'moon') : movable;
  const [moverPref, setMovers] = usePref<Choice>(`events-movers-${layer.replace('_', '-')}`, null, isChoice);
  const [targetPref, setTargets] = usePref<Choice>('events-targets', null, isChoice);
  const movers = moverPref ? movable.filter((b) => moverPref.includes(b.key)).map((b) => b.key) : usualMovers.map((b) => b.key);
  const targets = targetPref ? shown.filter((b) => targetPref.includes(b.key)).map((b) => b.key) : shown.map((b) => b.key);
  const glyph = (k: string) => <span class="glyph">{textGlyph(glyphs[k] ?? k.slice(0, 2))}</span>;

  const pick = (l: Layer) => {
    setLayer(l);
    setList(null);
    // A sensible range for each: a year of transits, ten years of progressions or solar arc.
    setEnd(iso(new Date(new Date(start).getFullYear() + (l === 'transits' ? 1 : 10), today.getMonth(), today.getDate())));
  };
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const params = new URLSearchParams({ start, end, layer, majors_only: String(!minor) });
      params.set('movers', movers.join(','));
      params.set('targets', targets.join(','));
      setList((await api<{ events: Event[] }>(`/charts/${chartId}/events?${params.toString()}`)).events);
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  };
  const prefix = layer === 'transits' ? 't' : layer === 'progressions' ? 'p' : 'sa';

  // How many lines fit in each panel, measured.
  const root = useRef<HTMLDivElement>(null);
  const leftBox = useRef<HTMLDivElement>(null);
  const rightBox = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ height: 0, left: 0, right: 0, row: ROW });
  useLayoutEffect(() => {
    const at = root.current;
    const pane = at?.closest<HTMLElement>('.workspace__report');
    if (!at || !pane) return;
    const measure = () => {
      const report = at.closest<HTMLElement>('.report');
      const below = report ? parseFloat(getComputedStyle(report).paddingBottom) || 0 : 0;
      // In the app's own pixels (the pane's height style, the boxes' clientHeight), whatever the zoom.
      const height = Math.max(320, Math.floor(toCss(pane.getBoundingClientRect().bottom - at.getBoundingClientRect().top) - below - 2));
      const row = leftBox.current?.querySelector('tr')?.offsetHeight
        || rightBox.current?.querySelector('tr')?.offsetHeight || ROW;
      const lines = (box: HTMLDivElement | null) => (box && box.offsetParent ? Math.floor(box.clientHeight / row) : 0);
      setRoom((now) => {
        const next = { height, left: lines(leftBox.current), right: lines(rightBox.current), row };
        return now.height === next.height && now.left === next.left && now.right === next.right && now.row === next.row ? now : next;
      });
    };
    const watch = new ResizeObserver(measure);
    watch.observe(pane);
    if (leftBox.current) watch.observe(leftBox.current);
    if (rightBox.current) watch.observe(rightBox.current);
    measure();
    return () => watch.disconnect();
  });
  const pages = list && list.length ? paginate(list, room.left, room.right) : [];
  const here = Math.min(page, Math.max(0, pages.length - 1));

  const lines = (part: Line[]) => (
    <table class="table table--compact data-table events-table">
      <tbody>
        {part.map((line) => {
          if ('month' in line) {
            return (
              <tr key={`h-${line.month}`} class="month-row">
                <td colSpan={4}>{new Date(`${line.month}-01T12:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })}</td>
              </tr>
            );
          }
          const e = line.event;
          const at = e.at.replace('Z', '');
          const info = ASPECT_INFO[e.aspect];
          const day = fmtDate(at.slice(0, 10));
          return (
            <tr key={`${e.at}-${e.mover}-${e.target}-${e.aspect}`} onMouseEnter={() => onFocus(e.target)} onMouseLeave={() => onFocus(null)}
                title={`${prefix} ${label(e.mover)} ${info?.name ?? e.aspect} natal ${label(e.target)}, ${zodiac(e.lon)}`}>
              <td class="nowrap muted">{layer === 'transits' ? `${day} ${fmtTime(at.slice(11, 16))}` : day}</td>
              <td class="nowrap">{prefix} {glyph(e.mover)}{e.retro && <span class="retro"> {retroMark()}</span>}</td>
              <td class="nowrap"><span class="glyph" style={{ color: `var(--t-aspect-${e.aspect})` }}>{textGlyph(info?.glyph ?? '?')}</span></td>
              <td class="nowrap">n {glyph(e.target)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  const empty = error ? <p class="small field-error events-col__note">{error}</p>
    : list && list.length === 0 ? <p class="muted small events-col__note">No exact aspects in that range.</p>
    : !list ? <p class="muted small events-col__note">Choose the dates and bodies, then <strong>List events</strong>.</p> : null;

  return (
    <div class="events-pane" ref={root} style={room.height ? { height: `${room.height}px` } : undefined}>
      <div class="segmented" role="group" aria-label="Kind of event">
        {layers.map(([l, name]) => (
          <button key={l} type="button" class={layer === l ? 'is-active' : ''} aria-pressed={layer === l} onClick={() => pick(l)}>{name}</button>
        ))}
      </div>
      <div class="events-grid">
        <div class="events-side">
          <form class="events-controls" onSubmit={(e) => { e.preventDefault(); void run(); }}>
            <div class="events-controls__dates">
              <label class="inline-select"><span>From</span><input type="date" value={start} onChange={(e) => setStart(e.currentTarget.value)} /></label>
              <label class="inline-select"><span>To</span><input type="date" value={end} onChange={(e) => setEnd(e.currentTarget.value)} /></label>
            </div>
            <BodyPicker title={layer === 'transits' ? 'Transiting' : layer === 'progressions' ? 'Progressed' : 'Solar arc'}
                        bodies={movable} chosen={movers} glyphs={glyphs} usual={usualMovers.map((b) => b.key)}
                        onChange={(keys) => { setMovers(keys); setList(null); }} />
            <BodyPicker title="To natal" bodies={shown} chosen={targets} glyphs={glyphs} usual={shown.map((b) => b.key)}
                        onChange={(keys) => { setTargets(keys); setList(null); }} />
            <div class="events-controls__dates">
              <Checkbox label="Minor aspects" checked={minor} onChecked={setMinor} />
              <Button type="submit" variant="primary" busy={busy} disabled={!movers.length || !targets.length}>List events</Button>
            </div>
            <p class="muted small">
              {!movers.length || !targets.length
                ? 'Choose at least one body on each line.'
                : `Up to ${LIMIT_YEARS[layer]} years at a time. Aspects come from your calculation profile${layer === 'transits' && movers.includes('moon') ? '; with the Moon it takes a little longer' : ''}.`}
            </p>
          </form>
          <div class="report__card events-col events-col--left">
            <div class="events-col__lines" ref={leftBox}>{pages.length ? lines(pages[here]![0]!) : empty}</div>
          </div>
        </div>
        <div class="report__card events-col events-col--right">
          <div class="events-col__lines" ref={rightBox}>{pages.length ? lines(pages[here]![1]!) : <div class="events-narrow-only">{empty}</div>}</div>
          {list && list.length > 0 && (
            <div class="events-col__pager">
              {pages.length > 1 ? <Pager page={here} pages={pages.length} total={list.length} onPage={setPage} />
                : <p class="muted small">{list.length} in all</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * A line of body symbols to switch on and off, with All, None and Usual. Changing it stores the
 * full list chosen; Usual goes back to the default (and follows My View from then on).
 */
function BodyPicker({ title, bodies, chosen, usual, glyphs, onChange }: {
  title: string; bodies: BodyInfo[]; chosen: string[]; usual: string[]; glyphs: Record<string, string>;
  onChange: (keys: string[] | null) => void;
}) {
  const set = new Set(chosen);
  const toggle = (k: string) => onChange(bodies.map((b) => b.key).filter((x) => (x === k ? !set.has(x) : set.has(x))));
  return (
    <div class="body-picker" role="group" aria-label={title}>
      <span class="body-picker__title">{title}</span>
      <span class="body-picker__chips">
        {bodies.map((b) => (
          <button key={b.key} type="button" class={`body-chip${set.has(b.key) ? ' is-on' : ''}`} aria-pressed={set.has(b.key)}
                  aria-label={b.label} title={b.label} onClick={() => toggle(b.key)}>
            {textGlyph(glyphs[b.key] ?? b.glyph ?? b.key.slice(0, 2))}
          </button>
        ))}
      </span>
      <span class="body-picker__links small">
        <button type="button" class="link-button" onClick={() => onChange(bodies.map((b) => b.key))}>All</button>
        <button type="button" class="link-button" onClick={() => onChange([])}>None</button>
        {(chosen.length !== usual.length || usual.some((k) => !set.has(k)))
          && <button type="button" class="link-button" onClick={() => onChange(null)}>Usual</button>}
      </span>
    </div>
  );
}

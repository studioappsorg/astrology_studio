/**
 * AstrologyStudio ·
 * web/src/components/Pages.tsx
 *
 * Long lists, a window's worth at a time:
 *
 * back, next, or jump to a page, as in the other Studio apps. How many rows fit is worked out
 * from the room left in whatever the list sits in (the screen, a chart panel or a popup), so on a
 * computer there's nothing to scroll. On a phone it's 10 a page.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import type { ComponentChildren, RefObject } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Notice } from '../ui';
import { zoom } from '../zoom';

/** Where an element is on the screen, in the app's own pixels (as its sizes and styles are,
 * whatever the zoom). */
function onScreen(el: Element): { top: number; bottom: number; height: number } {
  const r = el.getBoundingClientRect();
  const z = zoom();
  return { top: r.top / z, bottom: r.bottom / z, height: r.height / z };
}

const PHONE = 760;
const PHONE_ROWS = 10;
const PAGE_BUTTONS = 52;
const LONG_SCREEN_ROWS = 10;

/** The box the list has to fit in: the chart's report area, the panel beside the chart,
 * or the screen. (Wide tables sit in boxes that scroll sideways; those don't count.) */
const PANES = '.workspace__report, .workspace__panel, .content';

function paneOf(el: HTMLElement): HTMLElement {
  return el.closest<HTMLElement>(PANES) ?? document.documentElement;
}

/** How much room what comes after the list takes before the bottom of its pane: things below it
 * (buttons, settings), and the padding of the cards it's in. Things beside it don't count. */
function after(at: HTMLElement, pane: HTMLElement): number {
  const end = onScreen(at).bottom;
  let extra = 0;
  for (let el: HTMLElement = at; el.parentElement && el.parentElement !== pane; el = el.parentElement) {
    let lowest = end + extra;
    for (let next = el.nextElementSibling; next; next = next.nextElementSibling) {
      const r = onScreen(next);
      if (r.height && r.top >= end - 1) lowest = Math.max(lowest, r.bottom + (parseFloat(getComputedStyle(next).marginBottom) || 0));
    }
    const box = getComputedStyle(el.parentElement);
    extra = lowest - end + (parseFloat(box.paddingBottom) || 0) + (parseFloat(box.borderBottomWidth) || 0);
  }
  return extra;
}

/** How many rows about `row` pixels high fit below the top of the box, with `head` for headings
 * and `foot` for anything under the list that isn't there yet (what is there is measured). Once
 * rows are showing, their real height is used. In a popup, as many as fit the popup at its tallest (see fitInBox). */
function useFit(row: number, head: number, foot: number, count: number, shown: number): [RefObject<HTMLDivElement>, number, { current: number }] {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);
  /** How many rows are on the screen (set as they're drawn). */
  const showing = useRef(0);
  // In a popup: the most rows that have fitted so far. Rows of different heights could otherwise
  // have it grow and shrink for ever.
  const cap = useRef(Infinity);
  useLayoutEffect(() => { cap.current = Infinity; }, [count]);
  /** How tall a row really is (headings and all), or the guess before there are any. */
  const each = (at: HTMLElement) => {
    const list = at.querySelector<HTMLElement>(':scope > :not(.pager)');
    if (!showing.current || !list) return row;
    // Cards side by side share their row's height, a part-filled last row included.
    const across = getComputedStyle(list).display === 'grid' ? getComputedStyle(list).gridTemplateColumns.split(' ').length : 1;
    return Math.max(16, (list.offsetHeight - head) / (Math.ceil(showing.current / across) * across));
  };
  /** The bottom of the room the list has, as if its pane weren't scrolled. */
  const floor = (pane: HTMLElement) => onScreen(pane).bottom - (parseFloat(getComputedStyle(pane).paddingBottom) || 0);
  useLayoutEffect(() => {
    const at = box.current!;
    if (at.closest('.modal')) return fitInBox(at, row, foot, count, showing, cap, setSize);
    const pane = paneOf(at);
    const measure = () => {
      if (!at.offsetParent) return; // in a tab that isn't showing
      if (innerWidth <= PHONE) return setSize(PHONE_ROWS);
      const top = onScreen(at).top + pane.scrollTop;
      // Far down a long screen that scrolls anyway (Your account), a usual page of 10.
      if (top + head + 3 * each(at) > floor(pane)) return setSize(LONG_SCREEN_ROWS);
      const room = floor(pane) - top - head - Math.max(foot, after(at, pane)) - PAGE_BUTTONS - 8;
      const next = Math.max(3, Math.floor(room / each(at)));
      setSize((now) => (now === next ? now : next));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(pane);
    if (at.previousElementSibling) watch.observe(at.previousElementSibling);
    measure();
    return () => watch.disconnect();
  // A popup grows with what's in it, so it measures again as rows appear; elsewhere only on resize.
  }, [row, head, foot, count, box.current?.closest('.modal') ? shown : -1]);
  // Rows can be taller than expected: if the list itself runs past the bottom, show fewer.
  // (Something else in the same area being tall doesn't count.)
  useLayoutEffect(() => {
    const at = box.current!;
    if (at.closest('.modal') || size <= 3 || innerWidth <= PHONE || !at.offsetParent || !shown) return;
    // Something opened within a row (a period's sub-periods) is meant to be scrolled to.
    if (at.querySelector('[aria-expanded="true"]')) return;
    const pane = paneOf(at);
    if (onScreen(at).top + pane.scrollTop + head + 3 * each(at) > floor(pane)) return;
    const over = onScreen(at).bottom + Math.max(foot, after(at, pane)) - floor(pane);
    if (over > 2) setSize(Math.max(3, size - Math.ceil(over / each(at))));
  });
  return [box, size, showing];
}

/** In a popup nothing should scroll: the rows showing, plus as many more as the room left in the
 * popup at its tallest, after everything else in it. Rows are measured once there are some; `row`
 * is only a first guess. Returns what stops watching. */
function fitInBox(at: HTMLElement, row: number, foot: number, count: number, rows: { current: number }, cap: { current: number },
  setSize: (update: (now: number) => number) => void): () => void {
  const dialog = at.closest<HTMLElement>('.modal')!;
  const pane = at.closest<HTMLElement>('.modal__body') ?? dialog;
  const measure = () => {
    if (!at.offsetParent) return;
    if (innerWidth <= PHONE) return setSize(() => PHONE_ROWS);
    const showing = rows.current;
    const pager = at.querySelector<HTMLElement>(':scope > .pager');
    const pagerHeight = pager ? pager.offsetHeight + 12 : 0;
    const list = at.querySelector<HTMLElement>(':scope > :first-child');
    const each = showing && list && list !== pager ? Math.max(20, list.offsetHeight / showing) : row;
    const tallest = parseFloat(getComputedStyle(dialog).maxHeight) || innerHeight * 0.85;
    const spare = tallest - dialog.offsetHeight + (pane.clientHeight - pane.scrollHeight) + pagerHeight;
    const all = showing + Math.floor(spare / each);
    let next = count <= all ? Math.max(count, 3) : Math.max(3, showing + Math.floor((spare - PAGE_BUTTONS - foot) / each));
    const over = pane.scrollHeight - pane.clientHeight;
    if (over > 1 && showing) {
      next = Math.max(3, Math.min(next, showing - Math.ceil(over / each)));
      cap.current = Math.min(cap.current, Math.max(3, showing - 1)); // that many didn't fit
    }
    next = Math.min(next, cap.current);
    setSize((now) => (now === next ? now : next));
  };
  const watch = new ResizeObserver(measure);
  watch.observe(dialog);
  for (const child of Array.from(pane.children)) watch.observe(child);
  addEventListener('resize', measure);
  measure();
  return () => {
    watch.disconnect();
    removeEventListener('resize', measure);
  };
}

export function Pager({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (page: number) => void }) {
  if (pages < 2) return null;
  return (
    <nav class="pager" aria-label="Pages">
      <button type="button" class="btn" disabled={page === 0} onClick={() => onPage(page - 1)}>‹ Back</button>
      <label>
        Page{' '}
        {pages <= 100 ? (
          <select value={page} onChange={(e) => onPage(Number(e.currentTarget.value))}>
            {Array.from({ length: pages }, (_, n) => <option key={n} value={n}>{n + 1}</option>)}
          </select>
        ) : (
          // Thousands of pages: type the number rather than scroll a list.
          <input key={page} class="pager__jump" type="number" min={1} max={pages} defaultValue={String(page + 1)}
                 onChange={(e) => {
                   const n = Math.round(Number(e.currentTarget.value));
                   if (Number.isFinite(n)) onPage(Math.min(pages, Math.max(1, n)) - 1);
                 }} />
        )}{' '}
        of {pages.toLocaleString()}
      </label>
      <button type="button" class="btn" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next ›</button>
      <span class="pager__total">{total.toLocaleString()} in all</span>
    </nav>
  );
}

/** A list that's all here already. `row` is about how tall a row is; `head` the headings above
 * the rows; `foot` anything after the list that needs room (buttons). `of` names the list (its
 * filters, say): a new one starts at its first page. `focus` (an index) turns to its page. */
export function Pages<T>({ items, row, head = 40, foot = 0, of = '', focus, onShown, children }: {
  items: T[]; row: number; head?: number; foot?: number; of?: string; focus?: number | null;
  /** Told which items are on the page showing. */
  onShown?: (shown: T[]) => void;
  children: (shown: T[]) => ComponentChildren;
}) {
  const [at, setAt] = useState({ of, page: 0 });
  const [showing, setShowing] = useState(0);
  const [box, size, drawn] = useFit(row, head, foot, items.length, showing);
  const pages = Math.max(1, Math.ceil(items.length / (size || 1)));
  const page = Math.min(at.of === of ? at.page : 0, pages - 1);
  const setPage = (next: number) => setAt({ of, page: next });
  useEffect(() => {
    if (focus !== undefined && focus !== null && focus >= 0 && size) setAt({ of, page: Math.floor(focus / size) });
  }, [focus, size]);
  const shown = size > 0 ? items.slice(page * size, (page + 1) * size) : [];
  drawn.current = shown.length;
  useLayoutEffect(() => setShowing(shown.length), [shown.length]);
  const first = shown[0];
  useEffect(() => onShown?.(shown), [first, shown.length, items]);
  return (
    <div ref={box} class="pages">
      {size > 0 && children(shown)}
      {size > 0 && <Pager page={page} pages={pages} total={items.length} onPage={setPage} />}
    </div>
  );
}

/** A list the server gives a page at a time: `load` gets one page of it and how many there are
 * altogether. `of` names the list (its filters, say): a new one starts at its first page. */
export function ServerPages<T>({ of, load, row, head = 40, again = 0, empty, children }: {
  of: string;
  load: (limit: number, offset: number) => Promise<{ data: T[]; total: number }>;
  row: number; head?: number;
  /** Change it to load again. */
  again?: number;
  empty: ComponentChildren;
  children: (shown: T[]) => ComponentChildren;
}) {
  const [got, setGot] = useState<{ data: T[]; total: number } | null>(null);
  const [box, size, drawn] = useFit(row, head, 0, got?.total ?? 0, got?.data.length ?? 0);
  drawn.current = got && got.total ? Math.min(got.data.length, size) : 0;
  const [at, setAt] = useState({ of, page: 0 });
  const page = at.of === of ? at.page : 0;
  const setPage = useCallback((next: number) => setAt({ of, page: next }), [of]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!size) return;
    let current = true;
    load(size, page * size)
      .then((r) => {
        if (!current) return;
        setError(null);
        const last = Math.max(0, Math.ceil(r.total / size) - 1);
        if (page > last) setPage(last);
        else setGot(r);
      })
      .catch(() => current && setError("Couldn't load this. Try again."));
    return () => {
      current = false;
    };
  }, [of, page, size, again]);
  return (
    <div ref={box} class="pages">
      {error && <Notice tone="error">{error}</Notice>}
      {!got ? !error && <p class="muted">Loading…</p> : got.total === 0 ? empty : children(got.data.slice(0, size))}
      {got && <Pager page={page} pages={Math.max(1, Math.ceil(got.total / (size || 1)))} total={got.total} onPage={setPage} />}
    </div>
  );
}

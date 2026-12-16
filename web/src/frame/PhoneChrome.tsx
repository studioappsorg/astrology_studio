/**
 * AstrologyStudio ·
 * web/src/frame/PhoneChrome.tsx
 *
 * The app's frame on a phone, in place of the desktop title bar, menus, tabs and status bar:
 *
 * - a slim top bar: the logo, the name of the screen you're on, the chart's display choices (on
 *   the chart screen) and light/dark;
 * - a bottom bar for your thumb: Charts, Open (the open tabs), New, My View and More;
 * - sheets that slide up from the bottom for the open tabs, the menus, and the chart's display.
 *
 * The menus come from the title bar's own list (nav.tsx), so a command added there turns up here too.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { navigate, usePath } from '../router';
import { useInstall } from '../pwa';
import { chartOf, closeTab, LIBRARY, tabTitle, useCharts, useTabs } from './store';
import type { Menu, MenuItem } from './Menus';

// ---------------------------------------------------------------------------
// Icons (strokes in the text colour)

const Icon = ({ children }: { children: ComponentChildren }) => (
  <svg class="phone-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"
       stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{children}</svg>
);
const LibraryIcon = () => <Icon><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4" /><path d="M12 3.5v4.5M12 16v4.5M3.5 12H8M16 12h4.5" /></Icon>;
const OpenIcon = () => <Icon><rect x="4" y="7" width="13" height="13" rx="2" /><path d="M8 4h10a2 2 0 0 1 2 2v10" /></Icon>;
const PlusIcon = () => <Icon><path d="M12 5v14M5 12h14" /></Icon>;
const ViewIcon = () => <Icon><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></Icon>;
const MoreIcon = () => <Icon><path d="M4 7h16M4 12h16M4 17h16" /></Icon>;
const TuneIcon = () => <Icon><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17M3.5 12h17" /></Icon>;

// ---------------------------------------------------------------------------
// A psheet that slides up from the bottom

export function Sheet({ title, onClose, children, footer }: {
  title: string; onClose: () => void; children: ComponentChildren; footer?: ComponentChildren;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [drag, setDrag] = useState(0);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('has-modal', 'has-sheet');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('has-modal', 'has-sheet');
      before?.focus?.();
    };
  }, []);
  // Pull the handle down to close it.
  const onDown = (e: PointerEvent) => { start.current = e.clientY; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const onMove = (e: PointerEvent) => { if (start.current !== null) setDrag(Math.max(0, e.clientY - start.current)); };
  const onUp = () => { if (start.current === null) return; start.current = null; if (drag > 80) onClose(); setDrag(0); };
  return (
    <div class="psheet-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="psheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}
           style={drag ? { transform: `translateY(${drag}px)`, transition: 'none' } : undefined}>
        <div class="psheet__grab" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <span class="psheet__handle" aria-hidden="true" />
          <div class="psheet__head">
            <h2 class="psheet__title">{title}</h2>
            <button type="button" class="psheet__close" onClick={onClose} aria-label="Close">×</button>
          </div>
        </div>
        <div class="psheet__body">{children}</div>
        {footer && <div class="psheet__foot">{footer}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Top bar

export function PhoneTopBar({ activeKey, display, end }: {
  activeKey: string | null;
  /** The chart screen's display choices (presets, chart type, layout), shown in a psheet. */
  display?: ComponentChildren;
  /** Buttons at the right (light/dark). */
  end?: ComponentChildren;
}) {
  const list = useCharts();
  const [showing, setShowing] = useState(false);
  const title = activeKey ? tabTitle(activeKey, list) : 'AstrologyStudio';
  // The sheet sits beside the bar, not in it, so the bar can't stack anything over it.
  return (
    <>
      <header class="app-bar phone-bar">
        <button type="button" class="phone-bar__brand" onClick={() => navigate(LIBRARY)} aria-label="AstrologyStudio: chart library">
          <span class="brand__glyph" aria-hidden="true">✶</span>
        </button>
        <h1 class="phone-bar__title">
          {activeKey && chartOf(activeKey) && <span class="glyph phone-bar__glyph" aria-hidden="true">☉</span>}
          {title}
        </h1>
        <div class="phone-bar__end">
          {display && (
            <button type="button" class="icon-button phone-bar__button" onClick={() => setShowing(true)}
                    aria-label="Chart display" title="Chart type, layout and presets">
              <TuneIcon />
            </button>
          )}
          {end}
        </div>
      </header>
      {display && showing && (
        <Sheet title="Chart display" onClose={() => setShowing(false)}
               footer={<button type="button" class="btn btn--primary btn--block" onClick={() => setShowing(false)}>Done</button>}>
          <div class="phone-display">{display}</div>
        </Sheet>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Bottom bar

type Showing = 'open' | 'more' | null;

export function PhoneNav({ activeKey, menus, account, extras }: {
  activeKey: string | null;
  /** The title bar's menus (File, Chart, Tools, My View, Owner, Help). */
  menus: Menu[];
  /** Who's logged in, and the account menu's commands. */
  account: { name: string; email: string; initial: string; items: MenuItem[] };
  /** Rows for More's Appearance section (dark mode, colours). */
  extras: Array<{ label: string; run: () => void; detail?: string }>;
}) {
  const path = usePath();
  const [tabs] = useTabs();
  const [showing, setShowing] = useState<Showing>(null);
  const open = tabs.filter((t) => t.key !== LIBRARY).length;
  const go = (to: string) => { setShowing(null); navigate(to); };
  const here = (key: string) => (showing === null && activeKey === key) || undefined;

  return (
    <>
      <nav class="phone-nav" aria-label="Main">
        <button type="button" class={`phone-nav__item${here(LIBRARY) ? ' is-active' : ''}`} aria-current={here(LIBRARY) && 'page'} onClick={() => go(LIBRARY)}>
          <LibraryIcon /><span>Charts</span>
        </button>
        <button type="button" class={`phone-nav__item${showing === 'open' ? ' is-active' : ''}`} onClick={() => setShowing(showing === 'open' ? null : 'open')}
                aria-haspopup="dialog" aria-label={`Open tabs (${open})`}>
          <span class="phone-nav__badge-wrap"><OpenIcon />{open > 0 && <span class="phone-nav__badge">{open}</span>}</span><span>Open</span>
        </button>
        <button type="button" class="phone-nav__item phone-nav__item--new" onClick={() => go('/charts/new')} aria-label="New chart">
          <span class="phone-nav__new"><PlusIcon /></span><span>New</span>
        </button>
        <button type="button" class={`phone-nav__item${here('/view') ? ' is-active' : ''}`} aria-current={here('/view') && 'page'} onClick={() => go('/view')}>
          <ViewIcon /><span>My View</span>
        </button>
        <button type="button" class={`phone-nav__item${showing === 'more' ? ' is-active' : ''}`} onClick={() => setShowing(showing === 'more' ? null : 'more')}
                aria-haspopup="dialog">
          <MoreIcon /><span>More</span>
        </button>
      </nav>
      {showing === 'open' && <OpenSheet activeKey={activeKey} onClose={() => setShowing(null)} />}
      {showing === 'more' && (
        <MoreSheet path={path} menus={menus} account={account} extras={extras} onClose={() => setShowing(null)} />
      )}
    </>
  );
}

/** The open tabs, as a list: tap one to go to it, × to close it. */
function OpenSheet({ activeKey, onClose }: { activeKey: string | null; onClose: () => void }) {
  const [tabs] = useTabs();
  const list = useCharts();
  const close = (key: string) => {
    const next = closeTab(key, activeKey);
    if (next !== undefined && key === activeKey) navigate(next ?? LIBRARY);
  };
  return (
    <Sheet title="Open" onClose={onClose}>
      <ul class="psheet-list" role="list">
        {tabs.map((t) => {
          const title = tabTitle(t.key, list);
          const chart = chartOf(t.key);
          const active = t.key === activeKey;
          return (
            <li key={t.key} class={`psheet-row${active ? ' is-active' : ''}`}>
              <button type="button" class="psheet-row__main" aria-current={active ? 'page' : undefined}
                      onClick={() => { onClose(); navigate(t.path); }}>
                <span class={`psheet-row__icon${chart ? ' glyph' : ''}`} aria-hidden="true">{chart ? '☉' : t.key === LIBRARY ? '✶' : '•'}</span>
                <span class="psheet-row__label">{title}</span>
              </button>
              {t.key !== LIBRARY && (
                <button type="button" class="psheet-row__close" aria-label={`Close ${title}`} onClick={() => close(t.key)}>×</button>
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

const isCommand = (item: MenuItem): item is Exclude<MenuItem, { separator: true }> => !('separator' in item);
/** Desktop-only commands that don't belong on a phone. */
const DESKTOP_ONLY = new Set(['Keyboard shortcuts', 'Close tab']);

function MoreSheet({ path, menus, account, extras, onClose }: {
  path: string; menus: Menu[]; account: { name: string; email: string; initial: string; items: MenuItem[] };
  extras: Array<{ label: string; run: () => void; detail?: string }>; onClose: () => void;
}) {
  const { kind, install } = useInstall();
  const [iosHelp, setIosHelp] = useState(false);
  const run = (fn: () => void) => () => { onClose(); fn(); };
  // Straight-to-a-page menus (My View, Owner) gather into one group; the others keep their names.
  const direct = menus.filter((m) => m.run && !m.disabled && m.label !== 'My View');
  const groups = menus.filter((m) => !m.run && !m.disabled)
    .map((m) => ({ label: m.label, items: m.items.filter(isCommand).filter((i) => !DESKTOP_ONLY.has(i.label)) }))
    .filter((g) => g.items.length);

  return (
    <Sheet title="More" onClose={onClose}>
      <div class="more-account">
        <span class="avatar avatar--large" aria-hidden="true">{account.initial}</span>
        <span class="more-account__who"><strong>{account.name}</strong>{account.email !== account.name && <small>{account.email}</small>}</span>
      </div>
      {groups.map((g) => (
        <section key={g.label} class="psheet-group">
          <h3 class="psheet-group__title">{g.label === 'File' ? 'Charts' : g.label}</h3>
          <ul class="psheet-list" role="list">
            {g.items.map((item) => (
              <li key={item.label} class="psheet-row">
                <button type="button" class="psheet-row__main" disabled={item.disabled} onClick={run(item.run)}>
                  <span class="psheet-row__label">{item.label.replace(/…$/, '')}</span>
                  {item.checked && <span class="psheet-row__tick" aria-label="current">•</span>}
                </button>
              </li>
            ))}
            {g.label === 'Tools' && direct.map((m) => (
              <li key={m.label} class="psheet-row">
                <button type="button" class="psheet-row__main" aria-current={m.current ? 'page' : undefined} onClick={run(m.run!)}>
                  <span class="psheet-row__label">{m.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section class="psheet-group">
        <h3 class="psheet-group__title">Appearance</h3>
        <ul class="psheet-list" role="list">
          {extras.map((x) => (
            <li key={x.label} class="psheet-row">
              <button type="button" class="psheet-row__main" onClick={run(x.run)}>
                <span class="psheet-row__label">{x.label}</span>
                {x.detail && <span class="psheet-row__detail">{x.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>
      {kind && (
        <section class="psheet-group">
          <h3 class="psheet-group__title">App</h3>
          <ul class="psheet-list" role="list">
            <li class="psheet-row">
              <button type="button" class="psheet-row__main"
                      onClick={kind === 'prompt' ? run(() => void install()) : () => setIosHelp(!iosHelp)} aria-expanded={kind === 'ios' ? iosHelp : undefined}>
                <span class="psheet-row__label">Install AstrologyStudio</span>
                <span class="psheet-row__detail">On your home screen</span>
              </button>
            </li>
          </ul>
          {kind === 'ios' && iosHelp && (
            <p class="psheet-help">In Safari, tap <strong>Share</strong> <span aria-hidden="true">(the square with an arrow)</span>, then <strong>Add to Home Screen</strong>. It then opens full screen, like any other app.</p>
          )}
        </section>
      )}
      <section class="psheet-group">
        <h3 class="psheet-group__title">Account</h3>
        <ul class="psheet-list" role="list">
          {account.items.filter(isCommand).map((item) => (
            <li key={item.label} class={`psheet-row${item.label === 'Log out' ? ' psheet-row--danger' : ''}`}>
              <button type="button" class="psheet-row__main" aria-current={item.label === 'Account' && path === '/account' ? 'page' : undefined} onClick={run(item.run)}>
                <span class="psheet-row__label">{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </Sheet>
  );
}

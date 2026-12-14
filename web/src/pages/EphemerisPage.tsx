/**
 * AstrologyStudio ·
 * web/src/pages/EphemerisPage.tsx
 *
 * A month of the ephemeris: daily positions at noon UT, geocentric or heliocentric, a page at a
 * time; and in its own tab the month's ingresses, stations, lunations and eclipses.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useState } from 'preact/hooks';
import { api, type ZodiacUsed } from '../api';
import { SIGNS, textGlyph, zodiac, zodiacText } from '../astro';
import { Loading, PageHeader, useLoad } from '../ui';
import { useView } from '../view';
import { useGlyphs } from './ChartView';
import { retroMark } from '../fmt';
import { Pages } from '../components/Pages';
import { oneOf, usePref } from '../prefs';

interface Month {
  year: number;
  month: number;
  days: Record<string, Record<string, { lon: number; speed: number }>>;
  events: Array<{ date: string; body: string; kind: 'ingress' | 'station'; sign?: number; direction?: string }>;
  lunations: Array<{ phase: string; datetime_utc: string; moon_longitude?: number }>;
  eclipses: Array<{ type: string; eclipse_type: string; datetime_utc: string }>;
  zodiac?: ZodiacUsed;
  sidereal_pending?: boolean;
}

const PHASES: Record<string, string> = { new_moon: 'New Moon', first_quarter: 'First quarter', full_moon: 'Full Moon', last_quarter: 'Last quarter' };

type Centre = 'geo' | 'helio';
type Tab = 'ephemeris' | 'month';

export function EphemerisPage() {
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getUTCFullYear(), m: now.getUTCMonth() + 1 });
  const [centre, setCentre] = usePref<Centre>('ephemeris-centre', 'geo', oneOf<Centre>('geo', 'helio'));
  const [tab, setTab] = useState<Tab>('ephemeris');
  const helio = centre === 'helio';
  const [data] = useLoad(() => api<Month>(`/ephemeris?year=${ym.y}&month=${ym.m}${helio ? '&helio=true' : ''}`), [ym.y, ym.m, helio]);
  const { catalog, body } = useView();
  const glyphs = useGlyphs();
  const label = (k: string) => catalog.bodies.find((b) => b.key === k)?.label ?? k;
  const step = (by: number) => setYm(({ y, m }) => {
    const t = y * 12 + (m - 1) + by;
    return { y: Math.floor(t / 12), m: (t % 12) + 1 };
  });
  const title = new Date(Date.UTC(ym.y, ym.m - 1, 1)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const controls = (
    <div class="moving ephemeris__controls">
      <div class="segmented">
        <button type="button" onClick={() => step(-1)} aria-label="Previous month">◀</button>
        <button type="button" class="is-active month-title">{title}</button>
        <button type="button" onClick={() => step(1)} aria-label="Next month">▶</button>
      </div>
      <label class="inline-select"><span>Go to</span>
        <input type="month" value={`${ym.y}-${String(ym.m).padStart(2, '0')}`}
               onChange={(e) => { const [y, m] = e.currentTarget.value.split('-').map(Number); if (y && m) setYm({ y, m }); }} />
      </label>
      <label class="inline-select"><span>Positions</span>
        <select value={centre} aria-label="Geocentric or heliocentric" onChange={(e) => setCentre(e.currentTarget.value as Centre)}>
          <option value="geo">Geocentric</option>
          <option value="helio">Heliocentric</option>
        </select>
      </label>
    </div>
  );

  return (
    <div class="fill-page ephemeris">
      <PageHeader title="Ephemeris" intro={`${helio ? 'Heliocentric' : 'Geocentric'} positions at noon UT each day.`} actions={controls} />
      <nav class="tabs" role="tablist" aria-label="Ephemeris">
        {([['ephemeris', 'Ephemeris'], ['month', 'This month']] as Array<[Tab, string]>).map(([key, name]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} class={tab === key ? 'is-active' : ''}
                  onClick={() => setTab(key)}>{name}</button>
        ))}
      </nav>
      <Loading result={data}>
        {() => {
          if (data.state !== 'ready') return null;
          const month = data.data;
          const days = Object.keys(month.days).sort();
          const present = new Set(days.flatMap((d) => Object.keys(month.days[d] ?? {})));
          // Heliocentric has no Sun, Moon or nodes but has the Earth.
          const columns = catalog.bodies.filter((b) => present.has(b.key) && b.group !== 'Angles' && b.key !== 'part_of_fortune'
            && (b.key === 'earth' ? helio : body(b.key)));
          const sidereal = (month.zodiac?.type === 'sidereal' || month.sidereal_pending)
            && <p class="muted small">{zodiacText(month.zodiac, month.sidereal_pending)}, from your active profile.</p>;
          if (tab === 'ephemeris') return (
            <section class="card fill-card ephemeris-card">
              <Pages items={days} row={35} head={40} of={`${ym.y}-${ym.m}-${centre}`}>
                {(shown) => (
                  <div class="table-scroll ephemeris-table">
                    <table class="table table--compact data-table">
                      <thead><tr><th class="ephemeris-table__day">Day</th>{columns.map((c) => <th key={c.key} title={c.label} class="glyph-head">{textGlyph(glyphs[c.key] ?? c.glyph)}</th>)}</tr></thead>
                      <tbody>
                        {shown.map((d) => (
                          <tr key={d}>
                            <td class="nowrap">{Number(d.slice(8))}</td>
                            {columns.map((c) => {
                              const p = month.days[d]![c.key];
                              return <td key={c.key} class="nowrap">{p ? <>{zodiac(p.lon)}{p.speed < 0 && <span class="retro">{retroMark()}</span>}</> : ''}</td>;
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Pages>
            </section>
          );
          const events = [
            ...month.lunations.map((l) => ({ when: l.datetime_utc, text: `${PHASES[l.phase] ?? l.phase}${l.moon_longitude !== undefined ? ` ${zodiac(l.moon_longitude)}` : ''}`, glyph: l.phase === 'full_moon' ? '○' : l.phase === 'new_moon' ? '●' : '◐' })),
            ...month.eclipses.map((e) => ({ when: e.datetime_utc, text: `${e.eclipse_type} ${e.type} eclipse`, glyph: '◉' })),
            ...month.events.map((e) => ({
              when: `${e.date}T12:00:00`,
              text: e.kind === 'ingress' ? `${label(e.body)} enters ${SIGNS[e.sign ?? 0]}` : `${label(e.body)} stations ${e.direction}`,
              glyph: glyphs[e.body] ?? '',
            })),
          ].sort((a, b) => a.when.localeCompare(b.when));
          return (
            <section class="card fill-card ephemeris-events">
              <p class="muted small ephemeris-events__note">
                Lunations and eclipses as seen from the Earth; ingresses and stations {helio ? 'heliocentric, ' : ''}dated to the noon after they happen.
              </p>
              {sidereal}
              {!events.length && <p class="muted">Nothing this month.</p>}
              <Pages items={events} row={44} head={0} of={`${ym.y}-${ym.m}-${centre}-events`}>
                {(shown) => (
                  <ul class="plain-list event-list">
                    {shown.map((e, i) => (
                      <li key={i}><span class="event-date">{Number(e.when.slice(8, 10))}</span><span class="glyph">{textGlyph(e.glyph)}</span> {e.text}</li>
                    ))}
                  </ul>
                )}
              </Pages>
            </section>
          );
        }}
      </Loading>
    </div>
  );
}

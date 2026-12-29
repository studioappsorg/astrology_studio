/**
 * AstrologyStudio ·
 * web/src/pages/MyView.tsx
 *
 * My View:
 *
 * the features, bodies and look you want. Only changes what you see. Seven tabs, each fitting the
 * window without scrolling: Features (and default school), Themes, Display (symbols, sizes and how
 * things are written), Charts & dials (layouts, tips and dial sizes), Bodies & points, Aspects
 * (which, orbs, colours) and Presets (sets of views charts open with).
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useEffect, useState } from 'preact/hooks';
import type { School } from '../api';
import { SCHOOL_DISPLAY } from '../display';
import { BODY_LETTERS, textGlyph } from '../astro';
import { oneOf, usePref } from '../prefs';
import { Button, describe, Notice, PageHeader } from '../ui';
import { useView } from '../view';
import { DisplayTab, ThemesTab } from './AppearanceTab';
import { AspectsTab } from './AspectsTab';
import { PresetsTab } from './PresetsTab';
import { ChartsDialsTab } from './ChartsDialsTab';

type Tab = 'features' | 'themes' | 'display' | 'charts' | 'bodies' | 'aspects' | 'presets';
const TABS: Array<[Tab, string]> = [
  ['features', 'Features'], ['themes', 'Themes'], ['display', 'Display'], ['charts', 'Charts & dials'],
  ['bodies', 'Bodies & points'], ['aspects', 'Aspects'], ['presets', 'Presets'],
];
const isTab = oneOf<Tab>('features', 'themes', 'display', 'charts', 'bodies', 'aspects', 'presets');

const FEATURE_HINTS: Record<string, string> = {
  transits: 'Transits around a chart, in event lists and on the dial',
  progressions: 'Secondary progressions, day for a year',
  solar_arc: 'Every natal point moved by the solar arc',
  returns: 'Solar and lunar returns',
  overview: 'The Overview tab: elements and modalities, the chart signature, hemispheres, chart shape, patterns and more',
  synastry: 'Two charts together, with the aspects between them',
  composite: 'The midpoint chart of two charts (Change → Derived chart → Composite)',
  davison: 'The chart for the midpoint in time and space (Change → Derived chart → Davison)',
  hellenistic: 'The Hellenistic chart: lots, sect and dignities, and Timing (profections, zodiacal releasing)',
  dials: 'Cosmobiology dials: 90°, and any other size you switch on under Charts & dials',
  midpoints: 'Midpoint trees, what\'s on the pointer, the midpoint sort and midpoint search, beside the dial',
  harmonics: 'Harmonic charts, from Change → Derived chart on the chart screen',
  heliocentric: 'Positions as seen from the Sun',
  time_tools: 'Lists of exact aspects over a range of dates',
  ephemeris: 'A month of daily positions, with ingresses and stations',
};

/** Bodies & points in four panels: planets, asteroids, points and angles, lots. A group not
 * named here gets a panel of its own, so nothing new is ever left out. */
const BODY_PANELS_BASE: Array<{ title: string; groups: string[] }> = [
  { title: 'Planets', groups: ['Planets'] },
  { title: 'Asteroids', groups: ['Asteroids'] },
  { title: 'Points and angles', groups: ['Points', 'Angles'] },
  { title: 'Lots', groups: ['Lots'] },
];

const OPENS_ON: Record<string, string> = { wheel: 'opens on the chart wheel', hellenistic: 'opens on the Hellenistic chart', dial: 'opens on the dial, in the Ebertin layout until you pick another' };

export function MyView() {
  const { catalog, feature, body, display, update, limitToSchool } = useView();
  const [tab, setTab] = usePref<Tab>('view-tab', 'features', isTab);
  // ?tab=presets (Manage presets… in the preset picker) opens on that tab.
  useEffect(() => {
    const asked = new URLSearchParams(location.search).get('tab');
    const wanted = asked === 'appearance' ? 'themes' : asked; // before 1.37 Themes and Display were one tab
    if (isTab(wanted) && wanted !== tab) setTab(wanted);
  }, []);
  const schools = catalog.schools ?? [];
  const school = display.school ?? 'self';
  const own = school === 'self';
  const schoolLabel = schools.find((x) => x.key === school)?.label ?? 'Self-selected';
  const limit = () => {
    const info = schools.find((x) => x.key === school);
    if (!info) return;
    const off = catalog.features.filter((f) => !info.features.includes(f.key) && feature(f.key)).map((f) => f.label);
    const on = catalog.features.filter((f) => info.features.includes(f.key) && !feature(f.key)).map((f) => f.label);
    const message = (own ? 'Go back to the most common techniques?' : `Switch off everything ${info.label} doesn't use?`)
      + (off.length ? `\n\nFeatures switched off: ${off.join(', ')}.` : '')
      + (on.length ? `\n\nFeatures switched on: ${on.join(', ')}.` : '')
      + (own ? '\n\nBodies go back to the usual list too.' : '\n\nBodies are set to the school\'s list too.')
      + ' You can switch anything back on afterwards.';
    if (confirm(message)) run(limitToSchool(school));
  };
  const [error, setError] = useState<string | null>(null);
  const run = (p: Promise<void>) => { setError(null); p.catch((e: unknown) => setError(describe(e))); };
  const groups = [...new Set(catalog.bodies.map((b) => b.group))];
  const named = new Set(BODY_PANELS_BASE.flatMap((p) => p.groups));
  const BODY_PANELS = [...BODY_PANELS_BASE, ...groups.filter((g) => !named.has(g)).map((g) => ({ title: g, groups: [g] }))];
  const setGroup = (group: string, on: boolean) =>
    run(update({ bodies: Object.fromEntries(catalog.bodies.filter((b) => b.group === group).map((b) => [b.key, on])) }));

  return (
    <div class="fill-page myview">
      <PageHeader title="My View" intro="Switch off what you don't use, and choose how charts look. It only changes what you see."
                  actions={<Button onClick={() => confirm('Put every feature, body, display choice and aspect colour back to how it started?') && run(update({ reset: true }))}>Reset to defaults</Button>} />
      {error && <Notice tone="error">{error}</Notice>}
      <nav class="tabs" role="tablist" aria-label="My View">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} class={tab === key ? 'is-active' : ''}
                  onClick={() => setTab(key)}>{label}</button>
        ))}
      </nav>
      {tab === 'themes' && <ThemesTab />}
      {tab === 'display' && <DisplayTab />}
      {tab === 'charts' && <ChartsDialsTab />}
      {tab === 'aspects' && <AspectsTab />}
      {tab === 'presets' && <PresetsTab />}
      {tab === 'features' && <div class="fill-row fill-row--features" role="tabpanel" aria-label="Features">
        <section class="card">
          <h2>Features</h2>
          <p class="muted small">Natal charts, positions, aspects and houses are always there.</p>
          <div class="feature-list feature-list--grid">
            {catalog.features.map((f) => (
              <label key={f.key} class="feature-row">
                <input type="checkbox" checked={feature(f.key)} onChange={(e) => run(update({ features: { [f.key]: e.currentTarget.checked } }))} />
                <span><strong>{f.label}</strong><small class="muted">{FEATURE_HINTS[f.key] ?? ''}</small></span>
              </label>
            ))}
          </div>
        </section>
        <section class="card">
            <h2>Default school</h2>
            <p class="muted small">Choosing a school doesn't switch anything on or off. With Self-selected you mix and match: start from the most common techniques and switch on what you need from any school under Features and Bodies &amp; points. With Modern Western, Hellenistic or Cosmobiology, charts open on that school's chart type each visit.</p>
            <fieldset class="switches switches--wide">
              <legend class="visually-hidden">Default school</legend>
              {schools.map((x) => (
                <label key={x.key} class="check">
                  <input type="radio" name="school" checked={school === x.key}
                         onChange={() => run(update({ display: { ...display, school: x.key as School } }))} />
                  <span><strong>{x.label}</strong> <small class="muted">{x.hint || OPENS_ON[SCHOOL_DISPLAY[x.key] ?? '']}</small></span>
                </label>
              ))}
            </fieldset>
            <Button onClick={limit}>{own ? 'Back to the most common techniques' : `Show only what ${schoolLabel} uses`}</Button>
        </section>
      </div>}
      {tab === 'bodies' && <div class="fill-row fill-row--bodies" role="tabpanel" aria-label="Bodies & points">
        {BODY_PANELS.map((panel) => {
          const here = panel.groups.filter((g) => groups.includes(g));
          if (!here.length) return null;
          return (
            <section key={panel.title} class="card bodies-panel">
              <h2>{panel.title}</h2>
              {here.map((group) => {
                const members = catalog.bodies.filter((b) => b.group === group);
                const on = members.filter((b) => body(b.key)).length;
                return (
                  <fieldset key={group} class="bodies-group">
                    <legend>
                      {here.length > 1 ? <span class="bodies-group__name">{group}</span> : <span class="visually-hidden">{group}</span>}
                      <span class="bodies-group__count muted">{on} of {members.length}</span>
                      <span class="bodies-group__all">
                        <button type="button" class="link-button" disabled={on === members.length} onClick={() => setGroup(group, true)}>All</button>
                        <button type="button" class="link-button" disabled={on === 0} onClick={() => setGroup(group, false)}>None</button>
                      </span>
                    </legend>
                    {members.map((b) => (
                      <label key={b.key} class="check bodies-row">
                        <input type="checkbox" checked={body(b.key)} onChange={(e) => run(update({ bodies: { [b.key]: e.currentTarget.checked } }))} />
                        <span class="glyph bodies-row__glyph" aria-hidden="true">{textGlyph(display.glyphs === 'letters' ? BODY_LETTERS[b.key] ?? b.glyph : b.glyph)}</span>
                        <span class="bodies-row__name">{b.label}</span>
                      </label>
                    ))}
                  </fieldset>
                );
              })}
            </section>
          );
        })}
      </div>}
    </div>
  );
}

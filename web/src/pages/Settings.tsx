/**
 * AstrologyStudio ·
 * web/src/pages/Settings.tsx
 *
 * Settings: your Defaults and Calculation (profiles), set out like My View: tabs, then panels side
 * by side that fill the window. ?section=calculation opens on one. What only the owner sets (ephemeralREST, business, email, new accounts, site themes) is in the Owner area.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useEffect, useState } from 'preact/hooks';
import { api, type Calculation, type Connection } from '../api';
import { Link, navigate } from '../router';
import { Button, Field, Notice, PageHeader, Select, useLoad, useSubmit } from '../ui';
import { Profiles } from './Profiles';
import { PROFILE_CHANGED } from '../appearance';
import { oneOf } from '../prefs';
import { PlaceField } from './ChartForm';
import { saveDefaults, useDefaults } from '../defaults';

type Section = 'defaults' | 'calculation';
const SECTIONS: Array<[Section, string]> = [
  ['defaults', 'Defaults'],
  ['calculation', 'Calculation'],
];
/** Sections that moved to the Owner area: an old link (?section=email) goes there. */
const OWNER_SECTIONS = ['ephemeral', 'business', 'email', 'accounts', 'themes'];
const isSection = oneOf<Section>(...SECTIONS.map(([key]) => key));

/** The section in the address (?section=calculation), so a reload or a link opens on it. */
function sectionFromAddress(): Section | null {
  const wanted = new URLSearchParams(location.search).get('section');
  return isSection(wanted) ? wanted : null;
}

export function SettingsPage() {
  const wanted = new URLSearchParams(location.search).get('section');
  const moved = wanted !== null && OWNER_SECTIONS.includes(wanted);
  useEffect(() => { if (moved) navigate(`/owner?section=${wanted}`, { replace: true }); }, [moved]);
  const [chosen, setChosen] = useState<Section>(() => sectionFromAddress() ?? 'defaults');
  const section = chosen;
  const choose = (next: Section) => {
    setChosen(next);
    const url = new URL(location.href);
    if (next === 'defaults') url.searchParams.delete('section');
    else url.searchParams.set('section', next);
    history.replaceState(null, '', url.pathname + url.search);
  };
  if (moved) return null;
  // Set out like My View: tabs, then panels side by side that end level above the status bar.
  return (
    <div class="fill-page settings-page">
      <PageHeader title="Settings" intro="Where new charts start, and how charts are worked out." />
      <nav class="tabs" role="tablist" aria-label="Settings">
        {SECTIONS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={section === key} class={section === key ? 'is-active' : ''}
                  onClick={() => choose(key)}>{label}</button>
        ))}
      </nav>
      {section === 'defaults' && (
        <div class="fill-row fill-row--settings" role="tabpanel" aria-label="Defaults">
          <DefaultsCard />
          <section class="card">
            <h2>My View</h2>
            <p class="muted small">Which features, bodies and points you see, your theme, your aspects and their colours, and how charts and dials are drawn, are all in My View.</p>
            <div class="actions"><Link href="/view" class="btn">Open My View</Link></div>
            <h2 class="settings-page__subhead">Calculation</h2>
            <p class="muted small">House system, zodiac (tropical or sidereal, and the ayanamsa), orbs and the Part of Fortune belong to a calculation profile, in the Calculation tab.</p>
            <div class="actions"><button type="button" class="btn" onClick={() => choose('calculation')}>Open Calculation</button></div>
          </section>
        </div>
      )}
      {section === 'calculation' && <Profiles />}
    </div>
  );
}

/** Your default house system (for profiles without their own) and your default place. */
function DefaultsCard() {
  const defaults = useDefaults();
  const [calc] = useLoad(() => api<Calculation>('/preferences/calculation'));
  const [system, setSystem] = useState('');
  const [place, setPlace] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (defaults) { setSystem(defaults.house_system); setPlace(defaults.place); }
  }, [defaults?.house_system, defaults?.place]);
  const { busy, error, onSubmit } = useSubmit(async () => {
    setSaved(false);
    await saveDefaults({ house_system: system, place: place.trim() });
    setSaved(true);
    window.dispatchEvent(new Event(PROFILE_CHANGED)); // charts on screen redraw their houses
  });
  const systems = calc.state === 'ready' ? calc.data.house_systems : [];
  return (
    <section class="card">
      <h2>Defaults</h2>
      <form class="form" onSubmit={onSubmit}>
        {error && <Notice tone="error">{error}</Notice>}
        {saved && <Notice tone="success">Saved.</Notice>}
        <Select label="Default house system" value={system} onValue={(v) => { setSystem(v); setSaved(false); }} id="field-default-house-system"
                options={systems.map((h): [string, string] => [h.key, h.label])}
                hint="Used by calculation profiles set to “My default”, and by charts set to Default." />
        <PlaceField value={place} onValue={(v) => { setPlace(v); setSaved(false); }} id="default-place" label="Default location" required={false}
                    hint="Where you usually are. New charts start with it, and transits and returns are worked out for it. Leave empty for none." />
        <div class="actions"><Button type="submit" variant="primary" busy={busy}>Save defaults</Button></div>
      </form>
    </section>
  );
}

export function ConnectionForm({ current, onSaved }: { current: Connection; onSaved: () => void }) {
  const [url, setUrl] = useState(current.url ?? '');
  const [saved, setSaved] = useState(false);
  const { busy, error, onSubmit } = useSubmit(async () => {
    setSaved(false);
    await api('/connection', 'PUT', { url });
    setSaved(true);
    onSaved();
  });
  return (
    <form class="form" onSubmit={onSubmit}>
      {current.url && !current.reachable && <Notice tone="error">{current.problem ?? "ephemeralREST isn't answering."}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {saved && <Notice tone="success">Connected.</Notice>}
      <Field label="ephemeralREST address" type="url" value={url} onValue={setUrl} placeholder="https://api.example.com"
             hint="Used by everyone on this install. It's checked before it's saved." required />
      <div class="actions"><Button type="submit" variant="primary" busy={busy}>Save and check</Button></div>
    </form>
  );
}


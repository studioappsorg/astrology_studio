/**
 * AstrologyStudio ·
 * web/src/pages/Owner.tsx
 *
 * The Owner area: everything only the owner sees or sets, in one place reached from the menu
 * bar, in sections: People, Activity, New accounts (sign-up and limits), Email (the mail server),
 * Email designs, Business, Site themes and ephemeralREST. Each fits the window, panels side by side. ?section=email opens on one. Everyone else gets "not found",
 * and the server refuses them every one of these calls anyway.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useEffect, useState } from 'preact/hooks';
import { api, type AuthStatus, type Connection, type Limits, type SiteKeyStatus } from '../api';
import { emptyLimits, LimitFields } from '../components/Activity';
import { useSession } from '../session';
import { Button, Checkbox, describe, Field, Loading, Notice, PageHeader, useLoad, useSubmit } from '../ui';
import { EmailSettings, EmailTest } from './EmailSettings';
import { EmailDelivery, EmailList, EmailLook } from './EmailDesigns';
import { LogoSettings } from './LogoSettings';
import { useAppearance } from '../appearance';
import { oneOf } from '../prefs';
import { ConnectionForm } from './Settings';
import { AllActivity, People } from './People';
import { NotFound } from './NotFound';
import { Pages } from '../components/Pages';

type Section = 'users' | 'activity' | 'accounts' | 'email' | 'designs' | 'business' | 'themes' | 'ephemeral';
const SECTIONS: Array<[Section, string]> = [
  ['users', 'People'],
  ['activity', 'Activity'],
  ['accounts', 'New accounts'],
  ['email', 'Email'],
  ['designs', 'Email designs'],
  ['business', 'Business'],
  ['themes', 'Site themes'],
  ['ephemeral', 'ephemeralREST'],
];
const isSection = oneOf<Section>(...SECTIONS.map(([key]) => key));

function sectionFromAddress(): Section | null {
  const wanted = new URLSearchParams(location.search).get('section');
  return isSection(wanted) ? wanted : null;
}

export function OwnerPage() {
  const { session } = useSession();
  return session.user.is_owner ? <OwnerArea /> : <NotFound />;
}

function OwnerArea() {
  const [section, setSection] = useState<Section>(() => sectionFromAddress() ?? 'users');
  const choose = (next: Section) => {
    setSection(next);
    const url = new URL(location.href);
    if (next === 'users') url.searchParams.delete('section');
    else url.searchParams.set('section', next);
    history.replaceState(null, '', url.pathname + url.search);
  };
  const label = SECTIONS.find(([key]) => key === section)?.[1];
  // Like every screen, it fits the window: the panels sit side by side and reach down to the
  // status bar, the long lists a page at a time.
  return (
    <div class="fill-page owner">
      <PageHeader title="Owner" intro="Running this site: only you see this." />
      <div class="tabs" role="tablist" aria-label="Owner">
        {SECTIONS.map(([key, name]) => (
          <button key={key} type="button" role="tab" aria-selected={section === key} class={section === key ? 'is-active' : ''}
                  onClick={() => choose(key)}>{name}</button>
        ))}
      </div>
      {section === 'users' || section === 'activity' ? (
        <section class="card fill-card owner__list" role="tabpanel" aria-label={label}>
          {section === 'users' ? <People /> : <AllActivity />}
        </section>
      ) : (
        <div class={`fill-row owner__row owner__row--${section}`} role="tabpanel" aria-label={label}>
          {section === 'accounts' && <><Registration /><DefaultLimits /></>}
          {section === 'email' && <><EmailSettings /><div class="fill-stack"><EmailTest /><EmailDelivery /></div></>}
          {section === 'designs' && <><EmailLook /><EmailList /></>}
          {section === 'business' && <LogoSettings />}
          {section === 'themes' && <SiteThemes />}
          {section === 'ephemeral' && <EphemeralCards />}
        </div>
      )}
    </div>
  );
}

/** The ephemeralREST address everyone here uses, and beside it the site key. */
function EphemeralCards() {
  const [connection, reload] = useLoad(() => api<Connection>('/connection'));
  return (
    <>
      <section class="card form-card">
        <h2>ephemeralREST</h2>
        <p class="muted">The calculation service that stores your charts and works out every position.</p>
        <Loading result={connection}>
          {() => connection.state === 'ready' && <ConnectionForm current={connection.data} onSaved={reload} />}
        </Loading>
      </section>
      <section class="card form-card"><SiteKey /></section>
    </>
  );
}

/** The site key: an ephemeralREST domain key for this site's address, so sign-up and password
 * emails link back to this site's own pages instead of ephemeralREST's. */
function SiteKey() {
  const [status, reload] = useLoad(() => api<SiteKeyStatus>('/connection/site-key'));
  const [key, setKey] = useState('');
  const [forgetError, setForgetError] = useState<string | null>(null);
  const { busy, error, onSubmit } = useSubmit(async () => {
    await api('/connection/site-key', 'PUT', { api_key: key });
    setKey('');
    reload();
  });
  const forget = () => {
    if (!confirm('Forget the site key? Sign-up emails will link to ephemeralREST\'s pages again.')) return;
    api('/connection/site-key', 'DELETE').then(reload).catch((e: unknown) => setForgetError(describe(e)));
  };
  return (
    <form class="form" onSubmit={onSubmit}>
      <h2>Site key</h2>
      <p class="muted">
        A domain key for this site's address, from ephemeralREST. With one, people sign up and reset their password on
        this site's own pages, and the emailed links come back here. Without one, those links go to ephemeralREST's site.
      </p>
      <Loading result={status}>
        {() => status.state === 'ready' && (
          <>
            {status.data.configured && (
              <dl class="facts">
                <div><dt>Key</dt><dd><code>{status.data.prefix}…</code> for {status.data.domain}</dd></div>
                <div><dt>Emailed links</dt><dd>{status.data.links_here
                  ? `Come back to ${status.data.origin}`
                  : `Go to ephemeralREST's pages${status.data.reason ? `: ${status.data.reason}` : ''}`}</dd></div>
              </dl>
            )}
            {error && <Notice tone="error">{error}</Notice>}
            {forgetError && <Notice tone="error">{forgetError}</Notice>}
            <Field label={status.data.configured ? 'Replace the site key' : 'Site key'} type="password" value={key} onValue={setKey}
                   autoComplete="off" placeholder="eph_…" id="field-site-key" required
                   hint={`It must be for ${new URL(status.data.origin).hostname} (or the domain it's part of). Saving it registers this address with the key.`} />
            <div class="actions">
              <Button type="submit" variant="primary" busy={busy}>Check and save</Button>
              {status.data.configured && <Button variant="danger" onClick={forget}>Forget site key</Button>}
            </div>
          </>
        )}
      </Loading>
    </form>
  );
}

/** Whether new people can create their own accounts from the login page, and what's still needed
 * for sign-up to run entirely on this site. */
function Registration() {
  const [status, reload] = useLoad(() => api<AuthStatus>('/auth/status'));
  const [readiness, recheck] = useLoad(() => api<{ hosted: boolean; ready: boolean; missing: string[] }>('/auth/signup-readiness'));
  const [error, setError] = useState<string | null>(null);
  const change = (open: boolean) => {
    setError(null);
    api('/auth/registration', 'PUT', { open }).then(reload).catch((e: unknown) => setError(describe(e)));
  };
  const hosted = readiness.state === 'ready' && readiness.data.hosted;
  return (
    <section class="card form-card">
      <h2>New accounts</h2>
      <p class="muted">
        Let people create their own accounts from the login page. Each account is made with ephemeralREST.
        With a site key, this site's email and email delivery set up, it all happens here: one emailed link from
        this site, choose a password, done, and every email carries your designs.
        {hosted
          ? ' This is a hosted service, so nobody is sent to ephemeralREST: sign-up waits until that\'s all set up.'
          : ' Without them, people verify their email and set a password on ephemeralREST\'s site and get its emails.'}
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      <Loading result={status}>
        {() => status.state === 'ready' && (
          <>
            <Checkbox label="Allow new people to create accounts" checked={status.data.registration_open} onChecked={change} />
            {readiness.state === 'ready' && (readiness.data.ready
              ? <p class="muted small">Sign-up runs entirely on this site.</p>
              : (
                <>
                  <p class="muted small">
                    {hosted && status.data.registration_open
                      ? 'Nobody can sign up yet. Still to do:'
                      : 'For sign-up to run entirely on this site, still to do:'}
                  </p>
                  <ul class="checklist">{readiness.data.missing.map((m) => <li key={m}>{m}</li>)}</ul>
                  <div class="actions"><Button onClick={() => { recheck(); reload(); }}>Check again</Button></div>
                </>
              ))}
          </>
        )}
      </Loading>
    </section>
  );
}

/** Limits for everyone without their own, and the time zone hours and days are counted in. */
function DefaultLimits() {
  const [current] = useLoad(() => api<{ limits: Limits; time_zone: string }>('/settings/default-limits'));
  const [values, setValues] = useState<Limits>(emptyLimits());
  const [zone, setZone] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (current.state === 'ready') { setValues(current.data.limits); setZone(current.data.time_zone); }
  }, [current.state]);
  const { busy, error, onSubmit } = useSubmit(async () => {
    setSaved(false);
    await api('/settings/default-limits', 'PUT', { limits: values, time_zone: zone.trim() || 'UTC' });
    setSaved(true);
  });
  return (
    <section class="card form-card">
      <h2>Limits</h2>
      <p class="muted">
        How many calls this site may send to ephemeralREST for each person, for everyone without limits of their own
        (set those under People). Charts already loaded cost nothing, and you're never limited. Leave a box empty for no limit.
      </p>
      <form class="form" onSubmit={onSubmit}>
        {error && <Notice tone="error">{error}</Notice>}
        {saved && <Notice tone="success">Saved.</Notice>}
        <LimitFields value={values} onValue={(v) => { setValues(v); setSaved(false); }} idPrefix="default-limit" />
        <Field label="Time zone" value={zone} onValue={(v) => { setZone(v); setSaved(false); }} id="limits-time-zone"
               placeholder="UTC" hint="Where hours, days, weeks (from Monday) and months start, such as Australia/Perth." />
        <div class="actions"><Button type="submit" variant="primary" busy={busy}>Save limits</Button></div>
      </form>
    </section>
  );
}

/** Themes everyone on this install can choose, and the theme new accounts start with (owner). */
function SiteThemes() {
  const { view, withdrawTheme, setSiteDefault } = useAppearance();
  const [error, setError] = useState<string | null>(null);
  const run = (p: Promise<unknown>) => { setError(null); p.catch((e: unknown) => setError(describe(e))); };
  const site = view.themes.filter((t) => t.kind === 'site');
  const choices = view.themes.filter((t) => t.kind === 'builtin' || t.kind === 'site');
  return (
    <>
      <section class="card form-card">
        <h2>Theme for new accounts</h2>
        <p class="muted">What new accounts start with. People who have already chosen a theme keep theirs.</p>
        {error && <Notice tone="error">{error}</Notice>}
        <label class="field">
          <span>Theme for new accounts</span>
          <select value={view.site_default} onChange={(e) => run(setSiteDefault(e.currentTarget.value))}>
            {choices.map((t) => <option key={t.id} value={t.id}>{t.name}{t.kind === 'site' ? ' (shared)' : ''}</option>)}
          </select>
        </label>
      </section>
      <section class="card form-card">
        <h2>Shared themes</h2>
        <p class="muted">Themes you share are offered to everyone here. To share one of yours, choose “Share with everyone” on it in My View → Themes.</p>
        {site.length > 0 ? (
          <Pages items={site} row={44} head={0}>
            {(shown) => (
              <ul class="plain-list">
                {shown.map((t) => (
                  <li key={t.id} class="plain-list__row">
                    <span>{t.name}</span>
                    <button type="button" class="link-button link-button--danger"
                            onClick={() => confirm(`Stop sharing “${t.name}”? Anyone using it goes back to the theme for new accounts.`) && run(withdrawTheme(t.id))}>
                      Stop sharing
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Pages>
        ) : <p class="muted small">No themes shared yet.</p>}
      </section>
    </>
  );
}

/**
 * AstrologyStudio ·
 * web/src/pages/ChartForm.tsx
 *
 * New chart, or editing one:
 *
 * a dialog in the middle of the screen, like the chart screen's Change dialog: from the chart
 * library it opens over the library, from a chart over the chart; saving opens the chart. Two tabs,
 * so it never scrolls: Birth data (what the chart is worked out from, kept in ephemeralREST) and
 * Details (house system, rating, folder, tags, source and notes). Correcting birth data
 * recalculates the chart for everyone who has it.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { api, type ChartDetail, type Folder } from '../api';
import { closeTab, refreshCharts } from '../frame/store';
import { navigate } from '../router';
import { PROFILE_CHANGED } from '../appearance';
import { Button, Checkbox, describe, Field, Loading, Notice, Select, TextArea, useDebounced, useLoad, useSubmit } from '../ui';
import { plainWording } from '../hosted';
import { Modal, ModalBody, ModalFooter } from '../components/Modal';
import { HouseSystemSelect } from '../components/HouseSystemSelect';
import { TagInput } from '../components/TagInput';
import { useDefaults } from '../defaults';

const RATINGS: Array<[string, string]> = [
  ['', 'Not rated'], ['AA', 'AA: from a birth record'], ['A', 'A: from memory or news'], ['B', 'B: biography'],
  ['C', 'C: caution, source unclear'], ['DD', 'DD: conflicting'], ['X', 'X: no time'], ['XX', 'XX: no date or time'],
];

export function NewChart() {
  return <ChartForm />;
}

/** Editing a chart. `onClose` is what Cancel (and the dialog's close) does: back to the chart by
 * default, or (from the chart library) just closing the dialog. Saving always opens the chart. */
export function EditChart({ id, onClose, onRemoved }: { id: string; onClose?: () => void; onRemoved?: () => void }) {
  const [chart] = useLoad(() => api<ChartDetail>(`/charts/${id}`), [id]);
  return <Loading result={chart}>{() => chart.state === 'ready' && <ChartForm existing={chart.data} onClose={onClose} onRemoved={onRemoved} />}</Loading>;
}

type Tab = 'birth' | 'details';

function ChartForm({ existing, onClose, onRemoved }: { existing?: ChartDetail; onClose?: () => void; onRemoved?: () => void }) {
  const [tab, setTab] = useState<Tab>('birth');
  const note = existing?.note;
  const [name, setName] = useState(existing?.name ?? '');
  const [date, setDate] = useState(existing?.date ?? '');
  const [time, setTime] = useState(existing && !note?.time_unknown ? existing.time ?? '' : '');
  const [timeUnknown, setTimeUnknown] = useState(note?.time_unknown ?? false);
  const [place, setPlace] = useState(existing?.place ?? '');
  const [manualOffset, setManualOffset] = useState(Boolean(note?.utc_offset));
  const [offset, setOffset] = useState(note?.utc_offset ?? '');
  const [folder, setFolder] = useState(note?.folder_id ?? '');
  const [tags, setTags] = useState<string[]>(note?.tags ?? []);
  const [known] = useLoad(() => api<{ tags: string[] }>('/charts'));
  const [rating, setRating] = useState(note?.rating ?? '');
  const [source, setSource] = useState(note?.source ?? '');
  const [notes, setNotes] = useState(note?.notes ?? '');
  const [houseSystem, setHouseSystem] = useState(note?.house_system ?? '');
  const [folders] = useLoad(() => api<{ data: Folder[] }>('/folders'));
  // A new chart starts at your default place, until you type another.
  const defaults = useDefaults();
  const placeTouched = useRef(false);
  useEffect(() => {
    if (!existing && !placeTouched.current && defaults?.place) setPlace(defaults.place);
  }, [defaults?.place]);
  const typePlace = (v: string) => { placeTouched.current = true; setPlace(v); };

  const { busy, error, onSubmit } = useSubmit(async () => {
    const body = {
      name, date, time: timeUnknown || !time ? null : time, place,
      utc_offset: manualOffset ? offset.trim() : '',
      folder_id: folder || null,
      tags,
      rating, source, notes, house_system: houseSystem,
    };
    if (existing) {
      const changes: Record<string, unknown> = { name, folder_id: body.folder_id, tags: body.tags, rating, source, notes };
      if (houseSystem !== existing.note.house_system) changes.house_system = houseSystem;
      const birthChanged = date !== existing.date || place !== existing.place || body.utc_offset !== existing.note.utc_offset
        || timeUnknown !== existing.note.time_unknown || (!timeUnknown && time !== (existing.time ?? ''));
      if (birthChanged) Object.assign(changes, { date, time: body.time, time_unknown: timeUnknown || !time, place, utc_offset: body.utc_offset });
      await api(`/charts/${existing.id}`, 'PATCH', changes);
      refreshCharts();
      window.dispatchEvent(new Event(PROFILE_CHANGED)); // the chart (if it's behind) redraws with the changes
      navigate(`/charts/${existing.id}`);
    } else {
      const created = await api<{ id: string }>('/charts', 'POST', body);
      closeTab('/charts/new', null); // the new chart opens in its own tab instead
      navigate(`/charts/${created.id}`);
    }
  });

  const remove = (chart: ChartDetail) => {
    if (!confirm(`Remove ${chart.name} from your charts?${plainWording() ? '' : ' It stays in ephemeralREST for anyone else who has it.'}`)) return;
    api(`/charts/${chart.id}`, 'DELETE').then(() => { refreshCharts(); if (onRemoved) onRemoved(); else navigate('/charts'); })
      .catch((e: unknown) => alert(describe(e)));
  };

  const cancel = () => {
    closeTab('/charts/new', null);
    navigate('/charts');
  };

  // Details in use on a chart: a dot on the Details tab says there's something there.
  const hasDetails = Boolean(houseSystem || rating || folder || tags.length || source.trim() || notes.trim());
  const tabs = (
    <div class="segmented modal__tabs" role="tablist" aria-label="Chart form">
      {([['birth', 'Birth data'], ['details', 'Details']] as const).map(([t, label]) => (
        <button key={t} type="button" role="tab" aria-selected={tab === t} aria-controls={`chart-form-${t}`}
                class={tab === t ? 'is-active' : ''} onClick={() => setTab(t)}>
          {label}{t === 'details' && hasDetails && <span class="tab-dot" aria-label=" (has details)" />}
        </button>
      ))}
    </div>
  );
  // Both tabs stay in the form, so Save saves both. A required field left empty on the tab
  // that's hidden brings that tab forward to say so.
  const onInvalid = (e: Event) => {
    const panel = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    const wanted = panel?.dataset.tab as Tab | undefined;
    if (wanted && wanted !== tab) {
      setTab(wanted);
      setTimeout(() => (e.target as HTMLInputElement).reportValidity(), 0);
    }
  };
  const fields = (
    <>
      {error && <Notice tone="error">{error}</Notice>}
      {tabs}
      <div class="chart-form__panels">
      <div id="chart-form-birth" role="tabpanel" data-tab="birth" class="chart-form__tab" hidden={tab !== 'birth'}>
        <Field label="Name" value={name} onValue={setName} required />
        <div class="form-grid form-grid--3">
          <Field label="Date" type={'date' as 'text'} value={date} onValue={setDate} required />
          <Field label="Time" type={'time' as 'text'} value={timeUnknown ? '' : time} onValue={setTime}
                 hint={timeUnknown ? 'Set for noon' : 'Local time at the place'} />
          <div class="field field--check"><Checkbox label="Time unknown" checked={timeUnknown} onChecked={setTimeUnknown} /></div>
        </div>
        <PlaceField value={place} onValue={typePlace} />
        <Checkbox label="Set the UTC offset myself" checked={manualOffset} onChecked={setManualOffset}
                  hint="For wartime or local mean time, where the automatic time zone may be wrong." />
        {manualOffset && <Field label="UTC offset" value={offset} onValue={setOffset} placeholder="+10:00" required />}
      </div>
      <div id="chart-form-details" role="tabpanel" data-tab="details" class="chart-form__tab" hidden={tab !== 'details'}>
        <div class="form-grid">
          <HouseSystemSelect value={houseSystem} onValue={setHouseSystem} id="field-house-system" />
          <Select label="Rodden rating" value={rating} onValue={setRating} options={RATINGS} />
        </div>
        <div class="form-grid">
          <Select label="Folder" value={folder} onValue={setFolder}
                  options={[['', 'None'], ...(folders.state === 'ready' ? folders.data.data.map((f): [string, string] => [f.id, f.name]) : [])]} />
          <TagInput value={tags} onValue={setTags} suggestions={known.state === 'ready' ? known.data.tags : []} />
        </div>
        <Field label="Source" value={source} onValue={setSource} placeholder="Birth certificate" />
        <TextArea label="Notes" value={notes} onValue={setNotes} />
      </div>
      </div>
    </>
  );

  if (!existing) {
    return (
      <Modal title="New chart" onClose={cancel} wide>
        <form class="modal__form chart-form" onSubmit={onSubmit} onInvalidCapture={onInvalid}>
          <ModalBody>{fields}</ModalBody>
          <ModalFooter>
            <span class="muted small modal__note">Saved to your charts.</span>
            <Button onClick={cancel}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>Calculate and save</Button>
          </ModalFooter>
        </form>
      </Modal>
    );
  }

  const back = onClose ?? (() => navigate(`/charts/${existing.id}`));
  return (
    <Modal title={`Edit ${existing.name}`} onClose={back} wide>
      <form class="modal__form chart-form" onSubmit={onSubmit} onInvalidCapture={onInvalid}>
        <ModalBody>{fields}</ModalBody>
        <ModalFooter>
          <span class="modal__note"><Button variant="danger" onClick={() => remove(existing)}>Remove from my charts</Button></span>
          <Button onClick={back}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>Save</Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

/** A place name with suggestions from ephemeralREST as you type. Coordinates like "-31.95, 115.86" work too. */
export function PlaceField({ value, onValue, id = 'place', label = 'Place', required = true, hint }: {
  value: string; onValue: (v: string) => void; id?: string; label?: string; required?: boolean; hint?: string;
}) {
  const [options, setOptions] = useState<string[]>([]);
  const typed = useDebounced(value, 300);
  useEffect(() => {
    if (typed.trim().length < 2 || /^-?\d/.test(typed.trim())) { setOptions([]); return; }
    let current = true;
    api<{ data: Array<{ name: string }> }>(`/places?q=${encodeURIComponent(typed.trim())}`)
      .then((r) => current && setOptions(r.data.map((p) => p.name)))
      .catch(() => current && setOptions([]));
    return () => { current = false; };
  }, [typed]);
  return (
    <label class="field" for={`field-${id}`}>
      <span>{label}</span>
      <input id={`field-${id}`} list={`${id}-options`} value={value} onInput={(e) => onValue(e.currentTarget.value)}
             autoComplete="off" placeholder="Perth, Australia" required={required} />
      <datalist id={`${id}-options`}>{options.map((o) => <option key={o} value={o} />)}</datalist>
      <small class="muted">{hint ?? 'A town or city, or latitude and longitude such as -31.95, 115.86.'}</small>
    </label>
  );
}

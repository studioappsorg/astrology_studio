/**
 * AstrologyStudio ·
 * web/src/pages/Charts.tsx
 *
 * Your charts:
 *
 * search, folders, tags, and adding new or shared charts. Tick charts to move them into a
 * folder or delete them together. The list comes a page at a time.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { onFindChart } from '../frame/layout';
import { api, ApiError, type ChartSummary, type Folder } from '../api';
import { Link, navigate } from '../router';
import { Button, count, describe, EmptyState, Field, Loading, Notice, PageHeader, Select, useDebounced, useLoad, useSubmit } from '../ui';
import { Modal, ModalBody, ModalFooter } from '../components/Modal';
import { Pages } from '../components/Pages';
import { date as fmtDate, time as fmtTime } from '../fmt';
import { plainWording } from '../hosted';
import { EditChart } from './ChartForm';

interface ChartList {
  data: ChartSummary[];
  tags: string[];
}

export function Charts() {
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState<string>('');
  const [tag, setTag] = useState<string>('');
  const [importing, setImporting] = useState(() => new URLSearchParams(location.search).get('add') === 'shared');
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [shown, setShown] = useState<ChartSummary[]>([]);
  const [asking, setAsking] = useState<'move' | 'delete' | null>(null);
  /** The chart whose Edit dialog is open over the library (saving it opens the chart). */
  const [editing, setEditing] = useState<string | null>(null);
  const search = useDebounced(q, 250);
  // Ctrl+K and File → Open chart land here with the cursor in the search.
  const searchBox = useRef<HTMLInputElement>(null);
  useEffect(() => onFindChart(() => { searchBox.current?.focus(); searchBox.current?.select(); }), []);
  const params = new URLSearchParams();
  if (search.trim()) params.set('q', search.trim());
  if (folder) params.set('folder', folder);
  if (tag) params.set('tag', tag);
  const [list, reload] = useLoad(() => api<ChartList>(`/charts?${params.toString()}`), [search, folder, tag]);
  const [folders, reloadFolders] = useLoad(() => api<{ data: Folder[] }>('/folders'));
  const refresh = () => { reload(); reloadFolders(); };
  // Ticks only count for charts still in the list showing.
  const listed = list.state === 'ready' ? list.data.data : [];
  const chosen = listed.filter((c) => picked.has(c.id)).map((c) => c.id);
  const tick = (id: string, on: boolean) => setPicked((now) => { const next = new Set(now); if (on) next.add(id); else next.delete(id); return next; });
  const allShown = shown.length > 0 && shown.every((c) => picked.has(c.id));
  const tickShown = (on: boolean) => setPicked((now) => { const next = new Set(now); for (const c of shown) if (on) next.add(c.id); else next.delete(c.id); return next; });
  const done = () => { setAsking(null); setPicked(new Set()); refresh(); };

  const needsSetup = list.state === 'error' && /API key|ephemeralREST isn't set up/i.test(list.error);

  return (
    <>
      <PageHeader
        title="Charts"
        actions={
          <>
            <Button onClick={() => setImporting(!importing)}>Add a shared chart</Button>
            <Link href="/charts/new" class="btn btn--primary">New chart</Link>
          </>
        }
      />
      {editing && <EditChart id={editing} onClose={() => setEditing(null)} onRemoved={() => { setEditing(null); refresh(); }} />}
      {importing && <ImportChart onDone={(id) => navigate(`/charts/${id}`)} onCancel={() => setImporting(false)} />}
      {needsSetup ? (
        plainWording() ? (
          <EmptyState title="Your account isn't quite ready">
            <p>Log out and log in again to finish setting it up. If that doesn't help, contact us.</p>
          </EmptyState>
        ) : (
          <EmptyState title="Almost ready">
            <p>Connect to ephemeralREST and add your API key first. <Link href="/start">Getting started</Link></p>
          </EmptyState>
        )
      ) : (
        <div class="library">
          <aside class="library__side">
            <FolderList folders={folders.state === 'ready' ? folders.data.data : []} current={folder} onPick={setFolder}
                        onChanged={refresh} />
            {list.state === 'ready' && list.data.tags.length > 0 && (
              <div class="side-group">
                <h3>Tags</h3>
                <div class="tag-cloud">
                  {list.data.tags.map((t) => (
                    <button key={t} type="button" class={`tag${tag === t ? ' is-active' : ''}`} onClick={() => setTag(tag === t ? '' : t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
          <section class="library__main">
            <div class="toolbar">
              <input ref={searchBox} class="search" type="search" placeholder="Search by name, date (1985-06), place, tag or notes" value={q}
                     onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search charts" />
            </div>
            <Loading result={list}>
              {() => list.state === 'ready' && (
                list.data.data.length === 0 ? (
                  search || folder || tag ? <EmptyState title="No charts match" /> : (
                    <div class="welcome card">
                      <h2>Welcome to AstrologyStudio</h2>
                      <p class="muted">Start with a chart: a name, and the date, time and place of birth. You can add more charts,
                        and transits, returns and other charts worked out from them, whenever you like.</p>
                      <div class="actions"><Link href="/charts/new" class="btn btn--primary">Add your first chart</Link></div>
                    </div>
                  )
                ) : (
                  <Pages items={list.data.data} row={47} head={42} foot={52} of={params.toString()} onShown={setShown}>
                    {(page) => (
                      <table class="table table--rows table--picks">
                        <thead>
                          <tr>
                            <th class="pick">
                              <input type="checkbox" checked={allShown} aria-label="Tick every chart on this page"
                                     onChange={(e) => tickShown(e.currentTarget.checked)} />
                            </th>
                            <th>Name</th><th>Born</th><th class="hide-sm">Place</th><th class="hide-sm">Rating</th><th />
                          </tr>
                        </thead>
                        <tbody>
                          {page.map((c) => (
                            <tr key={c.id} class={picked.has(c.id) ? 'is-picked' : ''} onClick={() => navigate(`/charts/${c.id}`)}>
                              <td class="pick" onClick={(e) => { e.stopPropagation(); tick(c.id, !picked.has(c.id)); }}>
                                <input type="checkbox" checked={picked.has(c.id)} aria-label={`Tick ${c.name}`}
                                       onClick={(e) => e.stopPropagation()} onChange={(e) => tick(c.id, e.currentTarget.checked)} />
                              </td>
                              <td>
                                <Link href={`/charts/${c.id}`}>{c.name}</Link>
                                {c.tags.map((t) => <span key={t} class="badge">{t}</span>)}
                              </td>
                              <td class="nowrap">{c.date ? fmtDate(c.date) : '—'} {c.time_unknown ? <span class="muted">time unknown</span> : fmtTime(c.time)}</td>
                              <td class="hide-sm">{c.place ?? '—'}</td>
                              <td class="hide-sm">{c.rating || <span class="muted">—</span>}</td>
                              <td class="num">
                                <button type="button" class="link-button" onClick={(e) => { e.stopPropagation(); setEditing(c.id); }}>Edit</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </Pages>
                )
              )}
            </Loading>
            {list.state === 'ready' && list.data.data.length > 0 && (
              <div class="list-actions">
                <Button onClick={() => setAsking('move')} disabled={!chosen.length}>Move</Button>
                <Button variant="danger" onClick={() => setAsking('delete')} disabled={!chosen.length}>Delete</Button>
                <span class="muted small">
                  {chosen.length ? <>{count(chosen.length, 'chart')} ticked · <button type="button" class="link-button" onClick={() => setPicked(new Set())}>Clear</button></>
                    : 'Tick charts to move or delete them.'}
                </span>
              </div>
            )}
          </section>
        </div>
      )}
      {asking === 'move' && (
        <MoveCharts ids={chosen} folders={folders.state === 'ready' ? folders.data.data : []} current={folder}
                    onDone={done} onCancel={() => setAsking(null)} />
      )}
      {asking === 'delete' && <DeleteCharts ids={chosen} onDone={done} onCancel={() => setAsking(null)} />}
    </>
  );
}

/** Moving the ticked charts into a folder (a new one, if wanted), or out of their folders. */
function MoveCharts({ ids, folders, current, onDone, onCancel }: {
  ids: string[]; folders: Folder[]; current: string; onDone: () => void; onCancel: () => void;
}) {
  const NEW = '+new';
  const [to, setTo] = useState(() => folders.find((f) => f.id !== current)?.id ?? (folders.length ? 'none' : NEW));
  const [name, setName] = useState('');
  const { busy, error, onSubmit } = useSubmit(async () => {
    let folderId: string | null = to === 'none' ? null : to;
    if (to === NEW) folderId = (await api<Folder>('/folders', 'POST', { name: name.trim() })).id;
    await api('/charts/move', 'POST', { ids, folder_id: folderId });
    onDone();
  });
  return (
    <Modal title={`Move ${count(ids.length, 'chart')}`} onClose={onCancel}>
      <form class="modal__form" onSubmit={onSubmit}>
        <ModalBody>
          {error && <Notice tone="error">{error}</Notice>}
          <Select label="Move to" id="move-to" value={to} onValue={setTo}
                  options={[...folders.map((f): [string, string] => [f.id, f.name]), ['none', 'Not in a folder'], [NEW, 'A new folder…']]} />
          {to === NEW && <Field label="New folder's name" value={name} onValue={setName} id="move-new" required />}
        </ModalBody>
        <ModalFooter>
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy} disabled={to === NEW && !name.trim()}>Move</Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

/** "Are you sure?" before deleting the ticked charts. */
function DeleteCharts({ ids, onDone, onCancel }: { ids: string[]; onDone: () => void; onCancel: () => void }) {
  const { busy, error, onSubmit } = useSubmit(async () => {
    await api('/charts/remove', 'POST', { ids });
    onDone();
  });
  const one = ids.length === 1;
  return (
    <Modal title="Are you sure?" onClose={onCancel}>
      <form class="modal__form" onSubmit={onSubmit}>
        <ModalBody>
          {error && <Notice tone="error">{error}</Notice>}
          <p>Delete {one ? 'this chart' : `these ${ids.length} charts`} from your list? {one ? 'Its' : 'Their'} notes, tags and
            ratings go too, and so do any composite and Davison charts made with {one ? 'it' : 'them'}. This can't be undone.</p>
        </ModalBody>
        <ModalFooter>
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="danger" busy={busy}>Delete {count(ids.length, 'chart')}</Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

function FolderList({ folders, current, onPick, onChanged }: {
  folders: Folder[]; current: string; onPick: (id: string) => void; onChanged: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = (e: Event) => {
    e.preventDefault();
    api('/folders', 'POST', { name }).then(() => { setName(''); setAdding(false); onChanged(); })
      .catch((err: unknown) => setError(describe(err)));
  };
  const rename = (f: Folder) => {
    const next = prompt('Rename folder', f.name);
    if (next && next !== f.name) api(`/folders/${f.id}`, 'PATCH', { name: next }).then(onChanged).catch((err: unknown) => setError(describe(err)));
  };
  const remove = (f: Folder) => {
    if (!confirm(`Remove the folder "${f.name}"? Its charts stay in your list.`)) return;
    api(`/folders/${f.id}`, 'DELETE').then(() => { if (current === f.id) onPick(''); onChanged(); })
      .catch((err: unknown) => setError(describe(err)));
  };
  const item = (id: string, label: string, count?: number) => (
    <button type="button" class={`side-link${current === id ? ' is-active' : ''}`} onClick={() => onPick(id)}>
      <span>{label}</span>{count !== undefined && <small>{count}</small>}
    </button>
  );
  return (
    <div class="side-group">
      <h3>Folders</h3>
      {item('', 'All charts')}
      {folders.map((f) => (
        <div key={f.id} class="side-row">
          {item(f.id, f.name, f.charts)}
          {current === f.id && (
            <span class="side-row__actions">
              <button type="button" class="link-button" onClick={() => rename(f)}>Rename</button>
              <button type="button" class="link-button link-button--danger" onClick={() => remove(f)}>Remove</button>
            </span>
          )}
        </div>
      ))}
      {item('none', 'Not in a folder')}
      {error && <Notice tone="error">{error}</Notice>}
      {adding ? (
        <form class="side-form" onSubmit={add}>
          <input value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="Folder name" aria-label="Folder name" required />
          <Button type="submit" variant="primary">Add</Button>
        </form>
      ) : (
        <button type="button" class="link-button" onClick={() => setAdding(true)}>+ New folder</button>
      )}
    </div>
  );
}

function ImportChart({ onDone, onCancel }: { onDone: (id: string) => void; onCancel: () => void }) {
  const [chart, setChart] = useState('');
  const { busy, error, onSubmit } = useSubmit(async () => {
    try {
      const added = await api<{ id: string }>('/charts/import', 'POST', { chart });
      onDone(added.id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) throw new ApiError(404, { title: 'No chart with that id' });
      throw e;
    }
  });
  return (
    <form class="card form-card" onSubmit={onSubmit}>
      <h2>Add a shared chart</h2>
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Chart id or link" value={chart} onValue={setChart} placeholder="a3f2c1d4-7e8b-…"
             hint={plainWording() ? 'A chart someone has shared with you, by its id or the link they sent.' : 'Anyone using ephemeralREST (AstrologyStudio, MindForce, cosmobiology.online) can share a chart this way.'} required />
      <div class="actions">
        <Button type="submit" variant="primary" busy={busy}>Add to my charts</Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

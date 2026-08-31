'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

const KEY_STORAGE = 'apple-queue-dashboard-key';
const API_PATH = { notes: '/api/apple-notes', reminders: '/api/reminders', calendar: '/api/calendar' };
const RESPONSE_KEY = { notes: 'notes', reminders: 'reminders', calendar: 'events' };
const LABEL = { notes: '🍎 Notes', reminders: '✅ Reminders', calendar: '📅 Calendar' };

function localDateTime(date, time, dateOnly = false) {
  if (!date) return '';
  if (dateOnly && !time) return date;
  return `${date}T${time || '00:00'}`;
}

function readableDate(value) {
  if (!value) return 'No date';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

async function responseJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

export default function Dashboard() {
  const [keyInput, setKeyInput] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [keyVisible, setKeyVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const [config, setConfig] = useState(null);
  const [activeTab, setActiveTab] = useState('notes');
  const [queues, setQueues] = useState({ notes: [], reminders: [], calendar: [] });
  const [connecting, setConnecting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [downloading, setDownloading] = useState(false);

  const apiFetch = useCallback((path, options = {}, key = apiKey) => {
    const headers = new Headers(options.headers || {});
    headers.set('x-api-key', key);
    return fetch(path, { ...options, headers, cache: 'no-store' });
  }, [apiKey]);

  const enabledTabs = useMemo(
    () => config ? ['notes', 'reminders', 'calendar'].filter((name) => config.modules?.[name]) : [],
    [config]
  );

  const refreshQueues = useCallback(async () => {
    if (!config || !apiKey) return;
    setRefreshing(true);
    try {
      const entries = await Promise.all(enabledTabs.map(async (name) => {
        const data = await responseJson(await apiFetch(API_PATH[name]));
        return [name, data[RESPONSE_KEY[name]] || []];
      }));
      setQueues((current) => ({ ...current, ...Object.fromEntries(entries) }));
      setLastUpdated(new Date());
      setError('');
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : 'Could not refresh queues');
    } finally {
      setRefreshing(false);
    }
  }, [apiFetch, apiKey, config, enabledTabs]);

  const connect = useCallback(async (candidate) => {
    const key = String(candidate || '').trim();
    if (!key) return;
    setConnecting(true);
    setError('');
    try {
      const nextConfig = await responseJson(await apiFetch('/api/config', {}, key));
      const tabs = ['notes', 'reminders', 'calendar'].filter((name) => nextConfig.modules?.[name]);
      setApiKey(key);
      setKeyInput('');
      setConfig(nextConfig);
      setActiveTab(tabs[0] || 'notes');
      localStorage.setItem(KEY_STORAGE, key);
    } catch (connectError) {
      localStorage.removeItem(KEY_STORAGE);
      setError(connectError instanceof Error ? connectError.message : 'Could not connect');
    } finally {
      setConnecting(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const queryKey = url.searchParams.get('key');
    const saved = queryKey || localStorage.getItem(KEY_STORAGE) || '';
    if (queryKey) {
      url.searchParams.delete('key');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
    if (saved) void connect(saved);
  }, [connect]);

  useEffect(() => {
    if (!config || !apiKey) return undefined;
    void refreshQueues();
    const timer = window.setInterval(() => void refreshQueues(), 5000);
    return () => window.clearInterval(timer);
  }, [apiKey, config, refreshQueues]);

  async function copyKey() {
    await navigator.clipboard.writeText(apiKey);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  function disconnect() {
    localStorage.removeItem(KEY_STORAGE);
    setApiKey('');
    setConfig(null);
    setQueues({ notes: [], reminders: [], calendar: [] });
    setError('');
  }

  async function downloadExtension() {
    setDownloading(true);
    setError('');
    try {
      const response = await apiFetch('/api/extension');
      if (!response.ok) await responseJson(response);
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'apple-queue-custom.zip';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'Could not build extension');
    } finally {
      setDownloading(false);
    }
  }

  if (!config) {
    return (
      <main className="aq-login-shell">
        <section className="aq-login-card">
          <div className="aq-logo">Q</div>
          <h1>Apple Queue</h1>
          <p>Enter the API key created by the setup wizard to open your private queue dashboard.</p>
          <form onSubmit={(event) => { event.preventDefault(); void connect(keyInput); }}>
            <label htmlFor="dashboard-key">Apple Queue API key</label>
            <input id="dashboard-key" type="password" value={keyInput} onChange={(event) => setKeyInput(event.target.value)} placeholder="aq_…" autoComplete="current-password" required />
            <button className="aq-primary" type="submit" disabled={connecting}>{connecting ? 'Connecting…' : 'Open dashboard'}</button>
          </form>
          {error && <div className="aq-error">{error}</div>}
          <a href="https://applequeue.erinskidds.com/setup">Return to setup</a>
        </section>
      </main>
    );
  }

  return (
    <div className="aq-page">
      <header className="aq-header">
        <div><h1>🍎 Apple Queue</h1><span>{lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString()}` : 'Connecting…'}</span></div>
        <nav><a href="https://applequeue.erinskidds.com/shortcuts" target="_blank" rel="noreferrer">Shortcut setup ↗</a><a href="https://applequeue.erinskidds.com/docs" target="_blank" rel="noreferrer">Docs ↗</a></nav>
      </header>

      <main className="aq-container">
        <section className="aq-key-card">
          <div><h2>Your Apple Queue API key</h2><p>Shared by this dashboard, your extension, and your Apple Shortcuts.</p></div>
          <div className="aq-key-row">
            <code>{keyVisible ? apiKey : '•'.repeat(Math.max(25, Math.min(apiKey.length, 48)))}</code>
            <div className="aq-actions">
              <button type="button" onClick={() => setKeyVisible((visible) => !visible)}>{keyVisible ? 'Hide' : 'Show'}</button>
              <button type="button" onClick={copyKey}>{copied ? 'Copied!' : 'Copy'}</button>
              <button type="button" onClick={downloadExtension} disabled={downloading}>{downloading ? 'Building…' : 'Re-download extension'}</button>
              <button type="button" onClick={disconnect}>Use another key</button>
            </div>
          </div>
          <p className="aq-private-note">Keep the downloaded ZIP private because it contains this key.</p>
        </section>

        {error && <div className="aq-error">{error}</div>}

        <div className="aq-tabs" role="tablist" aria-label="Queue type">
          {enabledTabs.map((name) => <button key={name} type="button" role="tab" aria-selected={activeTab === name} className={activeTab === name ? 'active' : ''} onClick={() => setActiveTab(name)}>{LABEL[name]} <span>{queues[name].length}</span></button>)}
        </div>

        {activeTab === 'notes' && config.modules.notes && <NotesPanel apiFetch={apiFetch} defaultFolder={config.defaults.notesFolder} queue={queues.notes} refresh={refreshQueues} refreshing={refreshing} />}
        {activeTab === 'reminders' && config.modules.reminders && <RemindersPanel apiFetch={apiFetch} defaultList={config.defaults.reminderList} queue={queues.reminders} refresh={refreshQueues} refreshing={refreshing} />}
        {activeTab === 'calendar' && config.modules.calendar && <CalendarPanel apiFetch={apiFetch} defaultCalendar={config.defaults.calendar} queue={queues.calendar} refresh={refreshQueues} refreshing={refreshing} />}
      </main>
    </div>
  );
}

async function uploadFiles(files, apiFetch) {
  const attachments = [];
  for (const file of files) {
    const form = new FormData();
    form.append('file', file, file.name);
    attachments.push(await responseJson(await apiFetch('/api/apple-notes/upload', { method: 'POST', body: form })));
  }
  return attachments.map(({ name, url, mimeType }) => ({ name, url, mimeType }));
}

function PanelShell({ title, count, refreshing, refresh, form, children }) {
  return <div className="aq-panel" role="tabpanel">{form}<section className="aq-queue-card"><div className="aq-section-heading"><h2>{title} ({count})</h2><button type="button" onClick={() => void refresh()} disabled={refreshing}>{refreshing ? 'Refreshing…' : 'Refresh'}</button></div>{children}</section></div>;
}

function QueueList({ items, empty, apiFetch, endpoint, refresh, render }) {
  const [deleting, setDeleting] = useState('');
  const [deleteError, setDeleteError] = useState('');
  if (!items.length) return <>{deleteError && <div className="aq-error">{deleteError}</div>}<div className="aq-empty">{empty}</div></>;
  return <div className="aq-queue-list">{deleteError && <div className="aq-error">{deleteError}</div>}{items.map((item) => <article className="aq-queue-item" key={item.id}><div>{render(item)}</div><button className="aq-remove" type="button" disabled={deleting === item.id} aria-label={`Remove ${item.title}`} onClick={async () => { setDeleting(item.id); setDeleteError(''); try { await responseJson(await apiFetch(endpoint, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: [item.id] }) })); await refresh(); } catch (error) { setDeleteError(error.message); } finally { setDeleting(''); } }}>{deleting === item.id ? '…' : '✕'}</button></article>)}</div>;
}

function SubmitStatus({ error, success }) {
  return <>{error && <div className="aq-error">{error}</div>}{success && <div className="aq-success">✓ Added to the pending queue.</div>}</>;
}

function NotesPanel({ apiFetch, defaultFolder, queue, refresh, refreshing }) {
  const [title, setTitle] = useState('');
  const [folder, setFolder] = useState(defaultFolder || 'Notes');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const form = <form className="aq-form-card" onSubmit={async (event) => { event.preventDefault(); setBusy(true); setError(''); setSuccess(false); try { const attachments = await uploadFiles(files, apiFetch); await responseJson(await apiFetch('/api/apple-notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, folder, body, attachments }) })); setTitle(''); setBody(''); setFiles([]); setSuccess(true); await refresh(); } catch (submitError) { setError(submitError.message); } finally { setBusy(false); } }}><h2>New Note</h2><div className="aq-grid two"><Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} required /></Field><Field label="Folder"><input value={folder} onChange={(e) => setFolder(e.target.value)} /></Field></div><Field label="Body (Markdown)"><textarea rows="7" value={body} onChange={(e) => setBody(e.target.value)} /></Field><Field label="Attachments"><input type="file" multiple onChange={(e) => setFiles([...e.target.files])} /><small>Notes accept any file type, up to 20 MB each.</small></Field><SubmitStatus error={error} success={success} /><button className="aq-primary" disabled={busy}>{busy ? 'Adding…' : 'Add to Queue'}</button></form>;
  return <PanelShell title="Pending Notes" count={queue.length} refreshing={refreshing} refresh={refresh} form={form}><QueueList items={queue} empty="No notes are waiting." apiFetch={apiFetch} endpoint="/api/apple-notes" refresh={refresh} render={(item) => <><h3>{item.title}</h3><p>Folder: {item.folder} · Queued {readableDate(item.createdAt)}</p>{item.body && <pre>{item.body}</pre>}{item.attachments?.length > 0 && <p>{item.attachments.length} attachment(s)</p>}</>} /></PanelShell>;
}

function RemindersPanel({ apiFetch, defaultList, queue, refresh, refreshing }) {
  const [formState, setFormState] = useState({ title: '', list: defaultList || 'Reminders', notes: '', url: '', date: '', time: '', priority: 'none' });
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const set = (name) => (event) => setFormState((value) => ({ ...value, [name]: event.target.value }));
  const form = <form className="aq-form-card" onSubmit={async (event) => { event.preventDefault(); setBusy(true); setError(''); setSuccess(false); try { const attachments = await uploadFiles(files, apiFetch); await responseJson(await apiFetch('/api/reminders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...formState, dueDate: localDateTime(formState.date, formState.time, true), attachments }) })); setFormState((value) => ({ ...value, title: '', notes: '', url: '', date: '', time: '', priority: 'none' })); setFiles([]); setSuccess(true); await refresh(); } catch (submitError) { setError(submitError.message); } finally { setBusy(false); } }}><h2>New Reminder</h2><div className="aq-grid two"><Field label="Title"><input value={formState.title} onChange={set('title')} required /></Field><Field label="List"><input value={formState.list} onChange={set('list')} /></Field></div><div className="aq-grid three"><Field label="Due date"><input type="date" value={formState.date} onChange={set('date')} /></Field><Field label="Time"><input type="time" value={formState.time} onChange={set('time')} /></Field><Field label="Priority"><select value={formState.priority} onChange={set('priority')}><option value="none">None</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></Field></div><Field label="URL"><input type="url" value={formState.url} onChange={set('url')} placeholder="https://…" /></Field><Field label="Notes (Markdown)"><textarea rows="5" value={formState.notes} onChange={set('notes')} /></Field><Field label="Images"><input type="file" accept="image/*" multiple onChange={(e) => setFiles([...e.target.files])} /></Field><SubmitStatus error={error} success={success} /><button className="aq-primary" disabled={busy}>{busy ? 'Adding…' : 'Add to Queue'}</button></form>;
  return <PanelShell title="Pending Reminders" count={queue.length} refreshing={refreshing} refresh={refresh} form={form}><QueueList items={queue} empty="No reminders are waiting." apiFetch={apiFetch} endpoint="/api/reminders" refresh={refresh} render={(item) => <><h3>{item.title}</h3><p>List: {item.list} · Due {readableDate(item.dueDate)} · Priority: {item.priority}</p>{item.notes && <pre>{item.notes}</pre>}{item.url && <a href={item.url} target="_blank" rel="noreferrer">{item.url}</a>}</>} /></PanelShell>;
}

function CalendarPanel({ apiFetch, defaultCalendar, queue, refresh, refreshing }) {
  const initial = { title: '', calendar: defaultCalendar || 'Calendar', notes: '', location: '', url: '', invitees: '', startDate: '', startTime: '', endDate: '', endTime: '', allDay: false };
  const [formState, setFormState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const set = (name) => (event) => setFormState((value) => ({ ...value, [name]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  const form = <form className="aq-form-card" onSubmit={async (event) => { event.preventDefault(); setBusy(true); setError(''); setSuccess(false); try { await responseJson(await apiFetch('/api/calendar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...formState, startDate: localDateTime(formState.startDate, formState.startTime), endDate: localDateTime(formState.endDate, formState.endTime) }) })); setFormState((value) => ({ ...initial, calendar: value.calendar })); setSuccess(true); await refresh(); } catch (submitError) { setError(submitError.message); } finally { setBusy(false); } }}><h2>New Event</h2><div className="aq-grid two"><Field label="Title"><input value={formState.title} onChange={set('title')} required /></Field><Field label="Calendar"><input value={formState.calendar} onChange={set('calendar')} /></Field></div><label className="aq-check"><input type="checkbox" checked={formState.allDay} onChange={set('allDay')} /> All-day event</label><div className="aq-grid four"><Field label="Start date"><input type="date" value={formState.startDate} onChange={set('startDate')} required /></Field><Field label="Start time"><input type="time" value={formState.startTime} onChange={set('startTime')} /></Field><Field label="End date"><input type="date" value={formState.endDate} onChange={set('endDate')} required /></Field><Field label="End time"><input type="time" value={formState.endTime} onChange={set('endTime')} /></Field></div><div className="aq-grid two"><Field label="Location or video call"><input value={formState.location} onChange={set('location')} /></Field><Field label="URL"><input type="url" value={formState.url} onChange={set('url')} placeholder="https://…" /></Field></div><Field label="Invitees"><input value={formState.invitees} onChange={set('invitees')} placeholder="Joshua, Kevin, Jenny" /><small>Creates an invite reminder 24 hours before the event.</small></Field><Field label="Notes (Markdown)"><textarea rows="5" value={formState.notes} onChange={set('notes')} /></Field><SubmitStatus error={error} success={success} /><button className="aq-primary" disabled={busy}>{busy ? 'Adding…' : 'Add to Queue'}</button></form>;
  return <PanelShell title="Pending Events" count={queue.length} refreshing={refreshing} refresh={refresh} form={form}><QueueList items={queue} empty="No events are waiting." apiFetch={apiFetch} endpoint="/api/calendar" refresh={refresh} render={(item) => <><h3>{item.title}</h3><p>Calendar: {item.calendar} · {readableDate(item.startDate)} → {readableDate(item.endDate)}</p>{item.location && <p>📍 {item.location}</p>}{item.invitees?.length > 0 && <p>Invite reminder: {item.invitees.join(', ')}</p>}{item.notes && <pre>{item.notes}</pre>}</>} /></PanelShell>;
}

function Field({ label, children }) {
  return <label className="aq-field"><span>{label}</span>{children}</label>;
}

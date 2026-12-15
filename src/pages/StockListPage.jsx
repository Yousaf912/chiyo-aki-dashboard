import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, Spinner } from '../components/Ui.jsx';
import { IconPlus, IconTrash } from '../components/Icons.jsx';

const PAGE = 40;
let seq = 0;
const mk = (data, isNew = false) => ({ id: 'r' + (++seq), data, isNew });
const snap = (rows, cols) => JSON.stringify(rows.map((r) => cols.map((c) => String(r.data[c] == null ? '' : r.data[c]))));

// Kept while the dashboard is open, so leaving this tab and coming back does not call n8n again.
// A copy of the sheet data is also kept in sessionStorage (survives a page reload, gone when the tab closes).
let memory = null;
const KEY = 'chiyo-stock-list-v1';
const readSession = () => { try { const v = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return v && Array.isArray(v.columns) && Array.isArray(v.rows) ? v : null; } catch { return null; } };
const writeSession = (v) => { try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage full or blocked: ignore */ } };
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m === 1 ? '1 minute ago' : m < 60 ? m + ' minutes ago' : new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };

function fromServer(d) {
  const rs = (d.rows || []).map((r) => mk(r));
  return { columns: d.columns || [], rows: rs, hasHeader: d.hasHeader !== false, orig: { rows: Object.fromEntries(rs.map((r) => [r.id, { ...r.data }])), snap: snap(rs, d.columns || []) }, at: Date.now() };
}

export default function StockListPage() {
  const [start] = useState(() => memory || (() => { const c = readSession(); return c ? fromServer(c) : null; })());
  const [state, setState] = useState({ loading: !start, error: '' });
  const [columns, setColumns] = useState(start ? start.columns : []);
  const [rows, setRows] = useState(start ? start.rows : []);
  const [orig, setOrig] = useState(start ? start.orig : { rows: {}, snap: '' });
  const [hasHeader, setHasHeader] = useState(start ? start.hasHeader : true);
  const [at, setAt] = useState(start ? (start.at || Date.now()) : 0);
  const [editing, setEditing] = useState(() => new Set());
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const bottom = useRef(null);

  function load() {
    setState({ loading: true, error: '' });
    api.stockList().then((d) => {
      const f = fromServer(d);
      memory = f; writeSession({ columns: d.columns || [], rows: d.rows || [], hasHeader: f.hasHeader });
      setColumns(f.columns); setRows(f.rows); setHasHeader(f.hasHeader); setOrig(f.orig); setAt(f.at); setEditing(new Set());
      setPage(0); setState({ loading: false, error: '' });
    }).catch((e) => setState({ loading: false, error: e.message }));
  }
  // first visit (nothing stored yet): load once. Later visits use the stored list; Refresh loads again.
  useEffect(() => { if (!memory && !readSession()) load(); else if (!memory) memory = { columns, rows, hasHeader, orig, at }; }, []);
  // keep unsaved edits when the user switches tab and comes back
  useEffect(() => { if (!state.loading && !state.error) memory = { columns, rows, hasHeader, orig, at }; }, [columns, rows, hasHeader, orig, at, state]);

  const dirty = !state.loading && !state.error && snap(rows, columns) !== orig.snap;
  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter((r) => columns.some((c) => String(r.data[c] || '').toLowerCase().includes(t)));
  }, [rows, columns, q]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const shown = filtered.slice(cur * PAGE, cur * PAGE + PAGE);

  const edit = (id, col, v) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, data: { ...r.data, [col]: v } } : r)));
  const del = (id) => { setRows((rs) => rs.filter((r) => r.id !== id)); setEditing((e) => { const n = new Set(e); n.delete(id); return n; }); };
  const toggle = (id) => setEditing((e) => { const n = new Set(e); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const add = () => {
    const row = mk(Object.fromEntries(columns.map((c) => [c, ''])), true);
    setEditing((e) => new Set(e).add(row.id)); setQ(''); setRows((rs) => [...rs, row]); setPage(Math.floor(rows.length / PAGE));
    setTimeout(() => bottom.current && bottom.current.scrollIntoView({ block: 'center', inline: 'start' }), 50);
  };
  const changedCell = (r, c) => !r.isNew && orig.rows[r.id] && String(orig.rows[r.id][c] == null ? '' : orig.rows[r.id][c]) !== String(r.data[c] == null ? '' : r.data[c]);

  async function save() {
    if (!dirty || saving) return;
    setSaving(true); setMsg(null);
    try {
      const r = await api.stockSave({ columns, rows: rows.map((x) => x.data) });
      setMsg({ tone: 'ok', text: `Saved. ${r.saved} vehicles are now in the stock sheet. A backup of the previous list was kept on this computer in the data folder.` });
      load();
    } catch (e) { setMsg({ tone: 'bad', text: e.message }); }
    setSaving(false);
  }
  function discard() { if (window.confirm('Discard all unsaved changes?')) { setMsg(null); const m = memory; if (m) { const f = fromServer({ columns: m.columns, hasHeader: m.hasHeader, rows: Object.values(m.orig.rows) }); setRows(f.rows); setOrig(f.orig); setEditing(new Set()); } else load(); } }
  function refresh() { if (dirty && !window.confirm('You have unsaved changes. Refreshing will discard them. Continue?')) return; setMsg(null); load(); }

  const removedCount = Object.keys(orig.rows).filter((id) => !rows.some((r) => r.id === id)).length;
  const addedCount = rows.filter((r) => r.isNew).length;
  const editedCount = rows.filter((r) => !r.isNew && columns.some((c) => changedCell(r, c))).length;

  return (
    <>
      <div className="page-head-text">
        <span className="page-eyebrow">STOCK</span>
        <h1 className="page-title">Stock list</h1>
        <p className="page-sub">This is the stock the WhatsApp sales AI reads. Change a price or any detail, add or remove a vehicle, then press Save. The Google Sheet is updated when you save.</p>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {state.error && <Alert tone="bad">{state.error} <button type="button" className="btn btn-sm" onClick={load}>Try again</button></Alert>}
      {state.loading && <div className="card card-lg"><Spinner /> Loading the stock sheet...</div>}
      {!state.loading && !state.error && !hasHeader && (
        <Alert tone="warn">The stock sheet has no vehicles or column names yet, so it cannot be edited here. Open Upload stock and add your first stock file, or type the column names in row 1 of the Google Sheet.</Alert>
      )}
      {!state.loading && !state.error && hasHeader && (
        <section className="card card-lg stock-list">
          <div className="stock-bar">
            <input className="stock-search" type="search" placeholder="Search model, make, year..." value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} aria-label="Search the stock list" />
            <span className="muted">{filtered.length === rows.length ? `${rows.length} vehicles` : `${filtered.length} of ${rows.length} vehicles`}</span>
            <span className="stock-bar-gap" />
            <span className="muted" title="The list is kept for this session. Press Refresh to read the Google Sheet again.">Loaded {ago(at)}</span>
            <button type="button" className="btn" onClick={refresh} disabled={saving || state.loading}>Refresh</button>
            {dirty && <Chip tone="warn">{[editedCount && `${editedCount} edited`, addedCount && `${addedCount} new`, removedCount && `${removedCount} removed`].filter(Boolean).join(', ') || 'Unsaved changes'}</Chip>}
            <button type="button" className="btn" onClick={add}><IconPlus size={16} /> Add vehicle</button>
            <button type="button" className="btn" onClick={discard} disabled={!dirty || saving}>Discard</button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={!dirty || saving}>{saving ? <><Spinner /> Saving...</> : 'Save changes'}</button>
          </div>
          <div className="table-scroll">
            <table className="t stock-grid" style={{ minWidth: Math.max(720, columns.length * 100) }}>
              <thead><tr><th className="num">#</th>{columns.map((c) => <th key={c}>{c}</th>)}<th aria-label="Actions" /></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className={(r.isNew ? 'row-new' : '') + (editing.has(r.id) ? ' row-editing' : '')}>
                    <td className="num muted">{rows.indexOf(r) + 1}</td>
                    {columns.map((c) => (
                      <td key={c}>{editing.has(r.id)
                        ? <input className={'cell' + (changedCell(r, c) ? ' changed' : '')} value={r.data[c] == null ? '' : r.data[c]} onChange={(e) => edit(r.id, c, e.target.value)} aria-label={c + ' row ' + (rows.indexOf(r) + 1)} />
                        : <span className={'cell-text' + (changedCell(r, c) ? ' changed' : '')}>{r.data[c] == null ? '' : r.data[c]}</span>}</td>
                    ))}
                    <td className="row-actions"><button type="button" className={'btn btn-sm' + (editing.has(r.id) ? ' btn-primary' : '')} onClick={() => toggle(r.id)} aria-label={(editing.has(r.id) ? 'Done editing row ' : 'Edit row ') + (rows.indexOf(r) + 1)}>{editing.has(r.id) ? 'Done' : 'Edit'}</button> <button type="button" className="icon-btn danger" title="Remove this vehicle" aria-label={'Remove row ' + (rows.indexOf(r) + 1)} onClick={() => del(r.id)}><IconTrash size={16} /></button></td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={columns.length + 2} className="muted" style={{ padding: 24, textAlign: 'center' }}>{q ? 'No vehicle matches your search.' : 'No vehicles. Press Add vehicle.'}</td></tr>}
              </tbody>
            </table>
            <div ref={bottom} />
          </div>
          {pages > 1 && (
            <div className="stock-pager">
              <button type="button" className="btn btn-sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</button>
              <span className="muted">Page {cur + 1} of {pages}</span>
              <button type="button" className="btn btn-sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</button>
            </div>
          )}
          <p className="hint" style={{ marginTop: 10 }}>Removed vehicles disappear from the sheet only after you press Save. If someone also edits the Google Sheet by hand while this page is open, reload before saving.</p>
        </section>
      )}
    </>
  );
}

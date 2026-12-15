import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, Spinner } from '../components/Ui.jsx';
import { IconUpload } from '../components/Icons.jsx';

const MAX = 12 * 1024 * 1024;
const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
const toBase64 = (file) => new Promise((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] || '');
  r.onerror = () => bad(new Error('The file could not be read.'));
  r.readAsDataURL(file);
});

export default function StockPage() {
  const [file, setFile] = useState(null);
  const [mode, setMode] = useState('append');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [history, setHistory] = useState([]);
  const input = useRef(null);

  const loadHistory = () => api.stockHistory().then((d) => setHistory(d.history || [])).catch(() => {});
  useEffect(() => { loadHistory(); }, []);

  const pick = (f) => {
    setMsg(null);
    if (!f) return;
    const ext = f.name.split('.').pop().toLowerCase();
    if (!['pdf', 'xlsx', 'csv'].includes(ext)) { setFile(null); setMsg({ tone: 'bad', text: 'Only PDF, Excel (.xlsx) and CSV files are supported.' }); return; }
    if (f.size > MAX) { setFile(null); setMsg({ tone: 'bad', text: 'The file is larger than 12 MB. Split it into smaller files.' }); return; }
    setFile(f);
  };

  async function upload(e) {
    e.preventDefault();
    if (!file || busy || (mode === 'replace' && !sure)) return;
    setBusy(true); setMsg(null);
    try {
      const dataBase64 = await toBase64(file);
      const r = await api.stockUpload({ filename: file.name, mode, dataBase64 });
      setMsg({ tone: 'ok', text: mode === 'replace'
        ? `Done. The old stock (${r.previousCount} rows) was cleared and ${r.added} vehicles were added from ${r.filename}.${r.backupFile ? ' A backup of the old rows was saved on this computer in the data folder.' : ''}`
        : `Done. ${r.added} new vehicles were added from ${r.filename}${r.skipped ? ` and ${r.skipped} that were already in the sheet were skipped` : ''}.` });
      setFile(null); setSure(false); if (input.current) input.current.value = '';
      loadHistory();
    } catch (err) { setMsg({ tone: 'bad', text: err.message }); }
    setBusy(false);
  }

  return (
    <>
      <div className="page-head-text">
        <span className="page-eyebrow">STOCK</span>
        <h1 className="page-title">Update our stock</h1>
        <p className="page-sub">Upload your latest stock list. The WhatsApp sales AI and the offers read this stock from the Google Sheet.</p>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <form className="card card-lg" onSubmit={upload}>
        <div className="field">
          <label htmlFor="stock-file">Stock file (PDF, Excel or CSV)</label>
          <div className="stock-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files && e.dataTransfer.files[0]); }}>
            <IconUpload size={22} />
            <span>{file ? <strong>{file.name}</strong> : 'Drop the file here or choose it'}{file ? ` (${(file.size / 1024).toFixed(0)} KB)` : ''}</span>
            <input id="stock-file" ref={input} type="file" accept=".pdf,.xlsx,.csv" onChange={(e) => pick(e.target.files && e.target.files[0])} />
          </div>
          <span className="hint">Scanned PDFs or photos cannot be read. For those, export the stock as Excel or CSV.</span>
        </div>

        <fieldset className="stock-modes">
          <legend>What should happen to the current stock sheet?</legend>
          <label className={'stock-mode' + (mode === 'append' ? ' on' : '')}>
            <input type="radio" name="mode" checked={mode === 'append'} onChange={() => { setMode('append'); setSure(false); }} />
            <span><strong>Add to current stock</strong><small>New vehicles are added below the existing rows. Vehicles that are already in the sheet are skipped.</small></span>
          </label>
          <label className={'stock-mode' + (mode === 'replace' ? ' on' : '')}>
            <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
            <span><strong>Replace all stock</strong><small>The Google Sheet is cleared first (the header row stays) and only this file's vehicles remain. Use this for a new weekly stock list.</small></span>
          </label>
        </fieldset>

        {mode === 'replace' && (
          <label className="stock-sure"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> I understand this deletes all current rows in the stock sheet. A backup of the old rows is saved on this computer.</label>
        )}

        <div className="form-actions">
          <button type="submit" className="btn btn-primary btn-lg" disabled={!file || busy || (mode === 'replace' && !sure)}>{busy ? <><Spinner /> Reading the file...</> : mode === 'replace' ? 'Replace stock' : 'Add to stock'}</button>
          <span className="hint">{busy ? 'This can take up to a minute for long lists. Please keep this page open.' : 'The sheet is only changed if vehicles are found in the file.'}</span>
        </div>
      </form>

      {history.length > 0 && (
        <section className="card card-lg">
          <div className="card-head"><h2>Recent uploads</h2></div>
          <ul className="list">
            {history.slice(0, 10).map((h, i) => (
              <li key={i}><Chip tone={h.mode === 'replace' ? 'warn' : 'ok'}>{h.mode === 'replace' ? 'Replaced' : h.mode === 'edit' ? 'Edited' : 'Added'}</Chip> <strong>{h.filename}</strong> · {h.mode === 'edit' ? `${h.added} vehicles saved` : `${h.added} vehicles`}{h.skipped ? `, ${h.skipped} skipped` : ''} · <span className="muted">{when(h.at)}</span></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

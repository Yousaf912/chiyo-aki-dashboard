import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, Loading, Spinner } from '../components/Ui.jsx';

export default function SettingsPage() {
  const [view, setView] = useState(null);
  const [serper, setSerper] = useState('');
  const [keys, setKeys] = useState([]);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);

  const apply = (v) => { setView(v); setKeys(v.keys.map((k) => ({ name: k.name, value: '', set: k.set, last4: k.last4 }))); setSerper(''); };
  useEffect(() => { api.settings().then(apply).catch((e) => setMsg({ tone: 'bad', text: e.message })); }, []);

  const setKey = (i, patch) => setKeys((ks) => ks.map((k, j) => (j === i ? { ...k, ...patch } : k)));

  async function save(extra = {}) {
    setSaving(true); setMsg(null);
    try {
      apply(await api.saveSettings({ serperKey: serper, keys: keys.map((k) => ({ name: k.name, value: k.value })), ...extra }));
      setMsg({ tone: 'ok', text: 'Saved.' });
    } catch (e) { setMsg({ tone: 'bad', text: e.message }); }
    setSaving(false);
  }

  if (!view && !msg) return <Loading>Loading settings...</Loading>;

  return (
    <>
      <div className="page-head-text">
        <span className="page-eyebrow">SETTINGS</span>
        <h1 className="page-title">Keys and settings</h1>
        <p className="page-sub">Keys you add here are saved only on this computer (in the data folder) and are sent to n8n only when a workflow needs them.</p>
      </div>

      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      {view && (
        <form className="card card-lg" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="card-head"><h2>Search key (Serper)</h2>{view.serper.set ? <Chip tone="ok">Saved ...{view.serper.last4}</Chip> : <Chip tone="warn">Not set</Chip>}</div>
          <div className="field">
            <label htmlFor="serper">Serper API key</label>
            <input id="serper" className="input" type="password" autoComplete="off" placeholder={view.serper.set ? 'Saved. Paste a new key to replace it.' : 'Paste your key from serper.dev'} value={serper} onChange={(e) => setSerper(e.target.value)} />
            <span className="hint">Used by "Find customers" to search Google Maps.</span>
          </div>
          {view.serper.set && <div><button type="button" className="btn-link" onClick={() => save({ clearSerper: true })}>Remove saved key</button></div>}

          <div className="card-head" style={{ marginTop: 24 }}><h2>Other keys</h2></div>
          <span className="hint">Add keys for future workflows (for example WhatsApp or Facebook). Give each one a clear name.</span>
          <div className="key-rows">
            {keys.map((k, i) => (
              <div className="key-row" key={i}>
                <input className="input" type="text" placeholder="Name, e.g. WHATSAPP_TOKEN" value={k.name} onChange={(e) => setKey(i, { name: e.target.value })} aria-label="Key name" />
                <input className="input" type="password" autoComplete="off" placeholder={k.set ? `Saved ...${k.last4}. Paste to replace.` : 'Value'} value={k.value} onChange={(e) => setKey(i, { value: e.target.value })} aria-label="Key value" />
                <button type="button" className="btn btn-secondary" onClick={() => setKeys((ks) => ks.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
          </div>
          <div><button type="button" className="btn btn-secondary" onClick={() => setKeys((ks) => [...ks, { name: '', value: '', set: false, last4: '' }])}>Add key</button></div>

          <div className="form-actions">
            <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>{saving ? <><Spinner /> Saving...</> : 'Save settings'}</button>
            <span className="hint">Your Gemini key stays in n8n (credentials).</span>
          </div>
        </form>
      )}
    </>
  );
}

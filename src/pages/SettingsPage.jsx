import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, CopyButton, Loading, Spinner } from '../components/Ui.jsx';

export default function SettingsPage() {
  const [view, setView] = useState(null);
  const [serper, setSerper] = useState('');
  const [waha, setWaha] = useState('');
  const [keys, setKeys] = useState([]);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [health, setHealth] = useState(null);
  const [checking, setChecking] = useState(false);
  const check = async () => { setChecking(true); try { setHealth((await api.waHealth()).items); } catch (e) { setHealth([{ label: 'Check', ok: false, detail: e.message }]); } setChecking(false); };

  const apply = (v) => { setView(v); setKeys(v.keys.map((k) => ({ name: k.name, value: '', set: k.set, last4: k.last4 }))); setSerper(''); setWaha(''); };
  useEffect(() => { api.settings().then(apply).catch((e) => setMsg({ tone: 'bad', text: e.message })); }, []);

  const setKey = (i, patch) => setKeys((ks) => ks.map((k, j) => (j === i ? { ...k, ...patch } : k)));

  async function save(extra = {}) {
    setSaving(true); setMsg(null);
    try {
      const v = await api.saveSettings({ serperKey: serper, wahaKey: waha, keys: keys.map((k) => ({ name: k.name, value: k.value })), ...extra });
      apply(v);
      if (v.wahaSync && !v.wahaSync.ok) setMsg({ tone: 'warn', text: 'Saved here, but n8n did not get the WAHA key: ' + v.wahaSync.error });
      else if (v.wahaSync) setMsg({ tone: 'ok', text: 'Saved. The WAHA key was sent to n8n.' });
      else setMsg({ tone: 'ok', text: 'Saved.' });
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

          <div className="card-head" style={{ marginTop: 24 }}><h2>WhatsApp (WAHA) key</h2>{view.waha.set ? <Chip tone="ok">Saved ...{view.waha.last4}</Chip> : <Chip tone="warn">Not set</Chip>}</div>
          <div className="field">
            <label htmlFor="waha">WAHA API key</label>
            <input id="waha" className="input" type="password" autoComplete="off" placeholder={view.waha.set ? 'Saved. Paste a new key to replace it.' : 'The X-Api-Key of your WAHA'} value={waha} onChange={(e) => setWaha(e.target.value)} />
            <span className="hint">When you save, the dashboard sends this key to n8n. The WhatsApp sales AI workflows use it to send messages. Nothing to paste inside n8n.</span>
          </div>
          {view.waha.set && <div className="row-wrap"><button type="button" className="btn btn-secondary" onClick={() => save({ syncWaha: true })}>Send key to n8n again</button><button type="button" className="btn-link" onClick={() => save({ clearWaha: true })}>Remove saved key</button></div>}

          <div className="card-head" style={{ marginTop: 24 }}><h2>WhatsApp links and check</h2></div>
          <span className="hint">Set this link in WAHA (session webhooks, event <strong>message</strong>) so customer messages reach the Sales AI workflow:</span>
          <div className="link-stack">
            <div><span className="hint">WAHA runs in Docker:</span> <code>http://host.docker.internal:5678/webhook/waha-incoming</code> <CopyButton text="http://host.docker.internal:5678/webhook/waha-incoming" label="Copy" className="btn btn-secondary" /></div>
            <div><span className="hint">WAHA runs directly on this PC:</span> <code>http://localhost:5678/webhook/waha-incoming</code> <CopyButton text="http://localhost:5678/webhook/waha-incoming" label="Copy" className="btn btn-secondary" /></div>
          </div>
          <div><button type="button" className="btn btn-secondary" onClick={check} disabled={checking}>{checking ? <><Spinner /> Checking...</> : 'Check WhatsApp connection'}</button></div>
          {health && <ul className="list">{health.map((h, i) => <li key={i}><Chip tone={h.ok ? 'ok' : 'bad'}>{h.ok ? 'OK' : 'Problem'}</Chip> <strong>{h.label}</strong>: {h.detail}</li>)}</ul>}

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

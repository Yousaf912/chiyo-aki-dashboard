import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { resultPath } from '../lib/router.js';
import { IconPlay } from '../components/Icons.jsx';
import { Alert, RunStatusChip, Spinner } from '../components/Ui.jsx';

function StepList({ steps }) {
  return (
    <div className="steps">
      {steps.map((s, i) => (
        <div key={s.key} className={'step ' + s.state}>
          <span className={'step-num ' + s.state}>{s.state === 'running' ? <Spinner /> : i + 1}</span>
          <div className="step-text">
            <span className="step-title">{s.title}</span>
            <span className="step-detail">{s.detail || (s.state === 'running' ? 'Working...' : s.state === 'pending' ? 'Waiting' : s.state === 'failed' ? 'Stopped here' : '')}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function RunPage({ route }) {
  const q = route.query || {};
  const [form, setForm] = useState({ clientName: q.client || '', websiteUrl: q.site || '', country: q.country || 'Jamaica', saveToSheet: true });
  const [runs, setRuns] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  const loadRuns = () => api.runs().then((d) => alive.current && setRuns(d.runs)).catch(() => {});
  useEffect(() => {
    alive.current = true;
    loadRuns();
    const t = setInterval(loadRuns, 2000);
    return () => { alive.current = false; clearInterval(t); };
  }, []);

  const last = runs[0];
  const active = runs.some((r) => r.status === 'running');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!form.websiteUrl.trim()) { setError('Enter the dealer website first.'); return; }
    setBusy(true);
    try {
      await api.startRun(form);
      await loadRuns();
    } catch (err) { setError(err.message); }
    setBusy(false);
  }
  const clear = () => { setForm({ clientName: '', websiteUrl: '', country: 'Jamaica', saveToSheet: true }); setError(''); };

  return (
    <>
      <div className="page-head-text">
        <span className="page-eyebrow">WORKFLOW</span>
        <h1 className="page-title">Website data</h1>
        <p className="page-sub">Find and organize dealer information from across the web.</p>
      </div>

      <div className="cols">
        <form className="card card-lg" style={{ flex: '1 1 520px' }} onSubmit={submit} noValidate>
          <div className="run-card-heading">
            <span className="run-card-number">01</span>
            <div className="run-card-title">
              <h2>Run workflow</h2>
              <span className="hint">Choose a client and a dealer website to get started.</span>
            </div>
            <span className="workflow-badge"><span className="dot" />Website data</span>
          </div>
          <div className="field">
            <label htmlFor="client">Client name</label>
            <input id="client" className="input" type="text" placeholder="e.g. Stewart's Automotive Group" value={form.clientName} onChange={set('clientName')} />
          </div>
          <div className="field">
            <label htmlFor="site">Dealer website</label>
            <input id="site" className={'input' + (error && !form.websiteUrl.trim() ? ' invalid' : '')} type="text" inputMode="url" placeholder="https://dealer-website.com" value={form.websiteUrl} onChange={set('websiteUrl')} />
          </div>
          <div className="field">
            <label htmlFor="country">Country</label>
            <input id="country" className="input" type="text" value={form.country} onChange={set('country')} />
          </div>
          <label className="check"><input type="checkbox" checked={form.saveToSheet} onChange={set('saveToSheet')} />Save the result to Google Sheet "Website data"</label>
          {error && <Alert tone="bad">{error}</Alert>}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy || active}>
              {active ? <><Spinner /> Running...</> : <><IconPlay /> Run workflow</>}
            </button>
            <button type="button" className="btn btn-secondary btn-lg" style={{ fontSize: 14 }} onClick={clear} disabled={busy}>Clear</button>
            <span className="hint">{active ? 'A run is in progress. This takes a few minutes.' : 'Starts your n8n workflow and shows progress here.'}</span>
          </div>
        </form>

        <section className="card card-lg" style={{ flex: '0 1 260px' }} aria-live="polite">
          <div className="card-head">
            <h2>{last && last.status === 'running' ? 'Current run' : 'Last run'}</h2>
            {last && <RunStatusChip status={last.status} />}
          </div>
          {!last && <div className="hint">No runs yet. Fill in the form and press Run workflow.</div>}
          {last && (
            <>
              <div className="cell-stack"><span className="cell-title" style={{ fontSize: 14 }}>{last.clientName}</span><span className="cell-sub">{last.websiteUrl}</span></div>
              <StepList steps={last.steps} />
              {last.status === 'failed' && <Alert tone="bad">{last.error || 'The run failed.'}</Alert>}
              {last.status === 'completed' && last.resultId && <a href={'#' + resultPath(last.resultId)} style={{ fontSize: 14, fontWeight: 600 }}>Open results &rarr;</a>}
            </>
          )}
        </section>
      </div>

      <section className="card card-flush">
        <div className="card-head-pad"><h2>Recent runs</h2></div>
        {runs.length === 0 ? (
          <div className="empty-box"><strong>Nothing here yet</strong><span>Runs you start from this page are listed here.</span></div>
        ) : (
          <div className="table-scroll">
            <table className="t" style={{ minWidth: 760 }}>
              <thead><tr><th scope="col" style={{ width: '20%' }}>Client</th><th scope="col" style={{ width: '28%' }}>Website</th><th scope="col" style={{ width: '12%' }}>Country</th><th scope="col" style={{ width: '12%' }}>Vehicles</th><th scope="col" style={{ width: '12%' }}>Status</th><th scope="col" style={{ width: '16%' }}><br /></th></tr></thead>
              <tbody>
                {runs.slice(0, 10).map((r) => (
                  <tr key={r.id}>
                    <td>{r.clientName}</td>
                    <td>{r.websiteUrl.replace(/^https?:\/\/(www\.)?/, '')}</td>
                    <td>{r.country}</td>
                    <td>{r.summary ? r.summary.vehicles : '-'}</td>
                    <td><RunStatusChip status={r.status} /></td>
                    <td className="r">{r.status === 'completed' && r.resultId ? <a href={'#' + resultPath(r.resultId)} style={{ fontWeight: 600 }}>View details</a> : r.status === 'failed' ? <span className="muted small" title={r.error}>See "Last run"</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

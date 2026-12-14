import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { IconPlay, IconSearch } from '../components/Icons.jsx';
import { Alert, RunStatusChip, Spinner, StepList } from '../components/Ui.jsx';
import { formatWhen, plural } from '../lib/format.js';

const read = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

export default function FindPage({ serperKeySet }) {
  const [country, setCountry] = useState(() => read('ca-find-country', 'Jamaica'));
  const [regions, setRegions] = useState([]);
  const [picked, setPicked] = useState([]);
  const [extra, setExtra] = useState('');
  const [loadingRegions, setLoadingRegions] = useState(false);
  const [regionsFor, setRegionsFor] = useState('');
  const [queries, setQueries] = useState('');
  const [max, setMax] = useState(() => read('ca-find-max', '60'));
  const [mode, setMode] = useState('find_new');
  const [myDealers, setMyDealers] = useState(() => read('ca-find-mydealers', ''));
  const [runs, setRuns] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  const loadRuns = () => api.findRuns().then((d) => alive.current && setRuns(d.runs)).catch(() => {});
  useEffect(() => {
    alive.current = true; loadRuns();
    const t = setInterval(loadRuns, 2000);
    return () => { alive.current = false; clearInterval(t); };
  }, []);

  const last = runs[0];
  const active = runs.some((r) => r.status === 'running');

  async function findRegions() {
    setError('');
    if (!country.trim()) { setError('Enter a country first.'); return; }
    setLoadingRegions(true);
    try {
      const d = await api.regions(country.trim());
      setRegions(d.regions); setPicked(d.regions); setRegionsFor(d.country);
      write('ca-find-country', country.trim());
    } catch (e) { setError(e.message); }
    setLoadingRegions(false);
  }
  const toggle = (r) => setPicked((p) => (p.includes(r) ? p.filter((x) => x !== r) : [...p, r]));
  function addExtra(e) {
    e.preventDefault();
    const names = extra.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
    if (!names.length) return;
    setRegions((r) => [...r, ...names.filter((n) => !r.includes(n))]);
    setPicked((p) => [...p, ...names.filter((n) => !p.includes(n))]);
    setExtra('');
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!picked.length) { setError('Find the regions first, then select at least one.'); return; }
    setBusy(true);
    write('ca-find-max', String(max)); write('ca-find-mydealers', myDealers);
    try {
      await api.startFind({ country: regionsFor || country.trim(), regions: picked, queries, max: Number(max) || 60, mode, myDealers });
      await loadRuns();
    } catch (err) { setError(err.message); }
    setBusy(false);
  }

  return (
    <>
      <div className="page-head-text">
        <span className="page-eyebrow">WORKFLOW</span>
        <h1 className="page-title">Find customers</h1>
        <p className="page-sub">Search a country for car dealers and importers, then save them to your Google Sheet.</p>
      </div>

      {!serperKeySet && <Alert tone="warn"><strong>Serper key missing.</strong> The search needs it. <a href="#/settings" style={{ fontWeight: 600 }}>Add it in Settings</a>.</Alert>}

      <div className="cols">
        <form className="card card-lg" style={{ flex: '1 1 560px' }} onSubmit={submit} noValidate>
          <div className="run-card-heading">
            <span className="run-card-number">01</span>
            <div className="run-card-title"><h2>Search settings</h2><span className="hint">Choose a country and where to look.</span></div>
            <span className="workflow-badge"><span className="dot" />Find customers</span>
          </div>

          <div className="field">
            <label htmlFor="fc-country">Country</label>
            <div className="inline-field">
              <input id="fc-country" className="input" type="text" placeholder="e.g. Jamaica" value={country} onChange={(e) => setCountry(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); findRegions(); } }} />
              <button type="button" className="btn btn-secondary" onClick={findRegions} disabled={loadingRegions}>
                {loadingRegions ? <><Spinner /> Finding...</> : <><IconSearch size={16} /> Find regions</>}
              </button>
            </div>
            <span className="hint">The AI lists the cities and regions of this country.</span>
          </div>

          {regions.length > 0 && (
            <div className="field">
              <div className="label-row">
                <label>Regions in {regionsFor} <span className="muted">({picked.length} of {regions.length} selected)</span></label>
                <span className="link-row">
                  <button type="button" className="btn-link" onClick={() => setPicked(regions)}>Select all</button>
                  <button type="button" className="btn-link" onClick={() => setPicked([])}>Clear</button>
                </span>
              </div>
              <div className="region-grid" role="group" aria-label="Regions">
                {regions.map((r) => (
                  <label key={r} className={'region' + (picked.includes(r) ? ' on' : '')}>
                    <input type="checkbox" checked={picked.includes(r)} onChange={() => toggle(r)} />{r}
                  </label>
                ))}
              </div>
              <div className="inline-field" style={{ marginTop: 8 }}>
                <input className="input" type="text" placeholder="Add another place" value={extra} onChange={(e) => setExtra(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addExtra(e); }} aria-label="Add another place" />
                <button type="button" className="btn btn-secondary" onClick={addExtra}>Add</button>
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="fc-queries">Search queries <span className="muted">(optional)</span></label>
            <textarea id="fc-queries" className="input" rows={3} placeholder={'used car dealers\ncar importers\ntruck dealers'} value={queries} onChange={(e) => setQueries(e.target.value)} />
            <span className="hint">One per line. Do not add the town or country. Leave empty and the AI writes the best searches for your business.</span>
          </div>

          <div className="two-col">
            <div className="field">
              <label htmlFor="fc-max">Maximum customers</label>
              <input id="fc-max" className="input" type="number" min="1" max="500" value={max} onChange={(e) => setMax(e.target.value)} />
              <span className="hint">Finding contacts takes about 10 to 20 seconds per customer.</span>
            </div>
            <div className="field">
              <label htmlFor="fc-mode">Mode</label>
              <select id="fc-mode" className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="find_new">Find new customers</option>
                <option value="my_list">Only my dealers (get their contacts)</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="fc-mine">{mode === 'my_list' ? 'My dealers' : 'My current dealers'} <span className="muted">{mode === 'my_list' ? '(required)' : '(optional)'}</span></label>
            <textarea id="fc-mine" className="input" rows={3} placeholder="Paste names, one per line or separated by commas" value={myDealers} onChange={(e) => setMyDealers(e.target.value)} />
            <span className="hint">{mode === 'my_list' ? 'Only these dealers are kept, so you get their phone and website.' : 'These are skipped, so you only get new customers. Customers already in the sheet are skipped automatically.'}</span>
          </div>

          {error && <Alert tone="bad">{error}</Alert>}
          <div className="form-actions">
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy || active}>
              {active ? <><Spinner /> Searching...</> : <><IconPlay /> Find customers</>}
            </button>
            <span className="hint">{active ? 'A search is running. This takes a few minutes.' : 'Starts your n8n workflow and shows progress here.'}</span>
          </div>
        </form>

        <section className="card card-lg" style={{ flex: '0 1 280px' }} aria-live="polite">
          <div className="card-head">
            <h2>{last && last.status === 'running' ? 'Current search' : 'Last search'}</h2>
            {last && <RunStatusChip status={last.status} />}
          </div>
          {!last && <div className="hint">No searches yet. Pick a country, find its regions and press Find customers.</div>}
          {last && (
            <>
              <div className="cell-stack"><span className="cell-title" style={{ fontSize: 14 }}>{last.country}</span><span className="cell-sub">{plural(last.regions.length, 'place')}, up to {last.max} customers</span></div>
              <StepList steps={last.steps} />
              {last.status === 'failed' && <Alert tone="bad">{last.error || 'The search failed.'}</Alert>}
              {last.status === 'completed' && last.summary && (
                <>
                  <Alert tone="ok"><strong>{plural(last.summary.added, 'new customer')} saved.</strong> {last.summary.skippedExisting + last.summary.skippedMine > 0 ? `${last.summary.skippedExisting + last.summary.skippedMine} skipped (already known).` : ''}</Alert>
                  <a href="#/find-customers/all" style={{ fontSize: 14, fontWeight: 600 }}>Open all customers &rarr;</a>
                </>
              )}
            </>
          )}
        </section>
      </div>

      <section className="card card-flush">
        <div className="card-head-pad"><h2>Recent searches</h2></div>
        {runs.length === 0 ? (
          <div className="empty-box"><strong>Nothing here yet</strong><span>Searches you start are listed here.</span></div>
        ) : (
          <div className="table-scroll">
            <table className="t" style={{ minWidth: 720 }}>
              <thead><tr><th scope="col">Country</th><th scope="col">Places</th><th scope="col">Mode</th><th scope="col">New customers</th><th scope="col">Started</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {runs.slice(0, 10).map((r) => (
                  <tr key={r.id}>
                    <td>{r.country}</td>
                    <td>{r.regions.length}</td>
                    <td>{r.mode === 'my_list' ? 'My dealers' : 'Find new'}</td>
                    <td>{r.summary ? r.summary.added : '-'}</td>
                    <td>{formatWhen(r.startedAt)}</td>
                    <td><RunStatusChip status={r.status} /></td>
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

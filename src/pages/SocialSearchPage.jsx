import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, Spinner } from '../components/Ui.jsx';
import { IconPlay, IconSearch } from '../components/Icons.jsx';
import { formatWhen } from '../lib/format.js';

const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };
const PLATFORMS = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok']];
const AGES = [[7, 'last 7 days'], [14, 'last 14 days'], [30, 'last 30 days'], [60, 'last 2 months'], [90, 'last 3 months'], [180, 'last 6 months']];
const KEY = 'ca-social-form-v1';

// Reads the vehicles from the stock list (columns make/brand and model/name) so the search follows what you ship.
function modelsFromStock(d) {
  const cols = d.columns || [];
  const find = (re) => cols.find((c) => re.test(c));
  const make = find(/^(make|maker|brand|manufacturer)/i);
  const model = find(/^(model|vehicle|name|car|title)/i) || find(/model|vehicle|name/i);
  if (!model) return [];
  const seen = new Map();
  (d.rows || []).forEach((r) => {
    const m = String(r[model] || '').trim();
    if (!m) return;
    const full = make && r[make] && !m.toLowerCase().includes(String(r[make]).toLowerCase()) ? `${String(r[make]).trim()} ${m}` : m;
    seen.set(full.toLowerCase(), full);
  });
  return [...seen.values()].slice(0, 60);
}

export default function SocialSearchPage() {
  const saved = useMemo(() => read(KEY, {}), []);
  const [country, setCountry] = useState(saved.country || 'Jamaica');
  const [areas, setAreas] = useState(saved.areas || '');
  const [stockModels, setStockModels] = useState([]);
  const [stockNote, setStockNote] = useState('Reading your stock list...');
  const [picked, setPicked] = useState(saved.picked || []);
  const [extraModels, setExtraModels] = useState(saved.extraModels || '');
  const [platforms, setPlatforms] = useState(saved.platforms || ['facebook', 'instagram']);
  const [classified, setClassified] = useState(saved.classified || '');
  const [maxAge, setMaxAge] = useState(saved.maxAge || 30);
  const [undated, setUndated] = useState(saved.undated !== false);
  const [general, setGeneral] = useState(saved.general !== false);
  const [status, setStatus] = useState(null);
  const [health, setHealth] = useState(null);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  const load = () => api.socialStatus().then((d) => alive.current && setStatus(d)).catch(() => {});
  useEffect(() => {
    alive.current = true; load();
    const t = setInterval(load, 2500);
    api.stockList().then((d) => {
      if (!alive.current) return;
      const m = modelsFromStock(d);
      setStockModels(m);
      setPicked((p) => (p.length ? p.filter((x) => m.includes(x) || true) : m.slice(0, 10)));
      setStockNote(m.length ? '' : 'No vehicle names found in the stock list. Type the models below.');
    }).catch(() => alive.current && setStockNote('The stock list could not be read. Type the models below.'));
    return () => { alive.current = false; clearInterval(t); };
  }, []);

  const run = status && status.run;
  const active = run && run.status === 'running';
  const toggle = (arr, set, v) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const typed = extraModels.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
  const models = [...new Set([...picked, ...typed])];

  async function test() {
    setTesting(true); setHealth(null);
    try { setHealth(await api.socialHealth()); } catch (e) { setHealth({ ok: false, error: e.message }); }
    setTesting(false);
  }
  async function submit(e) {
    e.preventDefault(); setError('');
    write(KEY, { country, areas, picked, extraModels, platforms, classified, maxAge, undated, general });
    setBusy(true);
    try {
      await api.socialRun({ country, areas, models, platforms, classifiedSites: classified, maxAgeDays: Number(maxAge), includeUndated: undated, generalSearch: general });
      await load();
    } catch (err) { setError(err.message); }
    setBusy(false);
  }

  const s = run && run.summary;
  return (
    <>
      <div className="page-head-text">
        <span className="page-eyebrow">WORKFLOW</span>
        <h1 className="page-title">Social media search</h1>
        <p className="page-sub">Find dealers who post about the vehicles you ship. Only recent posts are kept, with the post link and its date.</p>
      </div>

      <div className="cols">
        <form className="card card-lg" style={{ flex: '1 1 560px' }} onSubmit={submit} noValidate>
          <div className="run-card-heading">
            <span className="run-card-number">01</span>
            <div className="run-card-title"><h2>What to look for</h2><span className="hint">Country, vehicles and where to search.</span></div>
          </div>

          <div className="two-col">
            <div className="field">
              <label htmlFor="ss-country">Country</label>
              <input id="ss-country" className="input" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="e.g. Jamaica" />
            </div>
            <div className="field">
              <label htmlFor="ss-areas">Cities or regions <span className="muted">(optional)</span></label>
              <input id="ss-areas" className="input" value={areas} onChange={(e) => setAreas(e.target.value)} placeholder="Kingston, Montego Bay" />
            </div>
          </div>

          <div className="field">
            <div className="label-row">
              <label>Vehicles from your stock <span className="muted">({models.length} selected)</span></label>
              {stockModels.length > 0 && <span className="link-row"><button type="button" className="btn-link" onClick={() => setPicked(stockModels)}>Select all</button><button type="button" className="btn-link" onClick={() => setPicked([])}>Clear</button></span>}
            </div>
            {stockNote && <span className="hint">{stockNote}</span>}
            {stockModels.length > 0 && (
              <div className="region-grid" role="group" aria-label="Vehicles">
                {stockModels.map((m) => (<label key={m} className={'region' + (picked.includes(m) ? ' on' : '')}><input type="checkbox" checked={picked.includes(m)} onChange={() => toggle(picked, setPicked, m)} />{m}</label>))}
              </div>
            )}
            <input className="input" style={{ marginTop: 8 }} value={extraModels} onChange={(e) => setExtraModels(e.target.value)} placeholder="Other models, separated by commas (e.g. Toyota Hilux, Honda Fit)" aria-label="Other models" />
            <span className="hint">Each model is searched on each platform, so many models take longer. Start with 5 to 10.</span>
          </div>

          <div className="field">
            <label>Where to search</label>
            <div className="region-grid" role="group" aria-label="Platforms">
              {PLATFORMS.map(([k, l]) => (<label key={k} className={'region' + (platforms.includes(k) ? ' on' : '')}><input type="checkbox" checked={platforms.includes(k)} onChange={() => toggle(platforms, setPlatforms, k)} />{l}</label>))}
            </div>
            <textarea className="input" style={{ marginTop: 8 }} rows={2} value={classified} onChange={(e) => setClassified(e.target.value)} placeholder={'Local classified sites, one per line (optional)\nexample: patrick.com.jm'} aria-label="Classified sites" />
          </div>

          <div className="two-col">
            <div className="field">
              <label htmlFor="ss-age">Only posts from the</label>
              <select id="ss-age" className="input" value={maxAge} onChange={(e) => setMaxAge(e.target.value)}>{AGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </div>
          </div>
          <label className="check-row"><input type="checkbox" checked={undated} onChange={(e) => setUndated(e.target.checked)} /> Keep posts where no date is shown <span className="muted">(they are marked "Not shown")</span></label>
          <label className="check-row"><input type="checkbox" checked={general} onChange={(e) => setGeneral(e.target.checked)} /> Also search for dealer pages without a model</label>

          {error && <Alert tone="error">{error}</Alert>}
          <div className="row-wrap" style={{ marginTop: 12 }}>
            <button type="submit" className="btn btn-primary" disabled={busy || active}>{active ? <><Spinner /> Searching...</> : <><IconPlay size={16} /> Start search</>}</button>
            <button type="button" className="btn btn-secondary" onClick={test} disabled={testing}>{testing ? <><Spinner /> Testing...</> : <><IconSearch size={16} /> Test SearXNG</>}</button>
          </div>
          {health && <Alert tone={health.ok ? 'ok' : 'error'}>{health.ok ? <><strong>SearXNG works.</strong> It returned {health.results} results{health.note ? ' (' + health.note + ')' : ''}.{health.unresponsive && health.unresponsive.length ? ' Some engines did not answer: ' + health.unresponsive.join('; ') : ''}</> : health.error}</Alert>}
        </form>

        <section className="card card-lg" style={{ flex: '1 1 340px' }} aria-live="polite">
          <div className="run-card-heading"><span className="run-card-number">02</span><div className="run-card-title"><h2>Result</h2><span className="hint">{status ? 'Searching through ' + status.searxUrl : ''}</span></div></div>
          {!run && <div className="empty-dashed">No search yet. Press "Start search".</div>}
          {run && (
            <>
              <p>{active ? <Chip tone="info">Running</Chip> : run.status === 'completed' ? <Chip tone="ok">Done</Chip> : <Chip tone="bad">Failed</Chip>} <span className="muted">started {formatWhen(run.startedAt)}</span></p>
              {active && <p className="hint">This can take several minutes. You can leave this page; the search continues.</p>}
              {run.error && <Alert tone="error">{run.error}</Alert>}
              {s && (
                <>
                  <p><strong>{s.added}</strong> new leads saved to the "Social leads" tab. <a href="#/find-customers/social-leads" style={{ fontWeight: 600 }}>Open the list</a></p>
                  <ul className="plain-list">
                    <li>{s.queries} searches ({s.failedQueries} failed), {s.rawResults} results read</li>
                    <li>{s.dated} with a post date, {s.undated} without a date</li>
                    <li>Skipped: {s.tooOld} too old, {s.notRelevant} not about cars or your models, {s.privateSellers} private sellers, {s.duplicates} duplicates, {s.skippedExisting} already in the sheet</li>
                  </ul>
                  {s.capped && <Alert tone="warn">Too many combinations: only the first 120 searches ran. Pick fewer models.</Alert>}
                  {s.queries > 0 && s.rawResults === 0 && <Alert tone="warn">SearXNG returned nothing. Use "Test SearXNG".</Alert>}
                </>
              )}
            </>
          )}
          {status && status.history.length > 1 && (
            <>
              <h3 style={{ marginTop: 16 }}>Earlier searches</h3>
              <ul className="plain-list">{status.history.slice(1, 6).map((h) => (<li key={h.id}>{formatWhen(h.startedAt)} - {h.params.country}: {h.status === 'completed' ? (h.summary ? h.summary.added : 0) + ' new leads' : 'failed'}</li>))}</ul>
            </>
          )}
        </section>
      </div>
    </>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, Spinner } from '../components/Ui.jsx';
import { IconExternal, IconPlay, IconRefresh, IconSearch, IconTrash } from '../components/Icons.jsx';
import { formatWhen } from '../lib/format.js';

const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };
const FORM = 'ca-market-form-v1';
const LEVELS = {
  cross_checked: ['ok', 'Official + cross-checked', 'An official website states it and a second website agrees.'],
  official: ['ok', 'Official source', 'An official (government or international) website states it.'],
  two_sites: ['warn', 'Not official, 2 sites', 'Two ordinary websites say it, but no official website was found for it. Confirm before you quote it.'],
  one_site: ['warn', 'Not official, 1 site', 'Only one ordinary website says it. Confirm before you quote it.'],
  check: ['bad', 'Check', 'A number in this statement was not found in the source text. Do not use it before you check the source.'],
  advice: ['info', 'Our advice', 'A suggestion for you, based on the facts. Not a fact from a website.'],
};

function Level({ level }) { const l = LEVELS[level] || LEVELS.one_site; return <span title={l[2]}><Chip tone={l[0]}>{l[1]}</Chip></span>; }
function Cites({ ids, sources }) {
  if (!ids || !ids.length) return null;
  const by = new Map((sources || []).map((s) => [s.n, s]));
  return <span className="mk-cites">{ids.map((n) => { const s = by.get(n); return s ? <a key={n} href={s.url} target="_blank" rel="noreferrer" title={(s.official ? 'Official: ' : '') + s.domain + ' - ' + s.title} className={'mk-cite' + (s.official ? ' off' : '')}>[{n}]</a> : null; })}</span>;
}

function toMarkdown(rep, topics) {
  const out = ['# Market research: ' + rep.country + ' (focus: ' + rep.focus + ')', '', 'Updated ' + rep.updatedAt, ''];
  topics.forEach((t) => {
    const tab = rep.tabs[t.id]; if (!tab) return;
    out.push('## ' + t.title, '', tab.summary, '');
    if (tab.facts.length) { out.push('| Fact | Answer | Check | Sources |', '|---|---|---|---|'); tab.facts.forEach((f) => out.push(`| ${f.label} | ${f.value} | ${(LEVELS[f.level] || [])[1]} | ${f.sources.map((n) => '[' + n + ']').join(' ')} |`)); out.push(''); }
    tab.sections.forEach((s) => { out.push('### ' + s.title); s.points.forEach((p) => out.push('- ' + (p.kind === 'advice' ? '(Advice) ' : '') + p.text + (p.sources.length ? ' ' + p.sources.map((n) => '[' + n + ']').join('') : ''))); out.push(''); });
    if (tab.gaps.length) { out.push('### Not found', ...tab.gaps.map((g) => '- ' + g), ''); }
    out.push('### Sources'); tab.sources.forEach((s) => out.push(`${s.n}. ${s.official ? '(OFFICIAL) ' : ''}${s.title} - ${s.url}`)); out.push('');
  });
  return out.join('\n');
}

export default function MarketPage() {
  const saved = useMemo(() => read(FORM, {}), []);
  const [country, setCountry] = useState(saved.country || 'Jamaica');
  const [focus, setFocus] = useState(saved.focus || 'Indian vehicles');
  const [provider, setProvider] = useState(saved.provider || 'searxng');
  const [models, setModels] = useState(saved.models || '');
  const [domains, setDomains] = useState(saved.domains || '');
  const [status, setStatus] = useState(null);
  const [slug, setSlug] = useState(saved.slug || '');
  const [rep, setRep] = useState(null);
  const [tab, setTab] = useState('import_rules');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState(null);
  const [testing, setTesting] = useState(false);
  const alive = useRef(true);
  const lastDone = useRef('');

  const load = () => api.marketStatus().then((d) => alive.current && setStatus(d)).catch(() => {});
  useEffect(() => { alive.current = true; load(); const t = setInterval(load, 2500); return () => { alive.current = false; clearInterval(t); }; }, []);

  const run = status && status.run;
  const active = run && run.status === 'running';
  const topics = (status && status.topics) || [];
  // open the newest report by default; reload it while a run adds tabs
  useEffect(() => {
    if (!status) return;
    const want = slug && status.reports.some((r) => r.slug === slug) ? slug : (status.reports[0] && status.reports[0].slug) || '';
    if (want !== slug) { setSlug(want); return; }
    const info = status.reports.find((r) => r.slug === want);
    const stamp = info ? want + info.updatedAt : '';
    if (!want) { setRep(null); return; }
    if (stamp !== lastDone.current) { lastDone.current = stamp; api.marketReport(want).then((d) => alive.current && setRep(d)).catch((e) => setError(e.message)); }
  }, [status, slug]);

  async function start(only) {
    setError(''); setBusy(true);
    const body = { country, focus, provider, models, officialDomains: domains, topics: only };
    write(FORM, { country, focus, provider, models, domains, slug });
    try { const r = await api.marketRun(body); setSlug(r.slug); await load(); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  async function test() { setTesting(true); setHealth(null); try { setHealth(await api.marketHealth()); } catch (e) { setHealth({ ok: false, error: e.message }); } setTesting(false); }
  async function del() {
    if (!rep || !window.confirm('Delete the saved report for ' + rep.country + '?')) return;
    try { await api.marketDelete(rep.slug); setRep(null); setSlug(''); lastDone.current = ''; await load(); } catch (e) { setError(e.message); }
  }
  function download() {
    const blob = new Blob([toMarkdown(rep, topics)], { type: 'text/markdown' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'market-research-' + rep.slug + '.md'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  const cur = rep && rep.tabs ? rep.tabs[tab] : null;
  const allSources = useMemo(() => {
    if (!rep) return [];
    const by = new Map();
    topics.forEach((t) => { const x = rep.tabs[t.id]; if (x) x.sources.forEach((s) => { const e = by.get(s.url) || { ...s, tabs: [] }; e.tabs.push(t.title); by.set(s.url, e); }); });
    return [...by.values()].sort((a, b) => Number(b.official) - Number(a.official));
  }, [rep, topics]);
  const stateOf = (id) => (run && run.status === 'running' && run.slug === slug ? (run.current === id ? 'running' : run.done.includes(id) ? 'done' : run.errors[id] ? 'failed' : (run.params.topics.includes(id) ? 'waiting' : null)) : null);

  return (
    <>
      <div className="page-head-text">
        <span className="page-eyebrow">WORKFLOW</span>
        <h1 className="page-title">Market research</h1>
        <p className="page-sub">Type a country. It searches official websites first, reads them, cross-checks every fact and gives you tabs: rules and taxes, market, money and logistics, Indian vehicles and a sales playbook.</p>
      </div>

      <div className="cols">
        <section className="card card-lg" style={{ flex: '1 1 460px' }}>
          <div className="run-card-heading"><span className="run-card-number">01</span><div className="run-card-title"><h2>New research</h2><span className="hint">All five tabs take about 10 to 25 minutes.</span></div></div>
          <div className="two-col">
            <div className="field"><label htmlFor="mk-country">Country</label><input id="mk-country" className="input" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="e.g. Jamaica" /></div>
            <div className="field"><label htmlFor="mk-focus">Main vehicles to push</label><input id="mk-focus" className="input" value={focus} onChange={(e) => setFocus(e.target.value)} /></div>
          </div>
          <div className="two-col">
            <div className="field"><label htmlFor="mk-provider">Search with</label>
              <select id="mk-provider" className="input" value={provider} onChange={(e) => setProvider(e.target.value)}><option value="searxng">SearXNG (free)</option><option value="serper">Serper (paid, better results)</option></select></div>
            <div className="field"><label htmlFor="mk-models">Your vehicles <span className="muted">(optional)</span></label><input id="mk-models" className="input" value={models} onChange={(e) => setModels(e.target.value)} placeholder="Tata Nexon, Maruti Swift" /></div>
          </div>
          <div className="field"><label htmlFor="mk-dom">Official websites you already know <span className="muted">(optional)</span></label>
            <textarea id="mk-dom" className="input" rows={2} value={domains} onChange={(e) => setDomains(e.target.value)} placeholder={'One per line, e.g. jacustoms.gov.jm\ntaj.gov.jm'} />
            <span className="hint">Government websites are recognised automatically. Add others (a central bank, a port authority) here and they count as official.</span></div>
          {error && <Alert tone="error">{error}</Alert>}
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" disabled={busy || active} onClick={() => start()}>{active ? <><Spinner /> Researching...</> : <><IconPlay size={16} /> Start research</>}</button>
            <button type="button" className="btn btn-secondary" onClick={test} disabled={testing || provider !== 'searxng'}>{testing ? <><Spinner /> Testing...</> : <><IconSearch size={16} /> Test SearXNG</>}</button>
          </div>
          {health && <Alert tone={health.ok ? 'ok' : 'error'}>{health.ok ? <><strong>SearXNG works.</strong> {health.results} results.</> : health.error}</Alert>}
          {provider === 'serper' && status && !status.serperSet && !status.demo && <Alert tone="warn">No Serper key yet. <a href="#/settings" style={{ fontWeight: 600 }}>Add it in Settings</a>.</Alert>}
        </section>

        <section className="card card-lg" style={{ flex: '1 1 300px' }} aria-live="polite">
          <div className="run-card-heading"><span className="run-card-number">02</span><div className="run-card-title"><h2>Progress</h2><span className="hint">{run ? run.params.country : 'No run yet'}</span></div></div>
          {!run && <div className="empty-dashed">Press "Start research".</div>}
          {run && (
            <ul className="plain-list" style={{ listStyle: 'none', paddingLeft: 0 }}>
              {topics.map((t) => {
                if (!run.params.topics.includes(t.id)) return null;
                const st = run.done.includes(t.id) ? 'done' : run.errors[t.id] ? 'failed' : run.current === t.id ? 'running' : 'waiting';
                return <li key={t.id}>{st === 'running' ? <Spinner /> : st === 'done' ? <Chip tone="ok">Done</Chip> : st === 'failed' ? <Chip tone="bad">Failed</Chip> : <Chip tone="mute">Waiting</Chip>} {t.title}{run.errors[t.id] && <div className="hint" style={{ color: '#B42318' }}>{run.errors[t.id]}</div>}</li>;
              })}
            </ul>
          )}
          {active && <p className="hint">You can leave this page. The research continues.</p>}
        </section>
      </div>

      {status && status.reports.length > 0 && (
        <section className="card card-lg" style={{ marginTop: 16 }}>
          <div className="row-wrap" style={{ marginBottom: 12, alignItems: 'center' }}>
            <select className="input" style={{ width: 'auto' }} value={slug} onChange={(e) => { setSlug(e.target.value); lastDone.current = ''; }} aria-label="Saved report">
              {status.reports.map((r) => <option key={r.slug} value={r.slug}>{r.country} - {r.focus}{r.demo ? ' (demo)' : ''}</option>)}
            </select>
            {rep && <span className="muted">Updated {formatWhen(rep.updatedAt)}</span>}
            <span style={{ flex: 1 }} />
            {rep && <button type="button" className="btn btn-secondary" onClick={download}>Download report</button>}
            {rep && <button type="button" className="icon-btn danger" aria-label="Delete report" onClick={del}><IconTrash size={16} /></button>}
          </div>
          {rep && (
            <>
              <nav className="tabs" aria-label="Research tabs">
                {topics.map((t) => <button key={t.id} type="button" className={'tab' + (tab === t.id ? ' active' : '')} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>{t.title}{rep.tabs[t.id] ? '' : <span className="badge">none</span>}</button>)}
                <button type="button" className={'tab' + (tab === 'sources' ? ' active' : '')} onClick={() => setTab('sources')}>Sources <span className="badge">{allSources.length}</span></button>
              </nav>
              <div style={{ paddingTop: 16 }}>
                {tab === 'sources' ? (
                  <>
                    <p className="hint">Every statement in the tabs comes from one of these pages. Official websites are listed first.</p>
                    <div className="table-scroll"><table className="t" style={{ minWidth: 640 }}>
                      <thead><tr><th>Website</th><th>Type</th><th>Used in</th></tr></thead>
                      <tbody>{allSources.map((s) => <tr key={s.url}><td><a href={s.url} target="_blank" rel="noreferrer">{s.title || s.domain} <IconExternal size={13} /></a><div className="cell-sub">{s.domain}</div></td><td>{s.official ? <Chip tone="ok">Official</Chip> : <Chip tone="mute">Not official</Chip>}</td><td>{s.tabs.join(', ')}</td></tr>)}</tbody>
                    </table></div>
                  </>
                ) : !cur ? (
                  <div className="empty-dashed">{stateOf(tab) ? 'This tab is being researched...' : 'This tab has not been researched yet.'}
                    {!active && <div style={{ marginTop: 8 }}><button type="button" className="btn btn-secondary" onClick={() => start([tab])}><IconRefresh size={16} /> Research this tab</button></div>}</div>
                ) : (
                  <>
                    {cur.warnings.map((w, i) => <Alert key={i} tone="warn">{w}</Alert>)}
                    <p style={{ fontSize: 15, lineHeight: 1.55 }}>{cur.summary}</p>
                    <p className="hint">{cur.checked.total} statements: {cur.checked.crossChecked} official + cross-checked, {cur.checked.official} official, {cur.checked.unofficial} not official, {cur.checked.needsCheck} to check. {cur.stats.searches ? cur.stats.searches + ' searches, ' + cur.stats.pagesRead + ' pages read (' + cur.stats.officialPagesRead + ' official).' : ''}</p>
                    {cur.facts.length > 0 && (
                      <div className="table-scroll"><table className="t" style={{ minWidth: 640 }}>
                        <thead><tr><th style={{ width: '28%' }}>Key fact</th><th>Answer</th><th style={{ width: 190 }}>How sure</th></tr></thead>
                        <tbody>{cur.facts.map((f, i) => <tr key={i}><td><strong>{f.label}</strong></td><td>{f.value} <Cites ids={f.sources} sources={cur.sources} />{f.missingNumbers.length > 0 && <div className="cell-sub" style={{ color: '#B42318' }}>Not found in the source: {f.missingNumbers.join(', ')}</div>}</td><td><Level level={f.level} /></td></tr>)}</tbody>
                      </table></div>
                    )}
                    {cur.sections.map((s) => (
                      <div key={s.title} style={{ marginTop: 16 }}>
                        <h3>{s.title}</h3>
                        <ul className="mk-points">{s.points.map((p, i) => <li key={i} className={p.kind === 'advice' ? 'advice' : ''}><span>{p.text} <Cites ids={p.sources} sources={cur.sources} /></span><Level level={p.level} /></li>)}</ul>
                      </div>
                    ))}
                    {cur.gaps.length > 0 && <div style={{ marginTop: 16 }}><h3>Not found - ask or check</h3><ul className="plain-list">{cur.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul></div>}
                    <div className="row-wrap" style={{ marginTop: 16 }}>
                      <button type="button" className="btn btn-secondary" disabled={active || busy} onClick={() => start([tab])}><IconRefresh size={16} /> Search this tab again</button>
                      {tab === 'sales_strategy' && <span className="hint">Tip: research the other tabs first. The playbook uses their checked facts.</span>}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}

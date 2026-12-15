import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { resultPath } from '../lib/router.js';
import { Alert, Chip, ConfidenceChip, Loading } from '../components/Ui.jsx';
import { IconExternal, IconRefresh } from '../components/Icons.jsx';
import { cap } from '../lib/format.js';

export default function ResultsPage({ sheetUrl }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState('');
  const [country, setCountry] = useState('');
  const [conf, setConf] = useState('');
  const [offers, setOffers] = useState({});
  useEffect(() => { api.offers().then((d) => setOffers(d.offers || {})).catch(() => {}); }, []);

  const load = async (refresh = false) => {
    setRefreshing(true); setError('');
    try { setData(await api.results(refresh)); } catch (e) { setError(e.message); }
    setRefreshing(false);
  };
  useEffect(() => { load(false); }, []);

  const results = data ? data.results : [];
  const countries = useMemo(() => [...new Set(results.map((r) => r.country).filter(Boolean))].sort(), [results]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return results.filter((r) =>
      (!needle || (r.dealer + ' ' + r.website + ' ' + r.country).toLowerCase().includes(needle)) &&
      (!country || r.country === country) &&
      (!conf || r.confidence === conf));
  }, [results, q, country, conf]);

  const totalVehicles = results.reduce((n, r) => n + r.vehicles, 0);
  const totalOffer = results.reduce((n, r) => n + r.offerItems, 0);
  const sheet = sheetUrl || (data && data.sheetUrl);

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <div className="crumbs">Workflows / Website data / Results</div>
          <h1 className="page-title">Dealer results</h1>
          <p className="page-sub">Loaded from your Google Sheet "Website data". Pick a dealer to see everything we found.</p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-secondary" onClick={() => load(true)} disabled={refreshing}>
            <IconRefresh size={16} />{refreshing ? 'Refreshing...' : 'Refresh from Sheet'}
          </button>
          {sheet
            ? <a className="btn btn-secondary" href={sheet} target="_blank" rel="noreferrer">Open in Google Sheets <IconExternal size={16} /></a>
            : <button type="button" className="btn btn-secondary" disabled title="Set SHEET_URL in the .env file to enable this button">Open in Google Sheets</button>}
        </div>
      </div>

      {error && <Alert tone="bad">{error}</Alert>}
      {data && data.sheet && !data.sheet.ok && <Alert tone="warn"><strong>Could not read the Google Sheet.</strong> {data.sheet.error} Showing results saved in this app only.</Alert>}

      <div className="stat-row">
        <div className="stat"><span className="stat-label">Dealers saved</span><span className="stat-value">{results.length}</span></div>
        <div className="stat"><span className="stat-label">Dealer vehicles found</span><span className="stat-value">{totalVehicles}</span></div>
        <div className="stat"><span className="stat-label">Offer items ready</span><span className="stat-value">{totalOffer}</span></div>
      </div>

      <section className="card card-flush">
        <div className="toolbar">
          <label htmlFor="q" className="sr-only">Search dealers</label>
          <input id="q" className="input search" type="text" placeholder="Search dealer, website or country" value={q} onChange={(e) => setQ(e.target.value)} />
          <label htmlFor="country" className="sr-only">Country</label>
          <select id="country" className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">All countries</option>
            {countries.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <label htmlFor="conf" className="sr-only">Confidence</label>
          <select id="conf" className="input" value={conf} onChange={(e) => setConf(e.target.value)}>
            <option value="">All confidence levels</option>
            <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option><option value="unknown">Unknown</option>
          </select>
        </div>
        {!data && !error ? <Loading>Loading results from Google Sheets...</Loading> : (
          <>
            {shown.length > 0 && (
              <div className="table-scroll">
                <table className="t" style={{ minWidth: 900 }}>
                  <thead><tr><th scope="col" style={{ width: '28%' }}>Dealer</th><th scope="col" style={{ width: '11%' }}>Country</th><th scope="col" style={{ width: '10%' }}>Type</th><th scope="col" style={{ width: '10%' }}>Vehicles</th><th scope="col" style={{ width: '14%' }}>Contacts</th><th scope="col" style={{ width: '10%' }}>Offer items</th><th scope="col" style={{ width: '10%' }}>Confidence</th><th scope="col" style={{ width: '7%' }}><br /></th></tr></thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.id}>
                        <td><div className="cell-stack"><a className="cell-title" href={'#' + resultPath(r.id)}>{r.dealer}</a><span className="cell-sub">{r.domain}{r.source !== 'sheet' ? ' - saved in this app only' : ''}{offers[r.id] ? <> <Chip tone="ok">Offer sent</Chip></> : null}</span></div></td>
                        <td>{r.country}</td>
                        <td><Chip tone="info">{cap(r.type)}</Chip></td>
                        <td>{r.vehicles}</td>
                        <td><span className={r.emails + r.phones === 0 ? 'muted' : ''}>{r.emails} {r.emails === 1 ? 'email' : 'emails'}, {r.phones} {r.phones === 1 ? 'phone' : 'phones'}</span></td>
                        <td>{r.offerItems}</td>
                        <td><ConfidenceChip value={r.confidence} /></td>
                        <td className="r"><a href={'#' + resultPath(r.id)} style={{ fontWeight: 600 }}>Open</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="empty-dashed">{results.length === 0 ? 'No dealers saved yet. Run the workflow and new dealers appear here.' : shown.length === 0 ? 'No dealers match your search.' : 'New dealers appear here after each run.'}</div>
          </>
        )}
      </section>
    </>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, Loading } from '../components/Ui.jsx';
import { IconExternal, IconRefresh } from '../components/Icons.jsx';
import { domainOf } from '../lib/format.js';

export const customerPath = (id) => '/find-customers/all/' + encodeURIComponent(id);

export default function CustomersPage({ customersSheetUrl }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState('');
  const [country, setCountry] = useState('');
  const [filter, setFilter] = useState('');

  const load = async (refresh = false) => {
    setRefreshing(true); setError('');
    try { setData(await api.customers(refresh)); } catch (e) { setError(e.message); }
    setRefreshing(false);
  };
  useEffect(() => { load(false); }, []);

  const all = data ? data.customers : [];
  const countries = useMemo(() => [...new Set(all.map((c) => c.country).filter(Boolean))].sort(), [all]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter((c) =>
      (!needle || [c.name, c.website, c.phone, c.region, c.address].join(' ').toLowerCase().includes(needle)) &&
      (!country || c.country === country) &&
      (!filter || (filter === 'checked' ? c.websiteResultId : filter === 'unchecked' ? (c.website && !c.websiteResultId) : filter === 'nosite' ? !c.website : true)));
  }, [all, q, country, filter]);

  const sheet = customersSheetUrl || (data && data.customersSheetUrl);

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <div className="crumbs">Workflows / Find customers / All customers</div>
          <h1 className="page-title">All customers</h1>
          <p className="page-sub">Every customer found so far, loaded from your customers Google Sheet. Open one to see the details.</p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-secondary" onClick={() => load(true)} disabled={refreshing}><IconRefresh size={16} />{refreshing ? 'Refreshing...' : 'Refresh from Sheet'}</button>
          {sheet
            ? <a className="btn btn-secondary" href={sheet} target="_blank" rel="noreferrer">Open in Google Sheets <IconExternal size={16} /></a>
            : <button type="button" className="btn btn-secondary" disabled title="Set CUSTOMERS_SHEET_URL in the .env file to enable this button">Open in Google Sheets</button>}
        </div>
      </div>

      {error && <Alert tone="bad">{error}</Alert>}
      {data && data.sheet && !data.sheet.ok && <Alert tone="warn"><strong>Could not read the Google Sheet.</strong> {data.sheet.error}</Alert>}

      <div className="stat-row">
        <div className="stat"><span className="stat-label">Customers</span><span className="stat-value">{all.length}</span></div>
        <div className="stat"><span className="stat-label">With a website</span><span className="stat-value">{all.filter((c) => c.website).length}</span></div>
        <div className="stat"><span className="stat-label">With a phone</span><span className="stat-value">{all.filter((c) => c.phone).length}</span></div>
        <div className="stat"><span className="stat-label">Website data collected</span><span className="stat-value">{all.filter((c) => c.websiteResultId).length}</span></div>
      </div>

      <section className="card card-flush">
        <div className="toolbar">
          <label htmlFor="cq" className="sr-only">Search customers</label>
          <input id="cq" className="input search" type="text" placeholder="Search name, website, phone or place" value={q} onChange={(e) => setQ(e.target.value)} />
          <label htmlFor="cc" className="sr-only">Country</label>
          <select id="cc" className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">All countries</option>
            {countries.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <label htmlFor="cf" className="sr-only">Website data</label>
          <select id="cf" className="input" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All customers</option>
            <option value="unchecked">Website not checked yet</option>
            <option value="checked">Website data collected</option>
            <option value="nosite">No website</option>
          </select>
        </div>
        {!data && !error ? <Loading>Loading customers from Google Sheets...</Loading> : (
          <>
            {shown.length > 0 && (
              <div className="table-scroll">
                <table className="t" style={{ minWidth: 900 }}>
                  <thead><tr><th scope="col" style={{ width: '27%' }}>Customer</th><th scope="col" style={{ width: '15%' }}>Place</th><th scope="col" style={{ width: '13%' }}>Phone</th><th scope="col" style={{ width: '20%' }}>Website</th><th scope="col" style={{ width: '9%' }}>Rating</th><th scope="col" style={{ width: '10%' }}>Website data</th><th scope="col" style={{ width: '6%' }}><br /></th></tr></thead>
                  <tbody>
                    {shown.map((c) => (
                      <tr key={c.id}>
                        <td><div className="cell-stack"><a className="cell-title" href={'#' + customerPath(c.id)}>{c.name}</a><span className="cell-sub">{c.category || c.country}</span></div></td>
                        <td>{c.region || c.country}</td>
                        <td>{c.phone || c.whatsapp || <span className="muted">-</span>}</td>
                        <td>{c.website ? <a href={c.website} target="_blank" rel="noreferrer">{domainOf(c.website)}</a> : <span className="muted">No website</span>}</td>
                        <td>{c.rating ? `${Number(c.rating).toFixed(1)}${c.reviews ? ` (${c.reviews})` : ''}` : <span className="muted">-</span>}</td>
                        <td>{c.websiteResultId ? <Chip tone="ok">Collected</Chip> : c.website ? <Chip tone="mute">Not yet</Chip> : <span className="muted">-</span>}</td>
                        <td className="r"><a href={'#' + customerPath(c.id)} style={{ fontWeight: 600 }}>Open</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="empty-dashed">{all.length === 0 ? 'No customers yet. Run "Find customers" and they appear here.' : shown.length === 0 ? 'No customers match your search.' : 'New customers appear here after each search.'}</div>
          </>
        )}
      </section>
    </>
  );
}

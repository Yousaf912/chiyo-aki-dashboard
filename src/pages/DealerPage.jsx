import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { resultPath } from '../lib/router.js';
import { navigate } from '../lib/router.js';
import { Alert, Chip, Loading } from '../components/Ui.jsx';
import { domainOf } from '../lib/format.js';
import Overview from './dealer/Overview.jsx';
import Contacts from './dealer/Contacts.jsx';
import Vehicles from './dealer/Vehicles.jsx';
import Offer from './dealer/Offer.jsx';
import Warnings from './dealer/Warnings.jsx';
import { cap } from '../lib/format.js';

export default function DealerPage({ id, tab }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);

  useEffect(() => {
    let alive = true;
    api.result(id).then((d) => alive && setResult(d.result)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [id]);

  useEffect(() => {
    let alive = true;
    api.offers().then((d) => alive && setSent((d.offers || {})[id] || null)).catch(() => {});
    return () => { alive = false; };
  }, [id, tab]);

  if (error) {
    return (
      <>
        <div className="crumbs"><a href="#/website-data/results">Results</a> / Not found</div>
        <Alert tone="bad">{error}</Alert>
        <div><a className="btn btn-secondary" href="#/website-data/results">Back to results</a></div>
      </>
    );
  }
  if (!result) return <Loading>Loading dealer...</Loading>;

  const r = result;
  const contacts = r.contacts || {};
  const contactCount = (contacts.emails || []).length + (contacts.phones || []).length + (contacts.whatsapp || []).length;
  const vehicleCount = typeof r.dealer_vehicles_found === 'number' ? r.dealer_vehicles_found : (r.dealer_vehicles || []).length;
  const offerCount = ((r.offer || {}).recommended_items || []).length;
  const warnCount = (r.warnings || []).length;
  const tabs = [
    { key: 'overview', label: 'Overview' },
    { key: 'contacts', label: 'Contacts', n: contactCount },
    { key: 'vehicles', label: 'Vehicles', n: vehicleCount },
    { key: 'offer', label: 'Our offer', n: offerCount },
    { key: 'warnings', label: 'Warnings', n: warnCount },
  ];
  const active = tabs.some((t) => t.key === tab) ? tab : 'overview';
  const domain = domainOf(r.website);
  const type = (r.analysis && r.analysis.business_type) || 'unknown';

  const runAgain = () => navigate('/website-data/run', { client: r.client, site: r.website, country: r.country || '' });

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <div className="crumbs"><a href="#/website-data/results">Results</a> / {r.client}</div>
          <h1 className="page-title">{r.client}</h1>
          <div className="meta-row">
            <Chip tone="info">{cap(type)}</Chip>
            {r.country && <span className="muted" style={{ fontSize: 14 }}>{r.country}</span>}
            <span className="meta-divider">|</span>
            <a href={r.website} target="_blank" rel="noreferrer" style={{ fontSize: 14, fontWeight: 500 }}>{domain}</a>
          </div>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-secondary" onClick={runAgain}>Run again</button>
          {sent
            ? <><Chip tone="ok">Offer sent</Chip><button type="button" className="btn btn-primary" onClick={() => navigate('/whatsapp/chats/' + encodeURIComponent(sent.customerId))}>Open chat</button></>
            : <button type="button" className="btn btn-primary" onClick={() => navigate(resultPath(id, 'offer'))}>Send offer</button>}
        </div>
      </div>

      <nav className="tabs" aria-label="Dealer sections">
        {tabs.map((t) => (
          <a key={t.key} className={'tab' + (active === t.key ? ' active' : '')} href={'#' + resultPath(id, t.key)} aria-current={active === t.key ? 'page' : undefined}>
            {t.label}{t.n !== undefined && <span className="badge">{t.n}</span>}
          </a>
        ))}
      </nav>

      {active === 'overview' && <Overview r={r} />}
      {active === 'contacts' && <Contacts r={r} />}
      {active === 'vehicles' && <Vehicles r={r} />}
      {active === 'offer' && <Offer r={r} id={id} sent={sent} />}
      {active === 'warnings' && <Warnings r={r} />}
    </>
  );
}

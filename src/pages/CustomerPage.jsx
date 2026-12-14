import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { navigate, resultPath } from '../lib/router.js';
import { Alert, Chip, CopyButton, Loading } from '../components/Ui.jsx';
import { IconExternal } from '../components/Icons.jsx';
import { digits, domainOf, formatWhen } from '../lib/format.js';

function Row({ k, children }) {
  return <div className="kv"><span className="kv-k">{k}</span><span className="kv-v">{children || <span className="muted">-</span>}</span></div>;
}

export default function CustomerPage({ id }) {
  const [c, setC] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api.customer(id).then((d) => alive && setC(d.customer)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [id]);

  if (error) {
    return (
      <>
        <div className="crumbs"><a href="#/find-customers/all">All customers</a> / Not found</div>
        <Alert tone="bad">{error}</Alert>
        <div><a className="btn btn-secondary" href="#/find-customers/all">Back to all customers</a></div>
      </>
    );
  }
  if (!c) return <Loading>Loading customer...</Loading>;

  const findWebsiteData = () => navigate('/website-data/run', { client: c.name, site: c.website || '', country: c.country || '' });
  const wa = digits(c.phone);
  const maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([c.name, c.address].filter(Boolean).join(' '));

  return (
    <>
      <div className="page-head">
        <div className="page-head-text">
          <div className="crumbs"><a href="#/find-customers/all">All customers</a> / {c.name}</div>
          <h1 className="page-title">{c.name}</h1>
          <div className="meta-row">
            {c.category && <Chip tone="info">{c.category}</Chip>}
            <span className="muted" style={{ fontSize: 14 }}>{[c.region, c.country].filter(Boolean).join(', ')}</span>
            {c.website && <><span className="meta-divider">|</span><a href={c.website} target="_blank" rel="noreferrer" style={{ fontSize: 14, fontWeight: 500 }}>{domainOf(c.website)}</a></>}
          </div>
        </div>
        <div className="row-wrap">
          {c.websiteResultId && <a className="btn btn-secondary" href={'#' + resultPath(c.websiteResultId)}>View website data</a>}
          <button type="button" className="btn btn-primary" onClick={findWebsiteData}>{c.websiteResultId ? 'Find website data again' : 'Find website data'}</button>
        </div>
      </div>

      {!c.website && <Alert tone="warn">No website was found for this customer. You can still open Find website data and paste a website by hand.</Alert>}

      <div className="cols">
        <section className="card card-lg" style={{ flex: '1 1 380px' }}>
          <div className="card-head"><h2>Contact</h2></div>
          <div className="stack">
            <Row k="Phone">{c.phone && <span className="inline-actions">{c.phone}<CopyButton text={c.phone} label="Copy" className="btn btn-secondary btn-sm" /></span>}</Row>
            <Row k="Website">{c.website && <a href={c.website} target="_blank" rel="noreferrer">{domainOf(c.website)} <IconExternal size={14} /></a>}</Row>
            <Row k="Email">{c.email && <span className="inline-actions"><a href={'mailto:' + c.email}>{c.email}</a><CopyButton text={c.email} label="Copy" className="btn btn-secondary btn-sm" /></span>}</Row>
            <Row k="WhatsApp">{c.whatsapp}</Row>
            <Row k="Address">{c.address}</Row>
            <Row k="Country">{c.country}</Row>
            <Row k="Region">{c.region}</Row>
          </div>
          <div className="row-wrap" style={{ marginTop: 16 }}>
            {c.phone && <a className="btn btn-secondary" href={'tel:' + c.phone.replace(/[^\d+]/g, '')}>Call</a>}
            {wa.length >= 10 && <a className="btn btn-secondary" href={'https://wa.me/' + wa} target="_blank" rel="noreferrer">WhatsApp</a>}
            <a className="btn btn-secondary" href={maps} target="_blank" rel="noreferrer">Google Maps <IconExternal size={14} /></a>
          </div>
        </section>

        <section className="card card-lg" style={{ flex: '1 1 380px' }}>
          <div className="card-head"><h2>Business</h2></div>
          <div className="stack">
            <Row k="Type">{c.category}</Row>
            <Row k="Google rating">{c.rating ? `${Number(c.rating).toFixed(1)} / 5${c.reviews ? ` (${c.reviews} reviews)` : ''}` : ''}</Row>
            <Row k="Brands they sell">{c.brands}</Row>
            <Row k="Contact search">{c.status && <Chip tone={/website/i.test(c.status) ? 'ok' : /check/i.test(c.status) ? 'warn' : 'mute'}>{c.status}</Chip>}</Row>
            <Row k="Website data">{c.websiteResultId ? <Chip tone="ok">Collected</Chip> : c.website ? <Chip tone="mute">Not checked yet</Chip> : ''}</Row>
          </div>
        </section>

        <section className="card card-lg" style={{ flex: '1 1 380px' }}>
          <div className="card-head"><h2>How we found them</h2></div>
          <div className="stack">
            <Row k="Search">{c.query}</Row>
            <Row k="Social links">{c.socialLinks && <span className="link-stack">{c.socialLinks.split(' | ').map((l) => <a key={l} href={l} target="_blank" rel="noreferrer">{l.replace(/^https?:\/\/(www\.)?/, '')}</a>)}</span>}</Row>
            <Row k="Found on">{formatWhen(c.foundAt)}</Row>
            <Row k="Source">Google Maps (Serper)</Row>
          </div>
        </section>
      </div>
    </>
  );
}

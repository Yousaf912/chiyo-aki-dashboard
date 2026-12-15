import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, Loading, Spinner } from '../components/Ui.jsx';
import { IconExternal, IconRefresh } from '../components/Icons.jsx';
import { navigate } from '../lib/router.js';
import { toChatId } from '../lib/phone.js';

// Kept while the dashboard is open so switching tabs does not call n8n again; Refresh loads again.
let memory = null;
const KEY = 'chiyo-social-leads-v1';
const readSession = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
const writeSession = (v) => { try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ } };
const tone = (t) => (t === 'Sells this model' ? 'ok' : t === 'Mentions this model' ? 'info' : 'mute');
const ageText = (l) => (l.ageDays == null || l.ageDays === '' ? '' : Number(l.ageDays) === 0 ? 'today' : Number(l.ageDays) === 1 ? '1 day ago' : l.ageDays + ' days ago');

export default function SocialLeadsPage() {
  const [data, setData] = useState(() => memory || readSession());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [platform, setPlatform] = useState('');
  const [match, setMatch] = useState('');
  const [maxAge, setMaxAge] = useState('');

  function load() {
    setLoading(true); setError('');
    api.socialLeads().then((d) => { memory = d; writeSession(d); setData(d); }).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }
  useEffect(() => { if (!data) load(); }, []);

  const leads = (data && data.leads) || [];
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return leads.filter((l) => (!platform || l.platform === platform) && (!match || l.matchType === match)
      && (!maxAge || (l.ageDays !== '' && l.ageDays != null && Number(l.ageDays) <= Number(maxAge)))
      && (!t || [l.pageName, l.models, l.region, l.snippet, l.phone].join(' ').toLowerCase().includes(t)));
  }, [leads, q, platform, match, maxAge]);

  const chat = (l) => { const id = toChatId(l.phone); if (id) navigate('/whatsapp/chats/' + encodeURIComponent(id), { name: l.pageName, site: l.profileUrl, country: l.country }); };

  return (
    <>
      <div className="page-head-text">
        <span className="page-eyebrow">WORKFLOW</span>
        <h1 className="page-title">Social media leads</h1>
        <p className="page-sub">Dealers found on social media, with the link to each post and the date it was posted.</p>
      </div>
      <section className="card card-lg">
        <div className="row-wrap" style={{ marginBottom: 12 }}>
          <input className="input" style={{ flex: '1 1 200px' }} placeholder="Search name, model, place" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          <select className="input" style={{ width: 'auto' }} value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Platform"><option value="">All platforms</option><option>Facebook</option><option>Instagram</option><option>TikTok</option></select>
          <select className="input" style={{ width: 'auto' }} value={match} onChange={(e) => setMatch(e.target.value)} aria-label="Match"><option value="">All matches</option><option>Sells this model</option><option>Mentions this model</option><option>Might need it</option></select>
          <select className="input" style={{ width: 'auto' }} value={maxAge} onChange={(e) => setMaxAge(e.target.value)} aria-label="Post age"><option value="">Any date</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 3 months</option></select>
          <button type="button" className="btn btn-secondary" onClick={load} disabled={loading}>{loading ? <><Spinner /> Loading...</> : <><IconRefresh size={16} /> Refresh</>}</button>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        {!data && !error && <Loading>Loading leads from Google Sheets...</Loading>}
        {data && <p className="hint">{shown.length} of {leads.length} leads, newest posts first.</p>}
        {shown.length > 0 && (
          <div className="table-scroll">
            <table className="t" style={{ minWidth: 900 }}>
              <thead><tr><th scope="col">Dealer</th><th scope="col">Post</th><th scope="col">Posted</th><th scope="col">Models</th><th scope="col">Match</th><th scope="col">Contact</th></tr></thead>
              <tbody>
                {shown.map((l) => (
                  <tr key={l.key || l.postUrl}>
                    <td><div className="cell-stack">{l.profileUrl ? <a className="cell-title" href={l.profileUrl} target="_blank" rel="noreferrer">{l.pageName || l.profileUrl}</a> : <span className="cell-title">{l.pageName}</span>}<span className="cell-sub">{l.platform}{l.region ? ' - ' + l.region : ''}</span></div></td>
                    <td><a href={l.postUrl} target="_blank" rel="noreferrer">Open post <IconExternal size={13} /></a><div className="cell-sub" style={{ maxWidth: 260 }}>{l.snippet}</div></td>
                    <td>{l.postDate && l.postDate !== 'Not shown' ? <div className="cell-stack"><strong>{l.postDate}</strong><span className="cell-sub">{ageText(l)}</span></div> : <span className="muted">Not shown</span>}</td>
                    <td>{l.models || <span className="muted">-</span>}</td>
                    <td><Chip tone={tone(l.matchType)}>{l.matchType}</Chip></td>
                    <td>{l.phone ? <div className="cell-stack"><span>{l.phone}</span><button type="button" className="btn-link" onClick={() => chat(l)}>Open WhatsApp</button></div> : l.email || <span className="muted">Message them on the page</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && shown.length === 0 && <div className="empty-dashed">{leads.length ? 'No leads match these filters.' : 'No leads yet. Run "Social media search" first.'}</div>}
      </section>
    </>
  );
}

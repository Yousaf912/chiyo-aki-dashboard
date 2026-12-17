import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Spinner } from '../components/Ui.jsx';

const BADGES = [['Available in', 'Stock'], ['Just', 'Arrived'], ['Coming', 'Soon'], ['Ready for', 'Export'], ['', 'Sold']];
const lines = (a) => (Array.isArray(a) ? a.join('\n') : a || '');

// Poster maker: you type the car name, package, features and company details, the studio draws a poster like the Navara and Yaris Cross ones.
export default function PosterEditor({ pic, onClose, onDone }) {
  const [info, setInfo] = useState(null);
  const [f, setF] = useState(null);
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [view, setView] = useState(pic.poster || null);
  const [photos, setPhotos] = useState([]);
  const bgFile = useRef(null);

  useEffect(() => {
    let live = true;
    api.psPosterInfo().then((d) => {
      if (!live) return; setInfo(d); setPhotos(d.photos || []);
      const s = (pic.poster && pic.poster.spec) || {}; const base = d.defaults;
      setF({
        make: s.make || '', model: s.model || '', grade: s.grade || '', pill: s.pill || '', spec: s.spec || '', makeAccent: !!s.makeAccent,
        badge1: s.badge1 !== undefined ? s.badge1 : base.badge1, badge2: s.badge2 !== undefined ? s.badge2 : base.badge2,
        features: (s.features && s.features.length ? s.features : []).concat(Array.from({ length: 4 }, () => ({ label: '', icon: 'shield' }))).slice(0, 4),
        company: s.company !== undefined ? s.company : base.company, tagline: s.tagline !== undefined ? s.tagline : base.tagline,
        phones: lines(s.phones || base.phones), websites: lines(s.websites || base.websites), bg: s.bg || base.bg || 'white', design: s.design || base.design || 'classic', glass: true,
      });
    }).catch((e) => live && setErr(e.message));
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => { live = false; window.removeEventListener('keydown', k); };
  }, []);

  const set = (k, v) => setF((cur) => ({ ...cur, [k]: v }));
  const setFeat = (i, patch) => setF((cur) => ({ ...cur, features: cur.features.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));

  async function suggest() {
    setBusy('suggest'); setErr('');
    try {
      const d = await api.psPosterSuggest(desc);
      if (!d.features.length) { setErr('No features found in that text. Type short features, one per line, for example "4WD capability".'); }
      else setF((cur) => ({ ...cur, features: d.features.concat(Array.from({ length: 4 }, () => ({ label: '', icon: 'shield' }))).slice(0, 4) }));
    } catch (e) { setErr(e.message); }
    setBusy('');
  }
  // typing a feature name picks a matching icon until you choose one yourself
  async function typed(i, label) {
    setFeat(i, { label, auto: true });
    if (label.trim().length < 3) return;
    try { const d = await api.psPosterSuggest(label); if (d.features[0]) setF((cur) => (cur.features[i].auto && cur.features[i].label === label ? { ...cur, features: cur.features.map((x, j) => (j === i ? { ...x, icon: d.features[0].icon } : x)) } : cur)); } catch { /* keep the icon */ }
  }
  async function addBackgrounds(list) {
    const files = Array.from(list || []).filter((x) => /\.(jpe?g|png|webp)$/i.test(x.name)); if (!files.length) return;
    setBusy('bg'); setErr('');
    try { let last = null; for (const x of files) last = await api.psBgUpload(x); setPhotos(last.backgrounds); set('bg', 'photo:' + last.background.id); } catch (e) { setErr(e.message); }
    setBusy(''); if (bgFile.current) bgFile.current.value = '';
  }
  const chosen = f && /^photo:/.test(f.bg) ? photos.find((x) => 'photo:' + x.id === f.bg) : null;
  async function setFloor(v) { setPhotos((cur) => cur.map((x) => (x === chosen ? { ...x, floor: v } : x))); }
  async function saveFloor() { try { const d = await api.psBgUpdate(chosen.id, { floor: chosen.floor }); setPhotos(d.backgrounds); } catch (e) { setErr(e.message); } }
  async function dropBg() {
    if (!window.confirm('Delete this background picture?')) return;
    try { const d = await api.psBgRemove(chosen.id); setPhotos(d.backgrounds); set('bg', 'white'); } catch (e) { setErr(e.message); }
  }
  async function make() {
    setBusy('make'); setErr('');
    try {
      const d = await api.psPoster(pic.id, { ...f, features: f.features.filter((x) => x.label.trim()).map(({ label, icon }) => ({ label, icon })), phones: f.phones.split('\n'), websites: f.websites.split('\n') });
      setView(d.item.poster); onDone(d.item);
    } catch (e) { setErr(e.message); }
    setBusy('');
  }

  return (
    <div className="ps-modal" role="dialog" aria-modal="true" aria-label="Make a poster">
      <div className="ps-dialog ps-poster">
        <h3>Make a poster</h3>
        {err && <Alert tone="bad">{err}</Alert>}
        {!f ? <p className="hint"><Spinner /> Loading...</p> : (
          <div className="pe-grid">
            <div className="pe-form">
              <fieldset className="pe-box"><legend>The car</legend>
                <div className="pe-two">
                  <label className="field"><span className="label">Make</span><input className="input" value={f.make} maxLength={24} placeholder="Toyota" onChange={(e) => set('make', e.target.value)} /></label>
                  <label className="field"><span className="label">Car name</span><input className="input" value={f.model} maxLength={34} placeholder="Yaris Cross" onChange={(e) => set('model', e.target.value)} /></label>
                </div>
                <label className="field"><span className="label">Version (optional)</span><input className="input" value={f.grade} maxLength={28} placeholder="Pro 4X (the last word gets your brand colour)" onChange={(e) => set('grade', e.target.value)} /></label>
                <label className="field"><span className="label">Package banner (optional)</span><input className="input" value={f.pill} maxLength={34} placeholder="Premium luxury package" onChange={(e) => set('pill', e.target.value)} /></label>
                <label className="field"><span className="label">Engine line (optional)</span><input className="input" value={f.spec} maxLength={30} placeholder="1.5L Hybrid 2WD" onChange={(e) => set('spec', e.target.value)} /></label>
                <label className="ps-check"><input type="checkbox" checked={f.makeAccent} onChange={(e) => set('makeAccent', e.target.checked)} /> Write the make in my brand colour</label>
              </fieldset>
              <fieldset className="pe-box"><legend>Badge</legend>
                <div className="pe-chips">{BADGES.map(([a, b]) => <button type="button" key={a + b} className={'pe-chip' + (f.badge1 === a && f.badge2 === b ? ' on' : '')} onClick={() => setF({ ...f, badge1: a, badge2: b })}>{(a + ' ' + b).trim()}</button>)}</div>
                <div className="pe-two">
                  <label className="field"><span className="label">Top line</span><input className="input" value={f.badge1} maxLength={20} onChange={(e) => set('badge1', e.target.value)} /></label>
                  <label className="field"><span className="label">Big word</span><input className="input" value={f.badge2} maxLength={14} onChange={(e) => set('badge2', e.target.value)} /></label>
                </div>
              </fieldset>
              <fieldset className="pe-box"><legend>Features (up to 4, the icon follows the words)</legend>
                <label className="field"><span className="label">Paste the description or the feature list to fill them in</span>
                  <textarea className="input" rows={3} value={desc} placeholder="4WD capability, 2.3L diesel power, advanced safety, rugged design" onChange={(e) => setDesc(e.target.value)} /></label>
                <button type="button" className="btn btn-secondary" onClick={suggest} disabled={!!busy || desc.trim().length < 3}>{busy === 'suggest' ? <><Spinner /> Reading...</> : 'Fill the features'}</button>
                {f.features.map((ft, i) => (
                  <div className="pe-feat" key={i}>
                    <span className="pe-ic">{ft.label.trim() ? <img src={'/api/photostudio/icon/' + ft.icon} alt="" /> : null}</span>
                    <input className="input" value={ft.label} maxLength={30} placeholder={'Feature ' + (i + 1)} onChange={(e) => typed(i, e.target.value)} aria-label={'Feature ' + (i + 1)} />
                    <select className="input" value={ft.icon} onChange={(e) => setFeat(i, { icon: e.target.value, auto: false })} aria-label={'Icon for feature ' + (i + 1)}>{info.icons.map((ic) => <option key={ic.id} value={ic.id}>{ic.name}</option>)}</select>
                  </div>
                ))}
              </fieldset>
              <fieldset className="pe-box"><legend>Poster design</legend>
                <div className="pe-designs">{(info.designs || []).map((g) => <button type="button" key={g.id} className={'pe-design' + (f.design === g.id ? ' on' : '')} onClick={() => set('design', g.id)} aria-pressed={f.design === g.id}>{g.name}</button>)}</div>
                <p className="hint">{f.design === 'classic' ? 'The car on a photo background or a colour, with your texts on top.' : 'This design has its own background and colours. Your texts, features and logo are placed for you.'}</p>
              </fieldset>
              {f.design === 'classic' && (
              <fieldset className="pe-box"><legend>Background</legend>
                <div className="pe-sw">{info.backgrounds.map((g) => <button type="button" key={g.id} className={'pe-swatch' + (f.bg === g.id ? ' on' : '')} style={{ background: g.swatch }} onClick={() => set('bg', g.id)} aria-label={g.name} aria-pressed={f.bg === g.id} title={g.name} />)}</div>
                <p className="hint">{chosen ? 'Photo background: ' + chosen.name : (info.backgrounds.find((g) => g.id === f.bg) || {}).name}</p>
                {[...new Set(photos.map((x) => x.cat))].map((cat) => (
                  <div key={cat}><span className="label">{cat === 'My pictures' ? 'My pictures' : cat + ' backgrounds'}</span>
                    <div className="pe-photos">
                      {photos.filter((x) => x.cat === cat).map((x) => <button type="button" key={x.id} className={'pe-photo' + (f.bg === 'photo:' + x.id ? ' on' : '')} onClick={() => set('bg', 'photo:' + x.id)} aria-pressed={f.bg === 'photo:' + x.id} title={x.name}><img src={x.url} alt={x.name} loading="lazy" /></button>)}
                    </div></div>
                ))}
                <span className="label">Add your own background pictures</span>
                <div className="pe-photos">
                  <label className="pe-photo pe-add">{busy === 'bg' ? <Spinner /> : '+ Add'}<input ref={bgFile} type="file" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={(e) => addBackgrounds(e.target.files)} disabled={!!busy} aria-label="Add background pictures" /></label>
                </div>
                {chosen && chosen.builtin && <p className="hint">The car is placed on the road or floor of this picture for you.</p>}
                {chosen && !chosen.builtin && (
                  <div className="pe-floor">
                    <label className="field"><span className="label">Where the car stands on the ground ({Math.round(chosen.floor * 100)}% from the top)</span>
                      <input type="range" min="0.55" max="0.86" step="0.01" value={chosen.floor} onChange={(e) => setFloor(Number(e.target.value))} onPointerUp={saveFloor} onKeyUp={saveFloor} aria-label="Ground height" /></label>
                    <button type="button" className="btn-link" onClick={dropBg}>Delete this background</button>
                  </div>
                )}
              </fieldset>
              )}
              <fieldset className="pe-box"><legend>Company (bottom bar)</legend>
                <div className="pe-two">
                  <label className="field"><span className="label">Company name</span><input className="input" value={f.company} maxLength={40} onChange={(e) => set('company', e.target.value)} /></label>
                  <label className="field"><span className="label">Tagline</span><input className="input" value={f.tagline} maxLength={60} onChange={(e) => set('tagline', e.target.value)} /></label>
                </div>
                <div className="pe-two">
                  <label className="field"><span className="label">Phone numbers (one per line, up to 3)</span><textarea className="input" rows={3} value={f.phones} onChange={(e) => set('phones', e.target.value)} /></label>
                  <label className="field"><span className="label">Websites (one per line, up to 3)</span><textarea className="input" rows={3} value={f.websites} onChange={(e) => set('websites', e.target.value)} /></label>
                </div>
                {!info.hasLogo && <p className="hint">Your logo is not uploaded yet, so the top of the poster has no logo. Upload it in Car video &gt; Banner and last screen.</p>}
              </fieldset>
            </div>
            <div className="pe-side">
              <div className="pe-preview">{view ? <img src={view.url} alt="Your poster" /> : <div className="ps-none">Your poster will appear here.</div>}{busy === 'make' && <div className="pe-wait"><Spinner /> Drawing...</div>}</div>
              <div className="ps-actions">
                <button type="button" className="btn btn-primary" onClick={make} disabled={!!busy || (!f.model.trim() && !f.make.trim())}>{busy === 'make' ? <><Spinner /> Working...</> : view ? 'Make the poster again' : 'Make the poster'}</button>
                {view && <a className="btn btn-secondary" href={view.downloadUrl}>Download</a>}
                <button type="button" className="btn-link" onClick={onClose}>Close</button>
              </div>
              {view && view.notes && view.notes.map((n, i) => <p key={i} className="hint">{n}</p>)}
              <p className="hint">The poster uses the car cut out of your picture on the background you chose, your logo on top and on the number plate. No price is shown.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

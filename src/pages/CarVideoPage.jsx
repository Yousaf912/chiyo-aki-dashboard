import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, CopyButton, Loading, Spinner } from '../components/Ui.jsx';
import { IconExternal } from '../components/Icons.jsx';

const RIGHTS = { free: ['ok', 'Free licence'], check: ['warn', 'Check rights'], own: ['info', 'Your picture'] };
const secs = (w) => Math.max(1, Math.round(w / 2.9 + 4));
const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
function ago(iso) {
  const t = Date.parse(iso); if (!Number.isFinite(t)) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 45) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return Math.round(s / 86400) + ' days ago';
}

// Small drawn preview of a video design, in the brand colours.
function DesignPreview({ id, pal, pal3, pal4 }) {
  const acc = (pal && pal.accent) || '#F26A21'; const light = (pal && pal.light) || '#F5783D'; const edge = (pal && pal.edge) || '#8D3207'; const dark = (pal && pal.dark) || '#4C200B';
  if (id === 'smart') { const p4 = pal4 || { light: '#2A2018', edge: '#0E0A07', dark: '#14100C' }; return (
    <span className="cv-prev" style={{ background: `radial-gradient(circle at 50% 40%, ${p4.light}, ${p4.edge})` }} aria-hidden="true">
      <i className="pv-t" style={{ color: '#fff' }}>ENGINE</i><i className="pv-bar" style={{ color: p4.dark }}>1.5 L</i>
      <i className="pv-ic a" style={{ borderColor: '#fff' }} /><i className="pv-ic b" style={{ borderColor: acc, background: acc }} /><i className="pv-ic c" style={{ borderColor: '#fff' }} /><i className="pv-pill" />
    </span>
  ); }
  if (id === 'infographic') { const p3 = pal3 || { light: '#19A4E6', edge: '#08425E', dark: '#0F2E3D' }; return (
    <span className="cv-prev" style={{ background: `radial-gradient(circle at 50% 40%, ${p3.light}, ${p3.edge})` }} aria-hidden="true">
      <i className="pv-t" style={{ color: '#fff' }}>POWER?</i><i className="pv-bar" style={{ color: p3.dark }}>225 HP</i>
      <i className="pv-stat" style={{ color: p3.dark }}>225</i><i className="pv-gauge" style={{ borderColor: acc }} /><i className="pv-pill" />
    </span>
  ); }
  if (id === 'showroom') return (
    <span className="cv-prev" style={{ background: `radial-gradient(circle at 50% 40%, ${light}, ${edge})` }} aria-hidden="true">
      <i className="pv-t" style={{ color: '#fff' }}>POWER?</i><i className="pv-bar" style={{ color: dark }}>225 HP</i>
      <i className="pv-card" /><i className="pv-pill" />
    </span>
  );
  return (
    <span className="cv-prev" style={{ background: '#0b0c0f' }} aria-hidden="true">
      <i className="pv-h1">MEET THE</i><i className="pv-h2" style={{ color: acc }}>NEW CAMRY</i>
      <i className="pv-card" style={{ borderColor: acc }} /><i className="pv-pill" />
    </span>
  );
}

function BannerCard({ onMsg, onChanged }) {
  const [b, setB] = useState(null);
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => { let on = true; api.cvBrand().then((d) => on && setB(d.brand)).catch((e) => onMsg({ tone: 'bad', text: e.message })); return () => { on = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!b) return null;
  const up = (k, v) => setB((c) => ({ ...c, [k]: v }));
  const trust = [0, 1, 2].map((i) => (b.trust && b.trust[i]) || '');
  const setTrust = (i, v) => setB((c) => { const t = [0, 1, 2].map((k) => (c.trust && c.trust[k]) || ''); t[i] = v; return { ...c, trust: t }; });
  async function save() {
    setBusy('save');
    try { const d = await api.cvBrandSave({ companyName: b.companyName, personName: b.personName, role: b.role, email: b.email, phone: b.phone, tagline: b.tagline, ctaHeadline: b.ctaHeadline, trust: trust.filter(Boolean), banner: b.banner, color: b.color || '' }); setB(d.brand); if (onChanged) onChanged(); onMsg({ tone: 'ok', text: 'Banner details saved. They are used in every new video.' }); }
    catch (e) { onMsg({ tone: 'bad', text: e.message }); }
    setBusy('');
  }
  async function pick(kind, e) {
    const f = e.target.files && e.target.files[0]; if (!f) return; setBusy(kind);
    try { const d = await api.cvBrandUpload(kind, f); setB((c) => ({ ...c, hasLogo: d.brand.hasLogo, hasPhoto: d.brand.hasPhoto, v: d.brand.v, palette: d.brand.palette, colorFromLogo: d.brand.colorFromLogo })); if (onChanged) onChanged(); } catch (err) { onMsg({ tone: 'bad', text: err.message }); }
    setBusy(''); e.target.value = '';
  }
  async function drop(kind) { setBusy(kind); try { const d = await api.cvBrandRemove(kind); setB((c) => ({ ...c, hasLogo: d.brand.hasLogo, hasPhoto: d.brand.hasPhoto, v: d.brand.v, palette: d.brand.palette, colorFromLogo: d.brand.colorFromLogo })); if (onChanged) onChanged(); } catch (err) { onMsg({ tone: 'bad', text: err.message }); } setBusy(''); }
  const summary = [b.personName, b.companyName].filter(Boolean).join(' at ') || 'Not filled in yet';
  return (
    <section className="card card-lg" aria-labelledby="cv-banner">
      <div className="card-head">
        <h2 id="cv-banner">Banner and last screen</h2>
        <button type="button" className="btn-link" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide' : 'Edit'}</button>
      </div>
      <p className="hint">Shown in every video: a small banner at the bottom with your photo, name and logo, and the closing screen with your phone number. {!open && <strong>{summary}.</strong>}</p>
      {open && (
        <>
          <div className="cv-brand-pics">
            {[['logo', 'Company logo', b.hasLogo], ['photo', 'Your photo', b.hasPhoto]].map(([k, label, has]) => (
              <div className="cv-brand-pic" key={k}>
                <div className={'cv-brand-prev ' + k}>{has ? <img src={`/api/carvideo/brand/${k}?v=${b.v}`} alt={label} /> : <span className="hint">No picture</span>}</div>
                <div className="field"><label htmlFor={'cv-up-' + k}>{label}</label><input id={'cv-up-' + k} className="input" type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" onChange={(e) => pick(k, e)} disabled={busy === k} /></div>
                {has && <button type="button" className="btn-link" onClick={() => drop(k)} disabled={busy === k}>Remove</button>}
              </div>
            ))}
          </div>
          <div className="cv-grid">
            <div className="field"><label htmlFor="br-company">Company name</label><input id="br-company" className="input" value={b.companyName} maxLength={40} onChange={(e) => up('companyName', e.target.value)} /></div>
            <div className="field"><label htmlFor="br-person">Your name</label><input id="br-person" className="input" value={b.personName} maxLength={40} onChange={(e) => up('personName', e.target.value)} /></div>
            <div className="field"><label htmlFor="br-role">Your role</label><input id="br-role" className="input" placeholder="Vehicle Export Consultant" value={b.role} maxLength={50} onChange={(e) => up('role', e.target.value)} /></div>
            <div className="field"><label htmlFor="br-email">Email or website</label><input id="br-email" className="input" value={b.email} maxLength={60} onChange={(e) => up('email', e.target.value)} /></div>
            <div className="field"><label htmlFor="br-phone">WhatsApp number</label><input id="br-phone" className="input" placeholder="+92 341 2631056" value={b.phone} onChange={(e) => up('phone', e.target.value)} /></div>
          </div>
          <h3 className="cv-h">Brand colour</h3>
          <div className="cv-color">
            <span className="cv-swatch" style={{ background: (b.palette && b.palette.accent) || '#F26A21' }} aria-hidden="true" />
            <div className="field"><label htmlFor="br-color">Colour used in the videos <span className="hint">(optional)</span></label><input id="br-color" className="input" placeholder="#F26A21" maxLength={7} value={b.color || ''} onChange={(e) => up('color', e.target.value.trim())} /></div>
            <span className="hint">{b.color ? 'Your own colour.' : b.colorFromLogo ? 'Taken from your logo. Type a colour such as #1E88E5 to change it.' : 'Upload a logo and the colour is taken from it.'}</span>
          </div>
          <h3 className="cv-h">Last screen</h3>
          <div className="cv-grid">
            <div className="field"><label htmlFor="br-head">Big headline</label><input id="br-head" className="input" value={b.ctaHeadline} maxLength={24} onChange={(e) => up('ctaHeadline', e.target.value)} /></div>
            <div className="field"><label htmlFor="br-tag">Line under the buttons <span className="hint">(optional)</span></label><input id="br-tag" className="input" value={b.tagline} maxLength={60} onChange={(e) => up('tagline', e.target.value)} /></div>
          </div>
          <div className="cv-grid">
            {trust.map((t, i) => <div className="field" key={i}><label htmlFor={'br-t' + i}>Tick point {i + 1} <span className="hint">(optional)</span></label><input id={'br-t' + i} className="input" placeholder={['Photo check before loading', 'Chocked + strapped', 'Loading proof for every buyer'][i]} value={t} maxLength={40} onChange={(e) => setTrust(i, e.target.value)} /></div>)}
          </div>
          <span className="hint">If you leave the tick points empty, the first three details you chose are shown instead.</span>
          <div className="form-actions">
            <label className="cv-check"><input type="checkbox" checked={b.banner} onChange={(e) => up('banner', e.target.checked)} /> Show the banner in the video</label>
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy === 'save'}>{busy === 'save' ? <><Spinner /> Saving...</> : 'Save banner details'}</button>
          </div>
        </>
      )}
    </section>
  );
}

export default function CarVideoPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tools, setTools] = useState(null);
  const [form, setForm] = useState({ make: '', model: '', year: '', variant: '', country: '', details: '' });
  const [finding, setFinding] = useState(false);
  const [p, setP] = useState(null);           // the open project (edited locally)
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');
  const [newLine, setNewLine] = useState('');
  const alive = useRef(true);
  const fileRef = useRef(null);
  const pRef = useRef(null); pRef.current = p;

  const loadList = useCallback(async (first) => {
    try { const d = await api.cvList(); if (!alive.current) return; setData(d); setError(''); if (first) setForm((f) => ({ ...f, country: d.prefs.country || '' })); }
    catch (e) { if (alive.current) setError(e.message); }
  }, []);
  useEffect(() => {
    alive.current = true; loadList(true);
    api.cvTools().then((t) => alive.current && setTools(t)).catch(() => {});
    return () => { alive.current = false; };
  }, [loadList]);

  // while the video is being made, ask for progress
  useEffect(() => {
    if (!p || p.build.state !== 'running') return undefined;
    const id = p.id;
    const t = setInterval(async () => {
      try {
        const d = await api.cvGet(id); if (!alive.current || !pRef.current || pRef.current.id !== id) return;
        setP((cur) => (cur && cur.id === id ? { ...cur, build: d.project.build, video: d.project.video, pictures: cur.pictures.map((x) => ({ ...x, failed: (d.project.pictures.find((y) => y.id === x.id) || {}).failed || '' })) } : cur));
        if (d.project.build.state === 'done') setMsg({ tone: 'ok', text: 'The video is ready. Watch it below, then download it or publish it as a Reel.' });
        if (d.project.build.state === 'error') setMsg({ tone: 'bad', text: d.project.build.error });
      } catch { /* try again on the next tick */ }
    }, 1500);
    return () => clearInterval(t);
  }, [p && p.id, p && p.build.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = (e) => setMsg({ tone: 'bad', text: e.message });
  const set = (patch) => setP((cur) => ({ ...cur, ...patch }));
  const body = (c) => ({ facts: c.facts, pictures: c.pictures.map((x) => ({ id: x.id, use: x.use })), voiceover: c.voiceover, caption: c.caption, options: c.options });
  async function persist() { const c = pRef.current; if (!c) return; try { await api.cvSave(c.id, body(c)); } catch (e) { fail(e); } }

  async function find(e) {
    e.preventDefault(); setFinding(true); setMsg(null);
    try { const d = await api.cvResearch(form); setP(d.project); await loadList(); setMsg({ tone: 'ok', text: 'Done. Choose the details and pictures you want, check the voiceover and caption, then post or make the video.' }); }
    catch (err) { fail(err); }
    setFinding(false);
  }
  async function open(id) { setMsg(null); try { const d = await api.cvGet(id); setP(d.project); window.scrollTo({ top: 0 }); } catch (e) { fail(e); } }
  async function rewrite() {
    setBusy('rewrite'); setMsg(null);
    try { await persist(); const d = await api.cvRewrite(p.id); set({ voiceover: d.project.voiceover, caption: d.project.caption, usedFallback: d.project.usedFallback }); setMsg({ tone: 'ok', text: 'Voiceover and caption written again from the ticked details.' }); }
    catch (e) { fail(e); } setBusy('');
  }
  async function upload(e) {
    const f = e.target.files && e.target.files[0]; if (!f) return; setBusy('upload'); setMsg(null);
    try { await persist(); const d = await api.cvUpload(p.id, f); set({ pictures: d.project.pictures }); } catch (err) { fail(err); }
    setBusy(''); if (fileRef.current) fileRef.current.value = '';
  }
  async function build() {
    setBusy('build'); setMsg(null);
    try { await persist(); const d = await api.cvBuild(p.id); set({ build: d.project.build }); } catch (e) { fail(e); } setBusy('');
  }
  async function publish(kind) {
    setBusy(kind); setMsg(null);
    try {
      await persist(); const r = await api.cvPublish(p.id, { kind, caption: p.caption });
      if (r.ok) { set({ posts: r.project.posts }); setMsg({ tone: 'ok', text: kind === 'reel' ? 'Published as a Reel on your page. Facebook may take a few minutes to finish processing it.' : 'Published on your page.' }); await loadList(); }
      else setMsg({ tone: 'bad', text: r.error || 'Could not publish.' });
    } catch (e) { fail(e); } setBusy('');
  }
  async function discard() {
    if (!window.confirm('Delete this project with its pictures and video?')) return;
    try { await api.cvDiscard(p.id); setP(null); setMsg({ tone: 'ok', text: 'Deleted.' }); await loadList(); } catch (e) { fail(e); }
  }
  const move = (i, d) => setP((c) => { const a = [...c.pictures]; const j = i + d; if (j < 0 || j >= a.length) return c; [a[i], a[j]] = [a[j], a[i]]; return { ...c, pictures: a }; });
  const tick = (i) => setP((c) => ({ ...c, pictures: c.pictures.map((x, k) => (k === i ? { ...x, use: !x.use } : x)) }));
  const tickFact = (i) => setP((c) => ({ ...c, facts: c.facts.map((x, k) => (k === i ? { ...x, use: !x.use } : x)) }));
  const addLine = () => { const t = newLine.trim().slice(0, 60); if (!t) return; setP((c) => ({ ...c, facts: [...c.facts, { id: 'c' + Date.now(), text: t, confirmed: false, sources: [], use: true, custom: true }] })); setNewLine(''); };
  const setOpt = (patch) => setP((c) => ({ ...c, options: { ...c.options, ...patch } }));

  const head = (
    <div className="page-head-text">
      <span className="page-eyebrow">WORKFLOW</span>
      <h1 className="page-title">Car video</h1>
      <p className="page-sub">Type a vehicle. Find its details and pictures, get a short caption, and make a vertical video with an English voiceover for Facebook.</p>
    </div>
  );
  if (!data && error) return <>{head}<Alert tone="bad">{error}</Alert></>;
  if (!data) return <>{head}<Loading>Loading...</Loading></>;
  const badTools = tools && !tools.ok ? tools.items.filter((i) => !i.ok) : [];
  const used = p ? p.pictures.filter((x) => x.use).length : 0;
  const running = p && p.build.state === 'running';

  return (
    <>
      {head}
      {!data.configured && !data.demo && <Alert tone="warn"><strong>Connect your Facebook page first.</strong> Open <a href="#/settings">Settings &gt; Facebook reposts</a>, enter your page ID, token and the Ollama address, and press Save. You can already search and make videos; posting needs the page.</Alert>}
      {badTools.length > 0 && <Alert tone="warn"><strong>Something needs attention:</strong><ul className="cv-tools">{badTools.map((i) => <li key={i.label}><strong>{i.label}.</strong> {i.detail}</li>)}</ul></Alert>}
      {error && <Alert tone="bad">{error}</Alert>}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <BannerCard onMsg={setMsg} onChanged={() => loadList()} />

      <form className="card card-lg" onSubmit={find}>
        <div className="card-head"><h2>Which vehicle?</h2></div>
        <div className="cv-grid">
          <div className="field"><label htmlFor="cv-make">Make</label><input id="cv-make" className="input" placeholder="Kia" value={form.make} onChange={(e) => setForm({ ...form, make: e.target.value })} required /></div>
          <div className="field"><label htmlFor="cv-model">Model</label><input id="cv-model" className="input" placeholder="Sorento" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} required /></div>
          <div className="field"><label htmlFor="cv-year">Year</label><input id="cv-year" className="input" inputMode="numeric" placeholder="2026" maxLength={4} value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value.replace(/\D/g, '') })} required /></div>
          <div className="field"><label htmlFor="cv-variant">Variant <span className="hint">(optional)</span></label><input id="cv-variant" className="input" placeholder="Hybrid" value={form.variant} onChange={(e) => setForm({ ...form, variant: e.target.value })} /></div>
          <div className="field"><label htmlFor="cv-country">Country or region</label><input id="cv-country" className="input" placeholder="Dubai" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></div>
        </div>
        <div className="field cv-details">
          <label htmlFor="cv-details">Details or caption of this vehicle <span className="hint">(optional)</span></label>
          <textarea id="cv-details" className="input cv-ta" rows={4} maxLength={4000} placeholder={'Paste what you already know, for example a caption or a spec list:\n2.5L hybrid, 225 hp, sunroof, 7 seats'} value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} />
          <span className="hint">The AI picks the facts out of your text and also searches the web. Prices, phone numbers and links are ignored.</span>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary btn-lg" disabled={finding || !form.make.trim() || !form.model.trim() || form.year.length !== 4}>{finding ? <><Spinner /> Searching... this can take a minute or two</> : 'Find details and pictures'}</button>
          <span className="hint">Details are kept only when the search results back them up. Pictures are suggestions: you choose.</span>
        </div>
      </form>

      {p && (
        <>
          <section className="card card-lg" aria-labelledby="cv-title">
            <div className="card-head"><h2 id="cv-title">{p.vehicle}</h2><button type="button" className="btn-link" onClick={discard}>Delete project</button></div>
            {p.warnings.map((w) => <Alert key={w} tone="warn">{w}</Alert>)}
            <h3 className="cv-h">Details to use</h3>
            {p.facts.length === 0 && <div className="empty-dashed">No details yet. Add the details yourself below.</div>}
            <ul className="cv-facts">
              {p.facts.map((f, i) => (
                <li key={f.id}>
                  <label><input type="checkbox" checked={f.use} onChange={() => tickFact(i)} /> <span>{f.text}</span></label>
                  {f.custom ? <Chip tone="info">Added by you</Chip> : f.confirmed ? <Chip tone="ok">Confirmed by 2 sites</Chip> : <Chip tone="warn">1 source, check it</Chip>}
                  {f.sources.length > 0 && <span className="hint">{f.sources.join(', ')}</span>}
                </li>
              ))}
            </ul>
            <div className="cv-add">
              <input className="input" aria-label="Add your own detail" placeholder="Add a detail, for example: Sunroof" maxLength={60} value={newLine} onChange={(e) => setNewLine(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLine(); } }} />
              <button type="button" className="btn btn-secondary" onClick={addLine} disabled={!newLine.trim()}>Add</button>
              <button type="button" className="btn btn-secondary" onClick={rewrite} disabled={!!busy || !p.facts.some((f) => f.use)}>{busy === 'rewrite' ? <><Spinner /> Writing...</> : 'Write voiceover and caption again'}</button>
            </div>
          </section>

          <section className="card card-lg" aria-labelledby="cv-pics">
            <div className="card-head"><h2 id="cv-pics">Pictures</h2><span className="hint">{used} chosen. The video uses up to 7.</span></div>
            {p.pictures.some((x) => x.rights === 'check' && x.use) && <Alert tone="warn">Pictures marked <strong>Check rights</strong> come from other websites. Use them only if you have permission, or choose the free-licence and your own pictures.</Alert>}
            {p.pictures.length === 0 && <div className="empty-dashed">No pictures were found. Upload your own below.</div>}
            <ul className="cv-pics">
              {p.pictures.map((x, i) => {
                const [tone, label] = RIGHTS[x.rights] || RIGHTS.check;
                return (
                  <li key={x.id} className={x.use ? 'on' : ''}>
                    <label className="cv-pic"><input type="checkbox" checked={x.use} onChange={() => tick(i)} aria-label={'Use picture: ' + x.title} /><img src={x.thumbUrl} alt={x.title} loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /></label>
                    <div className="cv-pic-info">
                      <Chip tone={tone}>{label}</Chip>
                      <Chip tone="info">{x.angle === 'interior' ? 'Interior' : 'Exterior'}</Chip>
                      <span className="cv-src">{x.source}{x.license ? ', ' + x.license : ''}{x.author ? ', ' + x.author : ''}</span>
                      {x.failed && <span className="field-error">{x.failed}</span>}
                      <span className="cv-move"><button type="button" className="btn-link" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move earlier">Earlier</button><button type="button" className="btn-link" onClick={() => move(i, 1)} disabled={i === p.pictures.length - 1} aria-label="Move later">Later</button></span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="cv-add">
              <input ref={fileRef} className="input" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={upload} disabled={busy === 'upload'} aria-label="Add your own picture" />
              {busy === 'upload' && <span className="hint"><Spinner /> Uploading...</span>}
              <span className="hint">Your own pictures: JPG, PNG or WEBP, up to 15 MB. Landscape pictures look best. To make your pictures look professional first, use the <strong>Photo studio</strong> menu, then upload the results here.</span>
            </div>
          </section>

          <section className="card card-lg" aria-labelledby="cv-text">
            <div className="card-head"><h2 id="cv-text">Voiceover and caption</h2></div>
            {p.usedFallback && <Alert tone="warn">The AI did not give a usable script, so this was written by simple rules. Read it before you use it.</Alert>}
            <div className="two-col">
              <div className="field">
                <label htmlFor="cv-vo">Script and voiceover (English, one line per scene)</label>
                <textarea id="cv-vo" className="input cv-ta" rows={9} value={p.voiceover} onChange={(e) => set({ voiceover: e.target.value })} onBlur={persist} />
                <span className="hint">{p.voiceover.split('\n').filter((l) => l.trim()).length} scenes, about {secs(p.voiceover.trim() ? p.voiceover.trim().split(/\s+/).length : 0)} seconds. First line is the opening, last line is the call to action. A man's voice reads it, one scene per line.</span>
              </div>
              <div className="field">
                <label htmlFor="cv-cap">Facebook caption</label>
                <textarea id="cv-cap" className="input cv-ta" rows={8} value={p.caption} onChange={(e) => set({ caption: e.target.value })} onBlur={persist} />
                <span className="hint">{p.caption.length} characters. <CopyButton text={p.caption} label="Copy caption" className="btn-link" /></span>
              </div>
            </div>
          </section>

          <section className="card card-lg" aria-labelledby="cv-out">
            <div className="card-head"><h2 id="cv-out">Post or make a video</h2></div>
            <fieldset className="cv-designs">
              <legend className="cv-h">Video design</legend>
              <div className="cv-design-list">
                {(data.designs || []).map((d) => (
                  <label key={d.id} className={'cv-design' + ((p.options.design || 'classic') === d.id ? ' on' : '')}>
                    <input type="radio" name="cv-design" value={d.id} checked={(p.options.design || 'classic') === d.id} onChange={() => { setOpt({ design: d.id }); }} onBlur={persist} />
                    <DesignPreview id={d.id} pal={data.palette} pal3={data.palette3} pal4={data.palette4} />
                    <span className="cv-design-name">{d.name}</span>
                    <span className="hint">{d.note}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="cv-opts">
              <label className="cv-check"><input type="checkbox" checked={p.options.voice} onChange={(e) => setOpt({ voice: e.target.checked })} /> English voiceover</label>
              <label className="cv-check"><input type="checkbox" checked={p.options.banner !== false} onChange={(e) => setOpt({ banner: e.target.checked })} /> Banner with your photo and logo</label>
              <label className="cv-check"><input type="checkbox" checked={p.options.music} onChange={(e) => setOpt({ music: e.target.checked })} /> Background music <span className="hint">(plays the first file in the data/music folder)</span></label>
            </div>
            <div className="cv-actions">
              <div>
                <h3 className="cv-h">Option 1: caption and pictures</h3>
                <p className="hint">One post with the chosen pictures (up to 10) and the caption above.</p>
                <button type="button" className="btn btn-secondary" disabled={!!busy || running || !used || !p.caption.trim()} onClick={() => publish('photos')}>{busy === 'photos' ? <><Spinner /> Publishing...</> : 'Post caption and pictures'}</button>
              </div>
              <div>
                <h3 className="cv-h">Option 2: video</h3>
                <p className="hint">A vertical video (1080 x 1920): big headline for every line, a picture, your banner, a man's voiceover, and a last screen with your contact details.</p>
                <button type="button" className="btn btn-primary" disabled={!!busy || running || !used} onClick={build}>{running ? <><Spinner /> {p.build.step || 'Making the video'}...</> : p.video ? 'Make the video again' : 'Make video'}</button>
              </div>
            </div>
            {p.video && (
              <div className="cv-video">
                <video src={p.video.url + '#t=0.6'} controls preload="metadata" playsInline aria-label="The finished video" />
                <div className="cv-video-info">
                  <strong>{Math.round(p.video.duration)} seconds</strong>
                  <span className="hint">{mb(p.video.size)}, {p.video.hasVoice ? 'with voiceover' : 'no voiceover'}, {p.video.scenes} scenes</span>
                  {p.video.skipped > 0 && <span className="hint">{p.video.skipped} chosen picture(s) could not be downloaded and were left out.</span>}
                  <a className="btn btn-secondary" href={`/api/carvideo/${p.id}/download`}>Download MP4</a>
                  <button type="button" className="btn btn-primary" disabled={!!busy || running || !p.caption.trim()} onClick={() => publish('reel')}>{busy === 'reel' ? <><Spinner /> Uploading the Reel...</> : 'Publish as Reel'}</button>
                </div>
              </div>
            )}
            {p.posts.length > 0 && (
              <ul className="cv-posts">{p.posts.map((x) => <li key={x.at}><Chip tone="ok">{x.kind === 'reel' ? 'Reel published' : 'Post published'}</Chip> <span className="hint">{ago(x.at)}</span> {x.url && <a href={x.url} target="_blank" rel="noreferrer">Open on Facebook <IconExternal size={13} /></a>}</li>)}</ul>
            )}
          </section>
        </>
      )}

      {data.projects.length > 0 && (
        <section className="card card-lg" aria-labelledby="cv-recent">
          <div className="card-head"><h2 id="cv-recent">Recent projects</h2></div>
          <ul className="cv-recent">
            {data.projects.map((x) => (
              <li key={x.id}><button type="button" className={'btn-link' + (p && p.id === x.id ? ' cv-open' : '')} onClick={() => open(x.id)}>{x.vehicle}</button> <span className="hint">{ago(x.updatedAt)}{x.hasVideo ? ', video made' : ''}{x.posted ? `, ${x.posted} posted` : ''}</span></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

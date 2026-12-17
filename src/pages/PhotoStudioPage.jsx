import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, Loading, Spinner } from '../components/Ui.jsx';
import PosterEditor from './PosterEditor.jsx';

const STYLES = [
  ['auto', 'Auto', 'Light cars on a dark showroom, dark and colourful cars on white. Recommended.'],
  ['white', 'White studio', 'Clean white studio with a soft shadow and floor reflection.'],
  ['dark', 'Dark showroom', 'Dark showroom with a spotlight and a glossy floor.'],
  ['brand', 'Brand colour', 'The colour of your logo as the background.'],
  ['clean', 'Clean only', 'Keeps your background. Fixes light, colour and sharpness only.'],
];
const RATIOS = [['4:5', 'Facebook post (4:5)'], ['16:9', 'Wide (16:9)'], ['1:1', 'Square (1:1)'], ['keep', 'Keep the original shape']];
const DEFAULT_BOX = { cx: 0.5, cy: 0.72, w: 0.2, h: 0.055, angle: 0 };
const COLOURS = [['grey', 'Soft grey', '#DCE0E4'], ['sky', 'Sky blue', '#D3E3F3'], ['beige', 'Warm beige', '#EADFCB'], ['mint', 'Mint', '#D4E8DF'], ['lavender', 'Lavender', '#E0DAF0'], ['peach', 'Peach', '#F2DBC9'],
  ['graphite', 'Graphite', '#3A3D44'], ['navy', 'Navy', '#1E3157'], ['wine', 'Wine', '#5A2230'], ['forest', 'Forest', '#1F4A3E']];
const STYLE_NAME = { white: 'White studio', dark: 'Dark showroom', brand: 'Brand colour', clean: 'Clean', ...Object.fromEntries(COLOURS.map(([id, n]) => [id, n])) };

// Drag the box over the number plate. Coordinates are fractions of the picture, so they match what the studio reads.
function PlateEditor({ pic, onApply, onNone, onClose, working }) {
  const start = (pic.studio && pic.studio.plate && pic.studio.plate.box) || DEFAULT_BOX;
  const [box, setBox] = useState(start);
  const found = !!(pic.studio && pic.studio.plate && pic.studio.plate.found);
  const wrap = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    const move = (e) => {
      const d = drag.current; if (!d || !wrap.current) return;
      const r = wrap.current.getBoundingClientRect(); const fx = (e.clientX - r.left) / r.width; const fy = (e.clientY - r.top) / r.height;
      if (d.mode === 'move') setBox((b) => ({ ...b, cx: Math.min(0.99, Math.max(0.01, d.bx + (fx - d.fx))), cy: Math.min(0.99, Math.max(0.01, d.by + (fy - d.fy))) }));
      else setBox((b) => { const w = Math.min(0.7, Math.max(0.03, Math.abs(fx - b.cx) * 2)); return { ...b, w, h: Math.min(0.4, Math.max(0.015, w / d.ratio)) }; });
    };
    const up = () => { drag.current = null; };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, []);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  function begin(e, mode) {
    e.preventDefault(); e.stopPropagation(); const r = wrap.current.getBoundingClientRect();
    drag.current = { mode, fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height, bx: box.cx, by: box.cy, ratio: box.w / box.h };
  }
  return (
    <div className="ps-modal" role="dialog" aria-modal="true" aria-label="Place the logo on the number plate">
      <div className="ps-dialog">
        <h3>Place the logo on the number plate</h3>
        <p className="hint">{found ? 'The box is where the number plate was found. Move or resize it so it covers the whole plate.' : 'No number plate was found automatically. Drag the box over the plate and resize it with the round handle.'}</p>
        <div className="ps-stage" ref={wrap}>
          <img src={pic.origUrl} alt="Your picture before editing" draggable={false} />
          <div className="ps-box" style={{ left: (box.cx * 100) + '%', top: (box.cy * 100) + '%', width: (box.w * 100) + '%', height: (box.h * 100) + '%', transform: `translate(-50%,-50%) rotate(${box.angle}deg)` }} onPointerDown={(e) => begin(e, 'move')} role="img" aria-label="Number plate box">
            <span className="ps-handle" onPointerDown={(e) => begin(e, 'size')} aria-label="Resize the box" />
          </div>
        </div>
        <label className="ps-angle">Tilt <input type="range" min="-30" max="30" step="0.5" value={box.angle} onChange={(e) => setBox({ ...box, angle: Number(e.target.value) })} aria-label="Tilt of the box" /> <span>{box.angle}&deg;</span></label>
        <div className="ps-actions">
          <button type="button" className="btn btn-primary" onClick={() => onApply(box)} disabled={working}>{working ? <><Spinner /> Working...</> : 'Apply and make again'}</button>
          <button type="button" className="btn btn-secondary" onClick={onNone} disabled={working}>Leave this plate as it is</button>
          <button type="button" className="btn-link" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

export default function PhotoStudioPage() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [st, setSt] = useState(null);
  const [opts, setOpts] = useState({ style: 'auto', ratio: '4:5', plate: true, watermark: false, glass: true });
  const [msg, setMsg] = useState(null);
  const [up, setUp] = useState(null);              // { i, n } while uploading
  const [work, setWork] = useState(null);          // { i, n } while making
  const [edit, setEdit] = useState(null);          // picture id whose plate box is open
  const [one, setOne] = useState('');
  const [poster, setPoster] = useState(null);     // picture id whose poster form is open
  const [drop, setDrop] = useState(false);
  const alive = useRef(true);
  const fileRef = useRef(null);

  useEffect(() => {
    alive.current = true;
    api.psList().then((d) => { if (!alive.current) return; setItems(d.items); if (d.prefs) setOpts({ style: d.prefs.style, ratio: d.prefs.ratio, plate: d.prefs.plate !== 'none', watermark: !!d.prefs.watermark, glass: d.prefs.glass !== false }); }).catch((e) => alive.current && setError(e.message));
    api.psStatus().then((s) => alive.current && setSt(s)).catch(() => {});
    return () => { alive.current = false; };
  }, []);
  const fail = (e) => setMsg({ tone: 'bad', text: e.message });
  const swap = (it) => setItems((cur) => cur.map((x) => (x.id === it.id ? it : x)));

  async function addFiles(list) {
    const files = Array.from(list || []).filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name)); if (!files.length) { setMsg({ tone: 'bad', text: 'Choose JPG, PNG or WEBP pictures.' }); return; }
    setMsg(null);
    for (let i = 0; i < files.length; i += 1) {
      setUp({ i: i + 1, n: files.length });
      try { const d = await api.psUpload(files[i]); setItems((cur) => [d.item, ...cur]); } catch (e) { fail(new Error(files[i].name + ': ' + e.message)); }
    }
    setUp(null); if (fileRef.current) fileRef.current.value = '';
  }
  const send = (id, extra) => api.psMake(id, { style: opts.style, ratio: opts.style === 'clean' && opts.ratio === '4:5' ? 'keep' : opts.ratio, plate: opts.plate ? 'auto' : 'none', watermark: opts.watermark, glass: opts.glass, ...extra });
  async function makeAll() {
    setMsg(null); const list = [...items].reverse();
    try {
      for (let i = 0; i < list.length; i += 1) { setWork({ i: i + 1, n: list.length }); const d = await send(list[i].id); swap(d.item); }
      setMsg({ tone: 'ok', text: 'Your pictures are ready. Look at each one. If the logo is in the wrong place on a number plate, press Move plate box. Then download the pictures you like.' });
    } catch (e) { fail(e); }
    setWork(null);
  }
  async function again(it, extra) {
    setOne(it.id); setMsg(null);
    try { const d = await send(it.id, extra); swap(d.item); setEdit(null); } catch (e) { fail(e); }
    setOne('');
  }
  async function remove(it) {
    if (!window.confirm('Delete this picture and its professional version?')) return;
    try { await api.psRemove(it.id); setItems((cur) => cur.filter((x) => x.id !== it.id)); } catch (e) { fail(e); }
  }

  const head = (
    <div className="page-head-text">
      <span className="page-eyebrow">WORKFLOW</span>
      <h1 className="page-title">Photo studio</h1>
      <p className="page-sub">Add pictures of your cars and make them look professional: better light and colour, your logo on the number plate, and the car on a studio background. Free, and it runs on your computer.</p>
    </div>
  );
  if (!items && error) return <>{head}<Alert tone="bad">{error}</Alert></>;
  if (!items) return <>{head}<Loading>Loading...</Loading></>;
  const editing = items.find((x) => x.id === edit);
  const running = st && st.running; const busy = !!work || !!up || !!one;
  return (
    <>
      {head}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {st && st.demo && <Alert tone="warn">Demo mode: pictures can be added, but they cannot be made professional. Run the dashboard with Docker.</Alert>}
      {st && !st.demo && !running && <Alert tone="warn">The <strong>photo studio</strong> container is not running. Without it only a basic light and colour fix is made: no cut-out, no studio background and no logo on the number plate. Start it with <code>docker compose up -d photo-studio</code> (see the README, "Photo studio").</Alert>}
      {st && running && !st.rembg && <Alert tone="warn">The studio is running, but the cut-out tool <strong>rembg</strong> is not installed in it, so a basic cut-out is used and edges can be rough. Rebuild the container with internet access (see the README).</Alert>}
      {st && !st.hasLogo && opts.plate && <Alert tone="info">To put your logo on the number plate, upload it first: <a href="#/car-video">Car video</a> &gt; Banner and last screen.</Alert>}

      <section className="card card-lg ps" aria-labelledby="ps-add">
        <div className="card-head"><h2 id="ps-add">1. Add your pictures</h2><span className="hint">JPG, PNG or WEBP, up to 15 MB each. Clear outside pictures of the whole car work best.</span></div>
        <div className={'ps-drop' + (drop ? ' on' : '')} onDragOver={(e) => { e.preventDefault(); setDrop(true); }} onDragLeave={() => setDrop(false)} onDrop={(e) => { e.preventDefault(); setDrop(false); addFiles(e.dataTransfer.files); }}>
          <input ref={fileRef} className="input" type="file" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={(e) => addFiles(e.target.files)} disabled={!!up} aria-label="Add your car pictures" />
          <span className="hint">{up ? <><Spinner /> Uploading {up.i} of {up.n}...</> : 'Choose several pictures at once, or drop them here.'}</span>
        </div>
      </section>

      <section className="card card-lg ps" aria-labelledby="ps-look">
        <div className="card-head"><h2 id="ps-look">2. Choose the look</h2></div>
        <fieldset className="ps-styles"><legend>Style</legend>
          {STYLES.map(([id, name, hint]) => (
            <label key={id} className={'ps-style' + (opts.style === id ? ' on' : '')}><input type="radio" name="ps-style" checked={opts.style === id} onChange={() => setOpts({ ...opts, style: id })} /><strong>{name}</strong><span>{hint}</span></label>
          ))}
        </fieldset>
        <fieldset className="pe-box"><legend>More backgrounds (light and decent, or dark)</legend>
          <div className="pe-sw">{COLOURS.map(([id, name, c]) => <button type="button" key={id} className={'pe-swatch' + (opts.style === id ? ' on' : '')} style={{ background: c }} onClick={() => setOpts({ ...opts, style: id })} aria-label={name} aria-pressed={opts.style === id} title={name} />)}</div>
          <p className="hint">{STYLE_NAME[opts.style] ? 'Chosen: ' + STYLE_NAME[opts.style] : 'Pick a colour, or use one of the styles above.'}</p>
        </fieldset>
        <div className="ps-row">
          <label className="field"><span className="label">Shape</span>
            <select className="input" value={opts.ratio} onChange={(e) => setOpts({ ...opts, ratio: e.target.value })} aria-label="Picture shape">{RATIOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
          </label>
          <label className="ps-check"><input type="checkbox" checked={opts.plate} onChange={(e) => setOpts({ ...opts, plate: e.target.checked })} /> Put my logo on the number plate</label>
          <label className="ps-check"><input type="checkbox" checked={opts.glass} onChange={(e) => setOpts({ ...opts, glass: e.target.checked })} /> Make the windows dark glass (hides the old background seen through them)</label>
          <label className="ps-check"><input type="checkbox" checked={opts.watermark} onChange={(e) => setOpts({ ...opts, watermark: e.target.checked })} /> Add my small logo in the corner</label>
        </div>
        <div className="cv-actions">
          <button type="button" className="btn btn-primary" onClick={makeAll} disabled={busy || items.length === 0}>{work ? <><Spinner /> Picture {work.i} of {work.n}...</> : 'Make all pictures professional'}</button>
          {items.length === 0 && <span className="hint">Add pictures first.</span>}
          {work && <span className="hint">The first picture can take a minute while the studio starts.</span>}
        </div>
      </section>

      <section className="card card-lg ps" aria-labelledby="ps-res">
        <div className="card-head"><h2 id="ps-res">3. Your pictures</h2><span className="hint">{items.length} {items.length === 1 ? 'picture' : 'pictures'}. Your originals are never changed.</span></div>
        {items.length === 0 && <div className="empty-dashed">No pictures yet. Add some above.</div>}
        <ul className="ps-list">
          {items.map((x) => (
            <li key={x.id}>
              <div className="ps-pair">
                <figure><img src={x.origUrl} alt={'Before: ' + x.name} loading="lazy" /><figcaption>Before</figcaption></figure>
                {x.poster && <figure><img src={x.poster.url} alt={'Poster: ' + x.name} loading="lazy" /><figcaption>Poster</figcaption></figure>}
                <figure>{x.result ? <img src={x.result.url} alt={'After: ' + x.name} loading="lazy" /> : <div className="ps-none">{one === x.id ? <Spinner /> : 'Not made yet'}</div>}<figcaption>After</figcaption></figure>
              </div>
              <div className="ps-meta">
                <strong className="ps-name">{x.name}</strong>
                {x.result && (
                  <div className="ps-chips">
                    <Chip tone="ok">{STYLE_NAME[x.result.style] || 'Professional'}</Chip>
                    {x.result.plate && x.result.plate.found ? <Chip tone={x.result.plate.by === 'you' || (x.result.plate.score || 0) >= 0.6 ? 'ok' : 'warn'}>{x.result.plate.by === 'you' ? 'Plate: your box' : 'Plate covered'}</Chip> : <Chip tone="info">No plate covered</Chip>}
                    {x.result.engine === 'basic' && <Chip tone="warn">Basic cut-out</Chip>}
                    {x.result.via === 'basic' && <Chip tone="warn">Basic fix only</Chip>}
                  </div>
                )}
                {x.result && x.result.notes.map((n, i) => <p key={i} className="hint">{n}</p>)}
                <div className="ps-buttons">
                  {x.result ? <a className="btn btn-primary" href={x.result.downloadUrl}>Download</a> : <button type="button" className="btn btn-primary" onClick={() => again(x)} disabled={busy}>{one === x.id ? <><Spinner /> Working...</> : 'Make professional'}</button>}
                  <button type="button" className="btn btn-secondary" onClick={() => setPoster(x.id)} disabled={busy}>{x.poster ? 'Edit poster' : 'Make poster'}</button>
                  {x.result && <button type="button" className="btn btn-secondary" onClick={() => setEdit(x.id)} disabled={busy}>Move plate box</button>}
                  {x.result && <button type="button" className="btn-link" onClick={() => again(x)} disabled={busy}>{one === x.id ? 'Working...' : 'Make again'}</button>}
                  <button type="button" className="btn-link" onClick={() => remove(x)} disabled={busy}>Delete</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
      {poster && items.find((x) => x.id === poster) && <PosterEditor pic={items.find((x) => x.id === poster)} onClose={() => setPoster(null)} onDone={swap} />}
      {editing && <PlateEditor pic={{ origUrl: editing.origUrl, studio: editing.result }} working={one === editing.id} onClose={() => setEdit(null)} onApply={(box) => again(editing, { plate: 'auto', box })} onNone={() => again(editing, { plate: 'none' })} />}
    </>
  );
}

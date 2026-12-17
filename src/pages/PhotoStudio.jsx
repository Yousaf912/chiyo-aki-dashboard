import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, Spinner } from '../components/Ui.jsx';

const STYLES = [
  ['auto', 'Auto', 'Light cars on a dark showroom, dark and colourful cars on white. Recommended.'],
  ['white', 'White studio', 'Clean white studio with a soft shadow and floor reflection.'],
  ['dark', 'Dark showroom', 'Dark showroom with a spotlight and a glossy floor.'],
  ['brand', 'Brand colour', 'The colour of your logo as the background.'],
  ['clean', 'Clean only', 'Keeps your background. Fixes light, colour and sharpness only.'],
];
const RATIOS = [['4:5', 'Facebook post (4:5)'], ['16:9', 'Wide (16:9)'], ['1:1', 'Square (1:1)'], ['keep', 'Keep the original shape']];
const DEFAULT_BOX = { cx: 0.5, cy: 0.72, w: 0.2, h: 0.055, angle: 0 };
const STYLE_NAME = { white: 'White studio', dark: 'Dark showroom', brand: 'Brand colour', clean: 'Clean' };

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

export default function PhotoStudio({ p, set, setMsg, fail, persist }) {
  const [st, setSt] = useState(null);
  const [opts, setOpts] = useState({ style: 'auto', ratio: '4:5', plate: true, watermark: false });
  const [work, setWork] = useState(null);          // { i, n } while pictures are being made
  const [edit, setEdit] = useState(null);          // picture id whose plate box is open
  const [one, setOne] = useState('');
  const own = p.pictures.filter((x) => x.own);

  useEffect(() => { api.cvStudioStatus().then(setSt).catch(() => setSt(null)); }, []);
  useEffect(() => {
    const pr = p.studioPrefs; if (pr) setOpts({ style: pr.style, ratio: pr.ratio, plate: pr.plate !== 'none', watermark: !!pr.watermark });
  }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = (picId, extra) => api.cvStudio(p.id, { picId, style: opts.style, ratio: opts.style === 'clean' && opts.ratio === '4:5' ? 'keep' : opts.ratio, plate: opts.plate ? 'auto' : 'none', watermark: opts.watermark, ...extra });

  async function makeAll() {
    setMsg(null); await persist();
    let last = null;
    try {
      for (let i = 0; i < own.length; i += 1) { setWork({ i: i + 1, n: own.length }); last = await send(own[i].id); set({ pictures: last.project.pictures, studioPrefs: last.project.studioPrefs }); }
      setMsg({ tone: 'ok', text: 'Your pictures are ready. Look at each one, move the plate box if the logo is in the wrong place, and choose Original or Professional for each.' });
    } catch (e) { fail(e); }
    setWork(null);
  }
  async function again(pic, extra) {
    setOne(pic.id); setMsg(null);
    try { const d = await send(pic.id, extra); set({ pictures: d.project.pictures, studioPrefs: d.project.studioPrefs }); setEdit(null); } catch (e) { fail(e); }
    setOne('');
  }
  async function use(pic, variant) {
    try { const d = await api.cvStudioUse(p.id, { picId: pic.id, variant }); set({ pictures: d.project.pictures }); } catch (e) { fail(e); }
  }

  const editing = own.find((x) => x.id === edit);
  const running = st && st.running;
  return (
    <section className="card card-lg ps" aria-labelledby="cv-studio">
      <div className="card-head"><h2 id="cv-studio">Make my pictures professional</h2><span className="hint">Free. Works on your own pictures. Your originals are never changed.</span></div>
      {st && !running && <Alert tone="warn">The <strong>photo studio</strong> is not running. Without it only a basic light and colour fix is made, with no cut-out, no studio background and no logo on the number plate. Start it with <code>docker compose up -d photo-studio</code> (see the README).</Alert>}
      {st && running && !st.rembg && <Alert tone="warn">The studio is running, but the cut-out tool <strong>rembg</strong> is not installed in it, so a basic cut-out is used and edges can be rough. Rebuild the container with internet access (see the README).</Alert>}
      {st && !st.hasLogo && opts.plate && <Alert tone="info">Upload your logo under <strong>Banner and last screen</strong> to put it on the number plate.</Alert>}

      <fieldset className="ps-styles"><legend>Style</legend>
        {STYLES.map(([id, name, hint]) => (
          <label key={id} className={'ps-style' + (opts.style === id ? ' on' : '')}><input type="radio" name="ps-style" checked={opts.style === id} onChange={() => setOpts({ ...opts, style: id })} /><strong>{name}</strong><span>{hint}</span></label>
        ))}
      </fieldset>
      <div className="ps-row">
        <label className="field"><span className="label">Shape</span>
          <select className="input" value={opts.ratio} onChange={(e) => setOpts({ ...opts, ratio: e.target.value })} aria-label="Picture shape">{RATIOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        </label>
        <label className="ps-check"><input type="checkbox" checked={opts.plate} onChange={(e) => setOpts({ ...opts, plate: e.target.checked })} /> Put my logo on the number plate</label>
        <label className="ps-check"><input type="checkbox" checked={opts.watermark} onChange={(e) => setOpts({ ...opts, watermark: e.target.checked })} /> Add my small logo in the corner</label>
      </div>
      <div className="cv-actions">
        <button type="button" className="btn btn-primary" onClick={makeAll} disabled={!!work || own.length === 0}>{work ? <><Spinner /> Picture {work.i} of {work.n}...</> : 'Make my pictures professional'}</button>
        {own.length === 0 && <span className="hint">Upload your own pictures above first.</span>}
        {work && <span className="hint">The first picture can take a minute while the studio starts.</span>}
      </div>

      {own.some((x) => x.studio) && (
        <ul className="ps-list">
          {own.filter((x) => x.studio).map((x) => (
            <li key={x.id}>
              <div className="ps-pair">
                <figure><img src={x.origUrl} alt={'Before: ' + x.title} loading="lazy" /><figcaption>Before</figcaption></figure>
                <figure><img src={x.studio.studioUrl} alt={'After: ' + x.title} loading="lazy" /><figcaption>After</figcaption></figure>
              </div>
              <div className="ps-meta">
                <div className="ps-chips">
                  <Chip tone="ok">{STYLE_NAME[x.studio.style] || 'Professional'}</Chip>
                  {x.studio.plate && x.studio.plate.found ? <Chip tone={x.studio.plate.by === 'you' || (x.studio.plate.score || 0) >= 0.6 ? 'ok' : 'warn'}>{x.studio.plate.by === 'you' ? 'Plate: your box' : 'Plate covered'}</Chip> : <Chip tone="info">No plate covered</Chip>}
                  {x.studio.engine === 'basic' && <Chip tone="warn">Basic cut-out</Chip>}
                  {x.studio.via === 'basic' && <Chip tone="warn">Basic fix only</Chip>}
                </div>
                {x.studio.notes.map((n, i) => <p key={i} className="hint">{n}</p>)}
                <div className="ps-buttons">
                  <button type="button" className={'btn ' + (x.variant === 'studio' ? 'btn-primary' : 'btn-secondary')} onClick={() => use(x, 'studio')} aria-pressed={x.variant === 'studio'}>Use professional</button>
                  <button type="button" className={'btn ' + (x.variant === 'original' ? 'btn-primary' : 'btn-secondary')} onClick={() => use(x, 'original')} aria-pressed={x.variant === 'original'}>Use original</button>
                  <button type="button" className="btn btn-secondary" onClick={() => setEdit(x.id)} disabled={!!one || !!work}>Move plate box</button>
                  <button type="button" className="btn-link" onClick={() => again(x)} disabled={!!one || !!work}>{one === x.id ? 'Working...' : 'Make again'}</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && <PlateEditor pic={editing} working={one === editing.id} onClose={() => setEdit(null)} onApply={(box) => again(editing, { plate: 'auto', box })} onNone={() => again(editing, { plate: 'none' })} />}
    </section>
  );
}

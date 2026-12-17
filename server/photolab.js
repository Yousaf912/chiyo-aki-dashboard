// Photo studio menu: you add pictures of your cars, the free studio container makes them look professional
// (light and colour fixed, your logo on the number plate, car on a studio background), and you download the results.
// Pictures and results stay in the data folder on this computer.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');
const { PhotoStudio, cleanOptions } = require('./photostudio');
const posterLib = require('./poster');
const BUILTIN_DIR = path.join(__dirname, 'assets', 'backgrounds');
let BUILTIN = []; try { BUILTIN = JSON.parse(fs.readFileSync(path.join(BUILTIN_DIR, 'index.json'), 'utf8')); } catch { /* none shipped */ }

const EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const MAX_IMG = 15 * 1024 * 1024;
const MAX_ITEMS = 60;
const now = () => new Date().toISOString();
const fail = (status, message) => Object.assign(new Error(message), { status });
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

class PhotoLab {
  constructor(brand, studio) {
    this.brand = brand; this.studio = studio || new PhotoStudio(); this.demo = config.demo;
    this.root = path.join(config.dataDir, 'photostudio'); this.file = path.join(config.dataDir, 'photostudio.json');
    this.data = { items: [], prefs: null, backgrounds: [] };
    try { const v = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (v && Array.isArray(v.items)) this.data = { items: v.items, prefs: v.prefs || null, backgrounds: Array.isArray(v.backgrounds) ? v.backgrounds : [] }; } catch { /* first start */ }
  }
  save() { try { fs.mkdirSync(config.dataDir, { recursive: true }); const t = this.file + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.data)); fs.renameSync(t, this.file); } catch (e) { console.error('Could not save photo studio list', e.message); } }
  dir(it) { return path.join(this.root, it.id); }
  find(id) { const it = this.data.items.find((x) => x.id === id); if (!it) throw fail(404, 'That picture is no longer here.'); return it; }
  view(it) {
    const base = `/api/photostudio/${it.id}/img`; const r = it.result;
    return {
      poster: it.poster ? { url: `${base}?v=poster&t=${it.poster.at}`, downloadUrl: `${base}?v=poster&download=1`, at: it.poster.at, spec: it.poster.spec, bg: it.poster.spec.bg, notes: it.poster.notes || [] } : null,
      id: it.id, name: it.name, createdAt: it.createdAt, updatedAt: it.updatedAt, origUrl: `${base}?v=original`,
      result: r ? { style: r.style, requested: r.requested, ratio: r.ratio, notes: r.notes || [], plate: r.plate || { found: false }, via: r.via, engine: r.engine || '', at: r.at, url: `${base}?v=studio&t=${r.at}`, downloadUrl: `${base}?v=studio&download=1` } : null,
    };
  }
  list() { return { ok: true, items: [...this.data.items].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map((x) => this.view(x)), prefs: this.data.prefs, demo: this.demo }; }
  async status() {
    const h = await this.studio.health();
    return { ok: true, running: h.running, rembg: h.rembg, hasLogo: !!this.brand.imageFile('logo'), demo: this.demo };
  }

  upload(req, name) {
    const ext = path.extname(String(name || '')).toLowerCase();
    if (!EXT[ext]) return Promise.reject(fail(400, 'Use a JPG, PNG or WEBP picture.'));
    if (this.data.items.length >= MAX_ITEMS) return Promise.reject(fail(400, `You can keep up to ${MAX_ITEMS} pictures here. Delete some first.`));
    if (Number(req.headers['content-length'] || 0) > MAX_IMG) return Promise.reject(fail(413, 'The picture is over 15 MB.'));
    return new Promise((resolve, reject) => {
      const chunks = []; let size = 0; let big = false;
      req.on('data', (c) => { size += c.length; if (size > MAX_IMG) { big = true; req.destroy(); } else chunks.push(c); });
      req.on('error', () => reject(fail(400, 'The upload was interrupted. Try again.')));
      req.on('close', () => { if (big) reject(fail(413, 'The picture is over 15 MB.')); });
      req.on('end', () => {
        const b = Buffer.concat(chunks);
        const real = b.slice(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? '.jpg' : b.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? '.png' : b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' ? '.webp' : '';
        if (!real) return reject(fail(400, 'That file is not a real JPG, PNG or WEBP picture.'));
        try {
          const it = { id: crypto.randomBytes(6).toString('hex'), name: clean(path.basename(String(name), ext), 60) || 'Picture', orig: 'original' + real, result: null, createdAt: now(), updatedAt: now() };
          fs.mkdirSync(this.dir(it), { recursive: true }); fs.writeFileSync(path.join(this.dir(it), it.orig), b);
          this.data.items.push(it); this.save(); resolve({ ok: true, item: this.view(it) });
        } catch { reject(fail(500, 'Could not save the picture.')); }
      });
    });
  }

  async make(id, b) {
    const it = this.find(id);
    if (this.demo) throw fail(400, 'Making pictures professional is not available in demo mode. Run the dashboard with Docker.');
    const o = cleanOptions(b || {});
    const notes = [];
    const logoFile = this.brand.imageFile('logo');
    if (o.plate !== 'none' && !logoFile) { o.plate = 'none'; delete o.box; notes.push('Your logo is not uploaded yet, so the number plate was left as it is. Upload it in Car video > Banner and last screen.'); }
    if (o.plate !== 'none' && !o.box && it.result && it.result.plate && it.result.plate.by === 'you' && it.result.plate.box) o.box = it.result.plate.box;   // keep the box the person drew
    o.accent = this.brand.palette().accent;
    const src = path.join(this.dir(it), it.orig);
    if (!fs.existsSync(src)) throw fail(404, 'The original picture file is missing.');
    const file = 'result.jpg'; const out = path.join(this.dir(it), file);
    const needLogo = !!logoFile && (o.plate !== 'none' || o.watermark);
    let res, via = 'studio';
    try { res = await this.studio.process(fs.readFileSync(src), needLogo ? fs.readFileSync(logoFile) : null, o); }
    catch (e) {
      if (!e.unreachable) throw fail(e.status || 502, e.message);
      try { res = { buffer: await this.studio.basic(src, out, o.ratio), info: { style: 'clean', engine: '', plate: { found: false }, notes: [] } }; via = 'basic'; }
      catch (e2) { throw fail(502, 'The photo studio is not running and the basic fix failed too: ' + e2.message); }
      notes.push(o.style === 'clean' && o.plate === 'none' ? 'The photo studio container is not running, so a basic light and colour fix was made.' : 'The photo studio container is not running, so only a basic light and colour fix was made: no cut-out, no studio background and no logo on the number plate. Start the container (see the README) and try again.');
    }
    fs.writeFileSync(out, res.buffer);
    const info = res.info || {};
    it.result = { file, style: String(info.style || o.style), requested: o.style, ratio: o.ratio, notes: [...notes, ...(Array.isArray(info.notes) ? info.notes.slice(0, 5).map((n) => clean(n, 240)) : [])], plate: info.plate && typeof info.plate === 'object' ? info.plate : { found: false }, via, engine: clean(info.engine, 20), at: Date.now() };
    this.data.prefs = { ...(this.data.prefs || {}), style: o.style, ratio: o.ratio, plate: o.plate, watermark: o.watermark, glass: o.glass };
    it.updatedAt = now(); this.save();
    return { ok: true, item: this.view(it) };
  }

  // ---- background photos for posters (city, mountains, showroom ...): you add them once, then pick one for any poster
  bgDir() { return path.join(this.root, 'backgrounds'); }
  bgView(b) { return { id: b.id, name: b.name, floor: b.floor, builtin: !!b.cat, cat: b.cat || 'My pictures', url: `/api/photostudio/backgrounds/${b.id}/img` }; }
  allBackgrounds() { return [...BUILTIN, ...this.data.backgrounds].map((b) => this.bgView(b)); }
  backgrounds() { return { ok: true, backgrounds: this.allBackgrounds() }; }
  uploadBackground(req, name) {
    const ext = path.extname(String(name || '')).toLowerCase();
    if (!EXT[ext]) return Promise.reject(fail(400, 'Use a JPG, PNG or WEBP picture.'));
    if (this.data.backgrounds.length >= 30) return Promise.reject(fail(400, 'You can keep up to 30 backgrounds. Delete some first.'));
    if (Number(req.headers['content-length'] || 0) > MAX_IMG) return Promise.reject(fail(413, 'The picture is over 15 MB.'));
    return new Promise((resolve, reject) => {
      const chunks = []; let size = 0; let big = false;
      req.on('data', (c) => { size += c.length; if (size > MAX_IMG) { big = true; req.destroy(); } else chunks.push(c); });
      req.on('error', () => reject(fail(400, 'The upload was interrupted. Try again.')));
      req.on('close', () => { if (big) reject(fail(413, 'The picture is over 15 MB.')); });
      req.on('end', () => {
        const b = Buffer.concat(chunks);
        const real = b.slice(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? '.jpg' : b.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? '.png' : b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' ? '.webp' : '';
        if (!real) return reject(fail(400, 'That file is not a real JPG, PNG or WEBP picture.'));
        try {
          const bg = { id: crypto.randomBytes(4).toString('hex'), name: clean(path.basename(String(name), ext), 40) || 'Background', file: '', floor: 0.72 };
          bg.file = bg.id + real; fs.mkdirSync(this.bgDir(), { recursive: true }); fs.writeFileSync(path.join(this.bgDir(), bg.file), b);
          this.data.backgrounds.push(bg); this.save(); resolve({ ok: true, background: this.bgView(bg), backgrounds: this.allBackgrounds() });
        } catch { reject(fail(500, 'Could not save the picture.')); }
      });
    });
  }
  findBg(id) { const b = this.data.backgrounds.find((x) => x.id === id); if (!b) throw fail(404, 'That background is no longer here.'); return b; }
  builtinBg(id) { return BUILTIN.find((x) => x.id === id) || null; }
  streamBackground(id, res) {
    const bi = this.builtinBg(id); let b = bi;
    if (!b) { try { b = this.findBg(id); } catch { res.writeHead(404); return res.end(); } }
    const f = path.join(bi ? BUILTIN_DIR : this.bgDir(), b.file); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': EXT[path.extname(f).toLowerCase()] || 'image/jpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }); fs.createReadStream(f).pipe(res);
  }
  updateBackground(id, b) {
    if (this.builtinBg(id)) throw fail(400, 'The ready-made backgrounds cannot be changed.');
    const bg = this.findBg(id);
    if (b && b.floor !== undefined) bg.floor = Math.min(0.86, Math.max(0.55, Number(b.floor) || 0.72));
    if (b && typeof b.name === 'string' && clean(b.name, 40)) bg.name = clean(b.name, 40);
    this.save(); return { ok: true, backgrounds: this.allBackgrounds() };
  }
  removeBackground(id) { if (this.builtinBg(id)) throw fail(400, 'The ready-made backgrounds cannot be deleted.'); const bg = this.findBg(id); this.data.backgrounds = this.data.backgrounds.filter((x) => x !== bg); fs.rmSync(path.join(this.bgDir(), bg.file), { force: true }); this.save(); return { ok: true, backgrounds: this.allBackgrounds() }; }

  // Defaults for the poster form: the brand module (company, phone, tagline), the last poster, and the pictures' own texts
  posterInfo() {
    const b = this.brand.get(); const last = (this.data.prefs && this.data.prefs.poster) || {};
    return { ok: true, icons: posterLib.ICON_LIST, backgrounds: posterLib.BACKGROUNDS, photos: this.allBackgrounds(), designs: posterLib.DESIGNS, accent: this.brand.palette().accent, hasLogo: !!this.brand.imageFile('logo'),
      defaults: { company: b.companyName || '', tagline: b.tagline || '', phones: b.phone ? [b.phone] : [], websites: [], badge1: 'Available in', badge2: 'Stock', bg: 'white', design: 'classic', ...last } };
  }
  async poster(id, body) {
    const it = this.find(id);
    if (this.demo) throw fail(400, 'Posters are not available in demo mode. Run the dashboard with Docker.');
    const accent = '#' + String(this.brand.palette().accent).replace('#', '');
    const spec = posterLib.cleanSpec(body, accent);
    if (!spec.model && !spec.make) throw fail(400, 'Type the car name first (for example Toyota and Yaris Cross).');
    const src = path.join(this.dir(it), it.orig);
    if (!fs.existsSync(src)) throw fail(404, 'The original picture file is missing.');
    const logoFile = this.brand.imageFile('logo');
    let photo = null; const extra = {};
    if (spec.design === 'classic' && /^photo:/.test(spec.bg)) {
      const id = spec.bg.slice(6); const bi = this.builtinBg(id); const bg = bi || this.data.backgrounds.find((x) => x.id === id);
      const f = bg && path.join(bi ? BUILTIN_DIR : this.bgDir(), bg.file);
      if (!bg || !fs.existsSync(f)) throw fail(404, 'That background picture is no longer here. Choose another one.');
      photo = fs.readFileSync(f); extra.floor = bg.floor;
      if (bi) for (const k of ['fx', 'size', 'refl', 'zoom', 'gy']) if (bi[k] !== undefined) extra[k] = bi[k];
    }
    const o = { style: photo ? 'photo' : spec.bg, ...extra, ratio: 'poster', plate: logoFile ? 'auto' : 'none', glass: !(body && body.glass === false), accent };
    if (o.plate !== 'none' && it.result && it.result.plate && it.result.plate.by === 'you' && it.result.plate.box) o.box = it.result.plate.box;
    const icons = [];
    for (const f of spec.features) icons.push(await posterLib.iconPng(f.icon, accent).catch(() => null));
    let res;
    try { res = await this.studio.poster(fs.readFileSync(src), logoFile ? fs.readFileSync(logoFile) : null, o, spec, icons, photo, spec.design === 'classic' ? null : spec.design); }
    catch (e) { throw fail(e.status || (e.unreachable ? 503 : 502), e.message); }
    fs.writeFileSync(path.join(this.dir(it), 'poster.jpg'), res.buffer);
    const info = res.info || {};
    it.poster = { file: 'poster.jpg', at: now(), spec, notes: (Array.isArray(info.notes) ? info.notes.slice(0, 4).map((n) => clean(n, 240)) : []) };
    this.data.prefs = { ...(this.data.prefs || {}), poster: { company: spec.company, tagline: spec.tagline, phones: spec.phones, websites: spec.websites, badge1: spec.badge1, badge2: spec.badge2, bg: spec.bg, design: spec.design, makeAccent: spec.makeAccent } };
    it.updatedAt = now(); this.save();
    return { ok: true, item: this.view(it) };
  }

  stream(id, variant, download, res) {
    let it; try { it = this.find(id); } catch { res.writeHead(404); return res.end(); }
    const usePoster = variant === 'poster' && it.poster && it.poster.file;
    const useStudio = !usePoster && variant === 'studio' && it.result && it.result.file;
    const f = path.join(this.dir(it), usePoster ? it.poster.file : useStudio ? it.result.file : it.orig);
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    const head = { 'Content-Type': EXT[path.extname(f).toLowerCase()] || 'image/jpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' };
    if (download) { const nm = it.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 50) || 'car'; head['Content-Disposition'] = `attachment; filename="${nm}${usePoster ? '-poster' : useStudio ? '-professional' : ''}${path.extname(f)}"`; delete head['Cache-Control']; }
    res.writeHead(200, head); fs.createReadStream(f).pipe(res);
  }
  remove(id) { const it = this.find(id); this.data.items = this.data.items.filter((x) => x !== it); fs.rmSync(this.dir(it), { recursive: true, force: true }); this.save(); return { ok: true }; }
}
module.exports = { PhotoLab };

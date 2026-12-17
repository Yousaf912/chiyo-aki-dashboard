// Banner details used in every car video: company logo, your photo, names and contact line, and the last-screen text.
// Everything stays in the data folder on this computer.
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { accentFromLogo, makePalette, makeComplementPalette, makeDarkPalette } = require('./palette');

const EXT = { '.png': 1, '.jpg': 1, '.jpeg': 1, '.webp': 1 };
const MAX = 5 * 1024 * 1024;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const fail = (status, message) => Object.assign(new Error(message), { status });

class Brand {
  constructor(settings) {
    this.settings = settings;
    this.dir = path.join(config.dataDir, 'brand');
    this.file = path.join(config.dataDir, 'brand.json');
    this.data = {};
    try { const v = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (v && typeof v === 'object') this.data = v; } catch { /* first start */ }
  }
  save() { fs.mkdirSync(config.dataDir, { recursive: true }); const t = this.file + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.data)); fs.renameSync(t, this.file); }
  imageFile(kind) { try { return fs.readdirSync(this.dir).map((n) => path.join(this.dir, n)).find((f) => path.basename(f).startsWith(kind + '.') && EXT[path.extname(f).toLowerCase()]) || ''; } catch { return ''; } }
  get() {
    const r = this.settings.repost(); const d = this.data;
    const trust = Array.isArray(d.trust) ? d.trust.map((x) => clean(x, 40)).filter(Boolean).slice(0, 3) : [];
    return {
      companyName: d.companyName !== undefined ? d.companyName : (r.pageName || ''), personName: d.personName || '', role: d.role || '', email: d.email || '',
      phone: d.phone !== undefined ? d.phone : (r.phone || ''), tagline: d.tagline || '', ctaHeadline: d.ctaHeadline || 'WANT ONE?', trust, banner: d.banner !== false, color: /^#[0-9a-f]{6}$/i.test(d.color || '') ? d.color.toUpperCase() : '',
    };
  }
  palette() { const b = this.get(); const hasLogo = !!this.imageFile('logo'); return makePalette(b.color || (hasLogo ? this.data.logoColor : '') || ''); }
  palette3() { return makeComplementPalette(this.palette().accent); }
  palette4() { return makeDarkPalette(this.palette().accent); }
  view() { const b = this.get(); const v = this.data.v || 0; return { ok: true, brand: { ...b, hasLogo: !!this.imageFile('logo'), hasPhoto: !!this.imageFile('photo'), v, palette: this.palette(), colorFromLogo: !b.color && !!this.data.logoColor } }; }
  update(b) {
    const d = this.data; const s = (k, n) => { if (typeof b[k] === 'string') d[k] = clean(b[k], n); };
    s('companyName', 40); s('personName', 40); s('role', 50); s('email', 60); s('tagline', 60); s('ctaHeadline', 24);
    if (typeof b.phone === 'string') { const t = b.phone.trim(); if (t && !/^[+\d][\d\s().-]{5,28}$/.test(t)) throw fail(400, 'The phone number looks wrong. Use digits, for example +92 341 2631056.'); d.phone = t; }
    if (Array.isArray(b.trust)) d.trust = b.trust.slice(0, 3).map((x) => clean(x, 40)).filter(Boolean);
    if (typeof b.banner === 'boolean') d.banner = b.banner;
    if (typeof b.color === 'string') { const c = b.color.trim(); if (c && !/^#[0-9a-f]{6}$/i.test(c)) throw fail(400, 'The colour must look like #F26A21.'); d.color = c; }
    if (d.ctaHeadline === '') delete d.ctaHeadline;
    this.settings.setPostPrefs({ phone: this.get().phone, pageName: this.get().companyName.replace(/[^\p{L}\p{N} .&'-]/gu, '') });
    d.v = (d.v || 0) + 1; this.save(); return this.view();
  }
  upload(kind, req, name) {
    if (!['logo', 'photo'].includes(kind)) return Promise.reject(fail(404, 'Not found.'));
    const ext = path.extname(String(name || '')).toLowerCase();
    if (!EXT[ext]) return Promise.reject(fail(400, 'Use a PNG, JPG or WEBP picture.'));
    if (Number(req.headers['content-length'] || 0) > MAX) return Promise.reject(fail(413, 'The picture is over 5 MB.'));
    return new Promise((resolve, reject) => {
      const chunks = []; let size = 0; let big = false;
      req.on('data', (c) => { size += c.length; if (size > MAX) { big = true; req.destroy(); } else chunks.push(c); });
      req.on('error', () => reject(fail(400, 'The upload failed.')));
      req.on('close', () => { if (big) reject(fail(413, 'The picture is over 5 MB.')); });
      req.on('end', () => {
        const b = Buffer.concat(chunks);
        const ok = b.slice(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) || b.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) || (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP');
        if (!ok) return reject(fail(400, 'That file is not a real PNG, JPG or WEBP picture.'));
        const real = b[0] === 0xff ? '.jpg' : b[0] === 0x89 ? '.png' : '.webp';
        try { fs.mkdirSync(this.dir, { recursive: true }); this.removeFile(kind); fs.writeFileSync(path.join(this.dir, kind + real), b); if (kind === 'logo') this.data.logoColor = accentFromLogo(path.join(this.dir, kind + real)); this.data.v = (this.data.v || 0) + 1; this.save(); resolve(this.view()); } catch (e) { reject(fail(500, 'Could not save the picture.')); }
      });
    });
  }
  removeFile(kind) { const f = this.imageFile(kind); if (f) try { fs.unlinkSync(f); } catch { /* gone */ } }
  remove(kind) { if (!['logo', 'photo'].includes(kind)) throw fail(404, 'Not found.'); this.removeFile(kind); if (kind === 'logo') delete this.data.logoColor; this.data.v = (this.data.v || 0) + 1; this.save(); return this.view(); }
  stream(kind, res) {
    const f = ['logo', 'photo'].includes(kind) ? this.imageFile(kind) : '';
    if (!f) { res.writeHead(404); return res.end(); }
    const ext = path.extname(f).toLowerCase(); res.writeHead(200, { 'Content-Type': ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(f).pipe(res);
  }
  // Values handed to the video maker (absolute file paths stay on this server).
  forVideo(fallbackTrust) {
    const b = this.get(); const t = b.trust.length ? b.trust : (fallbackTrust || []).slice(0, 3);
    return { companyName: b.companyName, personName: b.personName, role: b.role, email: b.email, phone: b.phone, tagline: b.tagline, ctaHeadline: b.ctaHeadline, trust: t, logo: this.imageFile('logo'), photo: this.imageFile('photo'), palette: this.palette() };
  }
}
module.exports = { Brand };

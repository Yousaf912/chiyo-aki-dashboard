// Car video: you type make, model, year and country. The n8n workflow "Facebook post maker" looks up details and
// pictures. You tick what to use, edit the voiceover and caption, then post the caption with the pictures or make a
// vertical video (English voiceover) and publish it as a Reel on YOUR page. Page ID and token never leave this server.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const config = require('./config');
const { parseJson } = require('./http-client');
const vm = require('./videomaker');

const VER = 'v25.0';
const IMG_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const MAX_IMG = 15 * 1024 * 1024;
const allowLocal = () => /^(1|true|yes)$/i.test(process.env.CARVIDEO_ALLOW_LOCAL || '');
const now = () => new Date().toISOString();
const words = (s) => String(s || '').split(/\s+/).filter(Boolean).length;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);

// ---- safe picture download (only public web addresses, never this computer or the home network)
function privateIp(ip) {
  if (net.isIPv4(ip)) { const [a, b] = ip.split('.').map(Number); return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224; }
  const v = ip.toLowerCase(); if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb');
}
function guardedLookup(host, opts, cb) {
  dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    const ok = (list || []).filter((a) => allowLocal() || !privateIp(a.address));
    if (!ok.length) return cb(Object.assign(new Error('This address is not allowed.'), { code: 'EBLOCKED' }));
    if (opts && opts.all) return cb(null, ok);
    cb(null, ok[0].address, ok[0].family);
  });
}
function fetchPicture(urlString, hops = 0) {
  return new Promise((resolve, reject) => {
    let u; try { u = new URL(urlString); } catch { return reject(new Error('Bad picture address.')); }
    if (!(u.protocol === 'https:' || (allowLocal() && u.protocol === 'http:'))) return reject(new Error('Only https picture addresses are used.'));
    if (u.username || u.password) return reject(new Error('Bad picture address.'));
    if (net.isIP(u.hostname) && !allowLocal() && privateIp(u.hostname)) return reject(new Error('This address is not allowed.'));
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(u, { lookup: guardedLookup, headers: { 'User-Agent': 'ChiyoAkiDashboard/1.0 (car pictures)', Accept: 'image/*' }, timeout: 25000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume(); if (hops >= 3) return reject(new Error('Too many redirects.'));
        let next; try { next = new URL(res.headers.location, u).href; } catch { return reject(new Error('Bad redirect.')); }
        return fetchPicture(next, hops + 1).then(resolve, reject);
      }
      const type = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('The website answered HTTP ' + res.statusCode + '.')); }
      if (!/^image\/(jpeg|png|webp)$/.test(type)) { res.resume(); return reject(new Error('That address is not a JPG, PNG or WEBP picture.')); }
      const chunks = []; let size = 0;
      res.on('data', (c) => { size += c.length; if (size > MAX_IMG) { req.destroy(new Error('The picture is larger than 15 MB.')); } else chunks.push(c); });
      res.on('end', () => {
        const b = Buffer.concat(chunks);
        const ext = b.slice(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? '.jpg' : b.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? '.png' : b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' ? '.webp' : '';
        if (!ext) return reject(new Error('The file is not a real picture.'));
        resolve({ buffer: b, ext });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('The picture took too long to download.')));
    req.on('error', (e) => {
      const c = e.code || ''; const m = /certificate|tls|ssl|EPROTO|CERT/i.test(c + ' ' + e.message) ? 'The secure connection to that website failed.' : c === 'EBLOCKED' ? 'This address is not allowed.' : /ENOTFOUND|EAI_AGAIN/.test(c) ? 'That website could not be found.' : /ECONNREFUSED|ECONNRESET|EHOSTUNREACH/.test(c) ? 'That website did not answer.' : e.message;
      reject(new Error(m));
    });
  });
}

class CarVideo {
  constructor(settings, fbposts, brand) {
    this.settings = settings; this.fb = fbposts; this.brand = brand; this.demo = config.demo;
    this.root = path.join(config.dataDir, 'carvideo');
    this.file = path.join(config.dataDir, 'carvideo.json');
    this.data = { projects: [] };
    try { const v = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (v && Array.isArray(v.projects)) this.data = { projects: v.projects }; } catch { /* first start */ }
    for (const p of this.data.projects) if (p.build && p.build.state === 'running') p.build = { state: 'error', step: '', error: 'The dashboard was restarted while the video was being made. Press "Make video" again.' };
    this.prune();
  }
  phone() { return this.brand ? this.brand.get().phone : (this.settings.repost().phone || ''); }
  fail(status, message) { return Object.assign(new Error(message), { status }); }
  save() { try { fs.mkdirSync(config.dataDir, { recursive: true }); const t = this.file + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.data)); fs.renameSync(t, this.file); } catch (e) { console.error('Could not save car videos', e.message); } }
  dir(p) { return path.join(this.root, p.id); }
  prune() { // keep the 20 newest projects; older files are removed
    const sorted = [...this.data.projects].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    for (const p of sorted.slice(20)) { fs.rmSync(this.dir(p), { recursive: true, force: true }); }
    if (sorted.length > 20) { this.data.projects = sorted.slice(0, 20); this.save(); }
  }
  find(id) { const p = this.data.projects.find((x) => x.id === id); if (!p) throw this.fail(404, 'That project is no longer here.'); return p; }
  view(p) {
    return {
      id: p.id, vehicle: p.vehicle, input: p.input, status: p.status, facts: p.facts, voiceover: p.voiceover, caption: p.caption, hashtags: p.hashtags, warnings: p.warnings || [], options: p.options, build: p.build,
      voiceWords: words(p.voiceover), usedFallback: !!p.usedFallback, searchWorked: p.searchWorked !== false, createdAt: p.createdAt, updatedAt: p.updatedAt,
      pictures: p.pictures.map((x) => ({ id: x.id, title: x.title, source: x.source, license: x.license, author: x.author, rights: x.rights, angle: x.angle || 'exterior', pageUrl: x.pageUrl, use: x.use, own: !!x.own, failed: x.failed || '', thumbUrl: `/api/carvideo/${p.id}/pic/${x.id}` })),
      video: p.video ? { ...p.video, url: `/api/carvideo/${p.id}/video` } : null, posts: p.posts || [],
    };
  }
  list() {
    const r = this.settings.repost();
    const projects = [...this.data.projects].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).map((p) => ({ id: p.id, vehicle: p.vehicle, status: p.status, hasVideo: !!p.video, posted: (p.posts || []).length, updatedAt: p.updatedAt }));
    return { ok: true, configured: this.settings.repostComplete(), demo: this.demo, prefs: { country: r.region, phone: this.phone(), pageName: r.pageName }, designs: vm.DESIGNS, palette: this.brand ? this.brand.palette() : null, palette3: this.brand ? this.brand.palette3() : null, palette4: this.brand ? this.brand.palette4() : null, projects };
  }
  async tools() {
    if (this.demo) return { ok: true, items: [{ label: 'Demo mode', ok: true, detail: 'Nothing is searched or posted, and no video is made.' }] };
    const items = await vm.toolsStatus();
    try { const d = await this.fb.call('check', { model: this.settings.repost().model, searxUrl: config.searxUrl }, 60000); if (Array.isArray(d.items)) items.push(...d.items.slice(0, 6).map((i) => ({ label: String(i.label || ''), ok: i.ok === true, detail: String(i.detail || '') }))); }
    catch (e) { items.push({ label: 'n8n workflow "Facebook post maker"', ok: false, detail: e.message }); }
    return { ok: items.every((i) => i.ok), items };
  }

  // ---- step 1: find details and pictures
  async research(b) {
    const details = clean(b.details, 4000).trim();
    const input = { make: clean(b.make, 40).trim(), model: clean(b.model, 50).trim(), year: clean(b.year, 4).trim(), variant: clean(b.variant, 60).trim(), country: clean(b.country, 60).trim() };
    if (!input.make || !input.model) throw this.fail(400, 'Enter the make and the model.');
    if (!/^(19[89]\d|20[0-3]\d)$/.test(input.year)) throw this.fail(400, 'Enter the year, for example 2022.');
    if (input.country) this.settings.setPostPrefs({ region: input.country });
    const r = this.settings.repost();
    let d;
    if (this.demo) d = demoResearch({ ...input, details }, { ...r, phone: this.phone() });
    else {
      if (!this.settings.repostKey()) throw this.fail(400, 'Set up Settings > Facebook reposts first (page ID, token, Ollama address) and press Save.');
      d = await this.fb.call('carresearch', { ...input, details, aiModel: r.model, searxUrl: config.searxUrl, phone: this.phone(), blockWords: r.blockWords }, 420000);
    }
    if (!d || d.ok !== true) throw this.fail(422, (d && d.error) || 'Nothing was found.');
    const id = crypto.randomBytes(6).toString('hex'); const t = now();
    const p = {
      id, status: 'ready', input: { ...input, details }, vehicle: clean(d.vehicle, 160),
      facts: (Array.isArray(d.facts) ? d.facts : []).slice(0, 10).map((f, i) => ({ id: 'f' + (i + 1), text: clean(f.text, 60), confirmed: !!f.confirmed, sources: (Array.isArray(f.sources) ? f.sources : []).slice(0, 4).map((s) => clean(s, 60)), use: true })).filter((f) => f.text),
      pictures: (Array.isArray(d.pictures) ? d.pictures : []).slice(0, 18).map((x, i) => ({ id: clean(x.id, 8) || 'p' + (i + 1), title: clean(x.title, 90), thumbUrl: clean(x.thumbUrl, 800), fullUrl: clean(x.fullUrl, 800), source: clean(x.source, 60), pageUrl: clean(x.pageUrl, 800), license: clean(x.license, 40), author: clean(x.author, 60), rights: x.rights === 'free' ? 'free' : 'check', angle: x.angle === 'interior' ? 'interior' : 'exterior', score: Number(x.score) || 0, use: false, demo: !!x.demo })),
      voiceover: clean(d.voiceover, 900), caption: clean(d.caption, 4000), hashtags: Array.isArray(d.hashtags) ? d.hashtags.slice(0, 10).map((h) => clean(h, 40)) : [], keywords: Array.isArray(d.keywords) ? d.keywords.slice(0, 8) : [],
      warnings: (Array.isArray(d.warnings) ? d.warnings : []).slice(0, 5).map((w) => clean(w, 200)), usedFallback: !!d.usedFallback, searchWorked: d.searchWorked !== false,
      options: { voice: true, music: false, banner: true, design: 'classic' }, build: { state: 'idle', step: '', error: '' }, video: null, posts: [], createdAt: t, updatedAt: t,
    };
    // the workflow already ranks the pictures (best exterior ones first, then interior): the first 6 are ticked
    p.pictures.slice(0, 6).forEach((x) => { x.use = true; });
    this.data.projects.push(p); this.save(); this.prune();
    return { ok: true, project: this.view(p) };
  }

  // ---- own pictures
  receivePicture(id, req, name) {
    const p = this.find(id);
    const ext = path.extname(String(name || '')).toLowerCase();
    if (!IMG_EXT[ext]) return Promise.reject(this.fail(400, 'Use a JPG, PNG or WEBP picture.'));
    if (p.pictures.filter((x) => x.own).length >= 12) return Promise.reject(this.fail(400, 'You can add up to 12 pictures of your own.'));
    if (Number(req.headers['content-length'] || 0) > MAX_IMG) return Promise.reject(this.fail(413, 'The picture is over 15 MB.'));
    const pid = 'u' + crypto.randomBytes(3).toString('hex'); const file = `own_${pid}${ext}`;
    fs.mkdirSync(this.dir(p), { recursive: true });
    const out = fs.createWriteStream(path.join(this.dir(p), file)); let size = 0, big = false;
    return new Promise((resolve, reject) => {
      const drop = () => { out.destroy(); fs.unlink(path.join(this.dir(p), file), () => {}); };
      req.on('data', (c) => { size += c.length; if (size > MAX_IMG) { big = true; drop(); req.destroy(); } });
      req.pipe(out);
      out.on('finish', () => {
        if (big || !size) { drop(); return reject(this.fail(size ? 413 : 400, size ? 'The picture is over 15 MB.' : 'The file was empty.')); }
        p.pictures.push({ id: pid, title: clean(path.basename(name, ext), 90), source: 'Your own picture', pageUrl: '', license: '', author: '', rights: 'own', use: true, own: file });
        p.updatedAt = now(); this.save(); resolve({ ok: true, project: this.view(p) });
      });
      req.on('error', () => { drop(); reject(this.fail(400, 'The upload was interrupted. Try again.')); });
    });
  }
  // Picture for the screen: own file, cached download, or (demo) a drawing
  async streamPicture(id, picId, res) {
    let p, x; try { p = this.find(id); x = p.pictures.find((q) => q.id === picId); } catch { x = null; }
    if (!x) { res.writeHead(404); return res.end(); }
    try {
      if (x.demo) { res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=3600' }); return res.end(demoSvg(x.id, x.title)); }
      const f = await this.localPicture(p, x, true);
      res.writeHead(200, { 'Content-Type': IMG_EXT[path.extname(f)] || 'image/jpeg', 'Cache-Control': 'private, max-age=3600' });
      fs.createReadStream(f).pipe(res);
    } catch (e) { x.failed = e.message.slice(0, 120); res.writeHead(404); res.end(); }
  }
  async localPicture(p, x, thumb) {
    fs.mkdirSync(this.dir(p), { recursive: true });
    if (x.own) return path.join(this.dir(p), x.own);
    const existing = fs.readdirSync(this.dir(p)).find((f) => f.startsWith(`pic_${x.id}.`)); // full size once downloaded
    if (existing) return path.join(this.dir(p), existing);
    const th = fs.readdirSync(this.dir(p)).find((f) => f.startsWith(`thumb_${x.id}.`));
    if (thumb && th) return path.join(this.dir(p), th);
    const url = thumb ? (x.thumbUrl || x.fullUrl) : (x.fullUrl || x.thumbUrl);
    const { buffer, ext } = await fetchPicture(url);
    const f = path.join(this.dir(p), `${thumb ? 'thumb' : 'pic'}_${x.id}${ext}`);
    fs.writeFileSync(f, buffer); return f;
  }

  // ---- saving what the person ticked and edited
  edit(id, b) {
    const p = this.find(id);
    if (Array.isArray(b.facts)) p.facts = b.facts.slice(0, 14).map((f, i) => ({ id: clean(f.id, 8) || 'c' + i, text: clean(f.text, 60).trim(), confirmed: !!f.confirmed, sources: Array.isArray(f.sources) ? f.sources.slice(0, 4).map((s) => clean(s, 60)) : [], use: f.use !== false, custom: !!f.custom })).filter((f) => f.text);
    if (Array.isArray(b.pictures)) { // order + ticks; unknown ids ignored
      const by = new Map(p.pictures.map((x) => [x.id, x])); const next = [];
      for (const q of b.pictures) { const x = by.get(String(q.id)); if (x && !next.includes(x)) { x.use = q.use === true; next.push(x); } }
      for (const x of p.pictures) if (!next.includes(x)) next.push(x);
      p.pictures = next;
    }
    if (typeof b.voiceover === 'string') p.voiceover = clean(b.voiceover, 900);
    if (typeof b.caption === 'string') p.caption = clean(b.caption, 4000);
    if (b.options && typeof b.options === 'object') {
      const o = b.options; if (typeof o.voice === 'boolean') p.options.voice = o.voice; if (typeof o.music === 'boolean') p.options.music = o.music;
      if (typeof o.banner === 'boolean') p.options.banner = o.banner;
      if (typeof o.design === 'string' && vm.DESIGNS.some((d) => d.id === o.design)) p.options.design = o.design;
    }
    p.updatedAt = now(); this.save(); return { ok: true, project: this.view(p) };
  }
  discard(id) { const p = this.find(id); if (p.build && p.build.state === 'running') throw this.fail(409, 'The video is being made. Wait until it is finished.'); this.data.projects = this.data.projects.filter((x) => x !== p); fs.rmSync(this.dir(p), { recursive: true, force: true }); this.save(); return { ok: true }; }

  // ---- write the voiceover and caption again from the ticked details
  async rewrite(id, b) {
    const p = this.find(id); if (b && Array.isArray(b.facts)) this.edit(id, { facts: b.facts });
    const used = p.facts.filter((f) => f.use).map((f) => f.text);
    if (!used.length) throw this.fail(400, 'Tick at least one detail first.');
    const r = this.settings.repost(); let d;
    if (this.demo) d = demoScript(p, used, { ...r, phone: this.phone() });
    else {
      if (!this.settings.repostKey()) throw this.fail(400, 'Set up Settings > Facebook reposts first.');
      d = await this.fb.call('carscript', { ...p.input, details: undefined, facts: used, aiModel: r.model, phone: this.phone(), blockWords: r.blockWords }, 300000);
    }
    if (!d || d.ok !== true) throw this.fail(422, (d && d.error) || 'The script could not be written.');
    p.voiceover = clean(d.voiceover, 900); p.caption = clean(d.caption, 4000); p.usedFallback = !!d.usedFallback; p.updatedAt = now(); this.save();
    return { ok: true, project: this.view(p) };
  }

  // ---- make the video (runs in the background; the screen checks progress)
  chosen(p) { return p.pictures.filter((x) => x.use); }
  async startBuild(id) {
    const p = this.find(id);
    if (this.demo) throw this.fail(400, 'Making a video is not available in demo mode. Run the dashboard with Docker to make real videos.');
    if (p.build.state === 'running') return { ok: true, project: this.view(p) };
    const pics = this.chosen(p); if (!pics.length) throw this.fail(400, 'Tick at least one picture.');
    if (!String(p.voiceover).trim()) throw this.fail(400, 'The script is empty. Write at least one line.');
    p.build = { state: 'running', step: 'Starting', error: '' }; p.updatedAt = now(); this.save();
    this.runBuild(p).catch(() => {});
    return { ok: true, project: this.view(p) };
  }
  async runBuild(p) {
    const set = (step) => { p.build.step = step; };
    try {
      set('Downloading the pictures'); const files = [];
      for (const x of this.chosen(p)) {
        try { files.push(await this.localPicture(p, x, false)); x.failed = ''; }
        catch (e) { x.failed = e.message.slice(0, 120); }
      }
      if (!files.length) throw new Error('None of the chosen pictures could be downloaded. Tick other pictures or upload your own.');
      const skipped = this.chosen(p).length - files.length;
      const music = (() => { try { const dir = path.join(config.dataDir, 'music'); const f = p.options.music ? fs.readdirSync(dir).filter((n) => /\.(mp3|m4a|wav|ogg)$/i.test(n)).sort()[0] : ''; return f ? path.join(dir, f) : ''; } catch { return ''; } })();
      const out = await vm.buildVideo({ dir: this.dir(p), pictures: files, title: p.vehicle, script: p.voiceover, voice: p.options.voice, brand: this.brand.forVideo(p.facts.filter((f) => f.use).map((f) => f.text)), design: p.options.design || 'classic', palette: this.brand.palette(), banner: p.options.banner !== false, musicFile: music, onProgress: set });
      p.video = { file: out.file, duration: Math.round(out.duration * 10) / 10, size: out.size, scenes: out.scenes, hasVoice: out.hasVoice, at: now(), skipped };
      p.build = { state: 'done', step: '', error: '' };
    } catch (e) { p.build = { state: 'error', step: '', error: String(e.message || e).slice(0, 400) }; }
    p.updatedAt = now(); this.save();
  }
  streamVideo(id, req, res, download) {
    let p; try { p = this.find(id); } catch { res.writeHead(404); return res.end(); }
    const file = p.video && path.join(this.dir(p), p.video.file);
    if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const total = fs.statSync(file).size; const head = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', ...(download ? { 'Content-Disposition': `attachment; filename="${p.vehicle.replace(/[^\w.\- ]/g, '').replace(/\s+/g, '-').slice(0, 60) || 'car-video'}.mp4"` } : {}) };
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      const a = range[1] ? Number(range[1]) : total - Number(range[2]); const b = Math.min(range[1] && range[2] ? Number(range[2]) : total - 1, total - 1);
      if (a > b || a < 0) { res.writeHead(416, { 'Content-Range': `bytes */${total}` }); return res.end(); }
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${total}`, 'Content-Length': b - a + 1 }); return fs.createReadStream(file, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { ...head, 'Content-Length': total, 'Cache-Control': 'no-store' }); fs.createReadStream(file).pipe(res);
  }

  // ---- publish on YOUR page
  async publish(id, kind, b) {
    const p = this.find(id);
    if (b && typeof b.caption === 'string') p.caption = clean(b.caption, 4000);
    const text = String(p.caption || '').trim();
    if (!text) return { ok: false, error: 'The caption is empty.' };
    const r = this.settings.repost();
    if (!this.demo && !this.settings.repostComplete()) return { ok: false, error: 'Add your page ID and token in Settings > Facebook reposts first.' };
    let out;
    try {
      if (kind === 'reel') {
        if (!p.video) return { ok: false, error: 'Make the video first.' };
        out = this.demo ? { id: 'DEMO_' + p.id } : await this.postReel(r, path.join(this.dir(p), p.video.file), text);
      } else {
        const pics = this.chosen(p); if (!pics.length) return { ok: false, error: 'Tick at least one picture.' };
        if (this.demo) out = { id: 'DEMO_' + p.id };
        else { const files = []; for (const x of pics.slice(0, 10)) { try { files.push(await this.localPicture(p, x, false)); } catch { /* skip */ } } if (!files.length) return { ok: false, error: 'None of the chosen pictures could be downloaded. Upload your own.' }; out = await this.postPhotos(r, files, text); }
      }
    } catch (e) { return { ok: false, error: e.message }; }
    const fbId = String(out.post_id || out.id || '');
    p.posts = [...(p.posts || []), { kind, fbId, url: this.demo || !fbId ? '' : kind === 'reel' ? `https://www.facebook.com/reel/${fbId}` : `https://www.facebook.com/${fbId}`, at: now() }];
    p.updatedAt = now(); this.save(); return { ok: true, project: this.view(p) };
  }
  // Hand-built multipart so the caption reaches Facebook exactly as written (FormData would change line breaks)
  async graph(url, fields, file, headers) {
    const boundary = '----chiyoaki' + crypto.randomBytes(12).toString('hex');
    const parts = fields.map(([k, v]) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`, 'utf8'));
    const head = Buffer.from(file ? `--${boundary}\r\nContent-Disposition: form-data; name="source"; filename="${path.basename(file).replace(/[^\w.\-]/g, '_')}"\r\nContent-Type: ${IMG_EXT[path.extname(file).toLowerCase()] || 'application/octet-stream'}\r\n\r\n` : '');
    const tail = Buffer.from(file ? `\r\n--${boundary}--\r\n` : `--${boundary}--\r\n`);
    const length = parts.reduce((n, x) => n + x.length, 0) + head.length + (file ? fs.statSync(file).size : 0) + tail.length;
    async function* body() { for (const x of parts) yield x; if (file) { yield head; for await (const c of fs.createReadStream(file)) yield c; } yield tail; }
    let res;
    try { res = await fetch(url, { method: 'POST', headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': String(length), ...(headers || {}) }, body: Readable.toWeb(Readable.from(body())), duplex: 'half', signal: AbortSignal.timeout(10 * 60 * 1000) }); }
    catch (e) { throw new Error('Could not reach Facebook: ' + (e.name === 'TimeoutError' ? 'the upload took too long' : e.cause && e.cause.message || e.message)); }
    const d = parseJson(await res.text()) || {};
    if (!res.ok || d.error) throw new Error(String((d.error && d.error.message) || 'Facebook answered HTTP ' + res.status));
    return d;
  }
  async postPhotos(r, files, text) {
    const page = encodeURIComponent(r.targetPageId); const ids = [];
    for (const f of files) { const d = await this.graph(`${config.fbGraph}/${VER}/${page}/photos`, [['access_token', r.targetPageToken], ['published', 'false']], f); if (!d.id) throw new Error('Facebook did not accept one of the pictures.'); ids.push(d.id); }
    const fields = [['access_token', r.targetPageToken], ['message', text], ...ids.map((id, i) => [`attached_media[${i}]`, JSON.stringify({ media_fbid: id })])];
    return this.graph(`${config.fbGraph}/${VER}/${page}/feed`, fields);
  }
  async postReel(r, file, text) {
    const page = encodeURIComponent(r.targetPageId);
    const start = await this.graph(`${config.fbGraph}/${VER}/${page}/video_reels`, [['upload_phase', 'start'], ['access_token', r.targetPageToken]]);
    if (!start.video_id || !start.upload_url) throw new Error('Facebook did not start the Reel upload. The token needs the pages_manage_posts permission.');
    const size = fs.statSync(file).size;
    const up = await fetch(start.upload_url, { method: 'POST', headers: { Authorization: 'OAuth ' + r.targetPageToken, offset: '0', file_size: String(size), 'content-length': String(size) }, body: Readable.toWeb(fs.createReadStream(file)), duplex: 'half', signal: AbortSignal.timeout(10 * 60 * 1000) }).catch((e) => { throw new Error('Could not upload the video to Facebook: ' + (e.cause && e.cause.message || e.message)); });
    const ud = parseJson(await up.text()) || {};
    if (!up.ok || ud.success === false || ud.error) throw new Error('Facebook did not accept the video file: ' + String((ud.error && ud.error.message) || ud.debug_info && ud.debug_info.message || 'HTTP ' + up.status));
    const fin = await this.graph(`${config.fbGraph}/${VER}/${page}/video_reels`, [['upload_phase', 'finish'], ['video_id', start.video_id], ['video_state', 'PUBLISHED'], ['description', text], ['access_token', r.targetPageToken]]);
    if (fin.success === false) throw new Error('Facebook did not publish the Reel.');
    return { id: start.video_id };
  }
}

// ---- demo mode (nothing is searched, nothing is posted)
const DEMO_COLORS = ['#1f3b5c', '#5c2f1f', '#1f5c45', '#4a1f5c', '#5c531f', '#1f4f5c'];
function demoSvg(id, title) {
  const n = Number(String(id).replace(/\D/g, '')) || 1; const c = DEMO_COLORS[n % DEMO_COLORS.length];
  const t = String(title || 'Car').replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260"><rect width="400" height="260" fill="${c}"/><rect y="170" width="400" height="90" fill="#00000055"/><path d="M95 165l35-48h120l45 48z" fill="#e8ecf4"/><rect x="60" y="150" width="280" height="40" rx="14" fill="#f3f5fa"/><circle cx="120" cy="192" r="24" fill="#16181d"/><circle cx="285" cy="192" r="24" fill="#16181d"/><text x="200" y="40" fill="#fff" font-family="sans-serif" font-size="20" text-anchor="middle">${t}</text></svg>`;
}
function demoResearch(i, r) {
  const mine = String(i.details || '').split(/\n|[\u2022\u26a1*;]/).map((x) => x.replace(/^[\s\-\d.)]+/, '').trim()).filter((x) => x && x.length <= 60 && !/@|https?:|call|whatsapp/i.test(x)).slice(0, 4);
  const vehicle = [i.year, i.make, i.model, i.variant].filter(Boolean).join(' ');
  const facts = [...mine, ...['2.5L hybrid engine', '225 hp', 'CVT automatic', '6.5 L/100 km', 'Panoramic sunroof', 'Adaptive cruise control']].slice(0, 8);
  const tag = '#' + (i.make + i.model).replace(/[^A-Za-z0-9]/g, ''); const word = modelWord(i.model);
  const f = facts.map((text, k) => ({ text, confirmed: k < mine.length + 3, sources: k < mine.length ? ['your details'] : k < mine.length + 3 ? ['example-cars.com', 'sample-reviews.net'] : ['example-cars.com'] }));
  const script = demoLines(vehicle, facts.slice(0, 5), word, r.phone);
  return { ok: true, vehicle, facts: f, pictures: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: n <= 4 ? 'w' + n : 'i' + (n - 4), title: `${vehicle} (${n})`, thumbUrl: '', fullUrl: '', source: n <= 4 ? 'Wikimedia Commons' : 'sample-photos.net', license: n <= 4 ? 'CC BY-SA 4.0' : '', author: n <= 4 ? 'Sample author' : '', rights: n <= 4 ? 'free' : 'check', angle: n === 4 || n > 6 ? 'interior' : 'exterior', demo: true })),
    voiceover: script.join('\n'), hook: '', caption: demoCaption(vehicle, 'Meet the ' + vehicle, facts.slice(0, 5), word, r.phone, i.country, [tag, '#CarsForSale' + (i.country || '').replace(/[^A-Za-z0-9]/g, '')]),
    hashtags: [tag, '#CarsForSale'], keywords: [], warnings: ['Demo mode: these details and pictures are examples, not real search results.'], usedFallback: false, searchWorked: true };
}
const modelWord = (m) => { const t = String(m).split(/\s+/).filter(Boolean); const w = (t[0] || '').length >= 3 ? t[0] : t.join(''); return w.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12) || 'INFO'; };
const demoLines = (vehicle, facts, word, phone) => ['Meet the ' + vehicle + '.', ...facts.map((x) => x.replace(/[.!?]+$/, '') + '.'), 'Want the full details? Comment ' + word + (phone ? ' or message us on WhatsApp.' : ' or send us a message.')];
const demoCaption = (vehicle, hook, facts, word, phone, country, tags) => [hook + ' \u{1F697}', facts.length >= 3 ? facts.length + ' facts about the ' + vehicle + ':' : 'The ' + vehicle + ':', ...facts.map((x) => '⚡ ' + x), '', (country ? 'Looking for a ' + vehicle + ' in ' + country + '? ' : 'Want the full details? ') + 'Comment ' + word + (phone ? ' or WhatsApp ' + phone : ' or send us a message') + (country ? ' for the full details.' : '.'), '', tags.join(' ')].join('\n');
function demoScript(p, used, r) {
  const word = modelWord(p.input.model); const phone = r.phone;
  return { ok: true, voiceover: demoLines(p.vehicle, used.slice(0, 6), word, phone).join('\n'), caption: demoCaption(p.vehicle, 'Meet the ' + p.vehicle, used.slice(0, 5), word, phone, p.input.country, p.hashtags || []), usedFallback: false };
}

module.exports = { CarVideo, fetchPicture, privateIp };

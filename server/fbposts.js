// Facebook reposts: you give a photo or video and the company's caption. The n8n workflow "Facebook post maker"
// cleans the caption, looks up what people in your region search for and writes a short post. You check and edit it
// here, then this server publishes it on YOUR page. Page ID, token and key are typed in Settings and stay on this server.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const config = require('./config');
const { request, parseJson } = require('./http-client');

const VER = 'v25.0';
const IMAGE = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' };
const VIDEO = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/x-m4v' };
const LIMIT = { image: 15 * 1024 * 1024, video: 200 * 1024 * 1024 };
const LABEL = { draft: 'Draft', published: 'Published', failed: 'Failed' };

class FbPosts {
  constructor(settings) {
    this.settings = settings;
    this.demo = config.demo;
    this.file = path.join(config.dataDir, 'fbposts.json');
    this.mediaDir = path.join(config.dataDir, 'fbmedia');
    this.data = { posts: [], media: {} };
    try { const v = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (v && Array.isArray(v.posts)) this.data = { posts: v.posts, media: v.media && typeof v.media === 'object' ? v.media : {} }; } catch { /* first start */ }
    this.cleanup();
  }
  fail(status, message) { return Object.assign(new Error(message), { status }); }
  save() {
    try { fs.mkdirSync(config.dataDir, { recursive: true }); const tmp = this.file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(this.data)); fs.renameSync(tmp, this.file); }
    catch (e) { console.error('Could not save Facebook posts', e.message); }
  }
  // Uploaded files that never became a post are removed after a day
  cleanup() {
    const used = new Set(this.data.posts.map((p) => p.mediaId).filter(Boolean));
    let changed = false;
    for (const [id, m] of Object.entries(this.data.media)) if (!used.has(id) && Date.now() - Date.parse(m.at) > 86400000) { this.dropMedia(id); changed = true; }
    if (changed) this.save();
  }
  dropMedia(id) { const m = this.data.media[id]; if (m) { try { fs.unlinkSync(path.join(this.mediaDir, m.file)); } catch { /* already gone */ } delete this.data.media[id]; } }
  view(p) {
    const m = p.mediaId ? this.data.media[p.mediaId] : null;
    return { ...p, mediaUrl: m ? `/api/fbposts/media/${p.mediaId}` : '', mediaType: m ? m.type : '' };
  }
  list() {
    const r = this.settings.repost();
    const posts = [...this.data.posts].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 80).map((p) => this.view(p));
    return { ok: true, configured: this.settings.repostComplete(), prefs: { region: r.region, phone: r.phone, blockWords: r.blockWords, model: r.model }, posts };
  }

  // ---- photo / video upload (raw body, no extra libraries)
  receiveMedia(req, name) {
    const ext = path.extname(String(name || '')).toLowerCase();
    const type = IMAGE[ext] ? 'image' : VIDEO[ext] ? 'video' : '';
    if (!type) return Promise.reject(this.fail(400, 'Use a photo (JPG, PNG, WEBP) or a video (MP4, MOV).'));
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > LIMIT[type]) return Promise.reject(this.fail(413, type === 'image' ? 'The photo is over 15 MB. Use a smaller one.' : 'The video is over 200 MB. Use a shorter or smaller one.'));
    const id = crypto.randomBytes(8).toString('hex');
    const file = id + ext;
    fs.mkdirSync(this.mediaDir, { recursive: true });
    const out = fs.createWriteStream(path.join(this.mediaDir, file));
    let size = 0, tooBig = false;
    return new Promise((resolve, reject) => {
      const drop = () => { out.destroy(); fs.unlink(path.join(this.mediaDir, file), () => {}); };
      req.on('data', (c) => { size += c.length; if (size > LIMIT[type]) { tooBig = true; drop(); req.destroy(); } });
      req.pipe(out);
      out.on('finish', () => {
        if (tooBig || size === 0) { drop(); return reject(this.fail(size ? 413 : 400, size ? 'That file is too big.' : 'The file was empty.')); }
        this.data.media[id] = { file, type, name: String(name).slice(0, 120), size, at: new Date().toISOString() };
        this.save();
        resolve({ ok: true, mediaId: id, mediaType: type, name: this.data.media[id].name, size, mediaUrl: `/api/fbposts/media/${id}` });
      });
      req.on('error', () => { drop(); reject(this.fail(400, 'The upload was interrupted. Try again.')); });
      req.on('aborted', () => { drop(); });
    });
  }
  streamMedia(id, req, res) {
    const m = this.data.media[id];
    const file = m && path.join(this.mediaDir, m.file);
    if (!m || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const total = fs.statSync(file).size;
    const ctype = (IMAGE[path.extname(m.file)] || VIDEO[path.extname(m.file)]) || 'application/octet-stream';
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      let a = range[1] ? Number(range[1]) : total - Number(range[2]); let b = range[1] && range[2] ? Number(range[2]) : total - 1;
      b = Math.min(b, total - 1);
      if (a > b || a < 0) { res.writeHead(416, { 'Content-Range': `bytes */${total}` }); return res.end(); }
      res.writeHead(206, { 'Content-Type': ctype, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${total}`, 'Content-Length': b - a + 1 });
      return fs.createReadStream(file, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': ctype, 'Accept-Ranges': 'bytes', 'Content-Length': total, 'Cache-Control': 'private, max-age=3600' });
    fs.createReadStream(file).pipe(res);
  }

  // ---- talking to n8n
  async call(name, body, timeoutMs) {
    const url = `${config.n8nBase}${config.postPath}-${name}?key=${encodeURIComponent(this.settings.repostKey())}`;
    let res;
    try { res = await request('POST', url, { body: body || {}, timeoutMs }); }
    catch (e) {
      if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) throw this.fail(502, `Cannot reach n8n at ${config.n8nBase}. Check that n8n is running.`);
      if (e.code === 'ETIMEDOUT') throw this.fail(504, 'n8n took too long. If Ollama is slow, wait a minute and try again.');
      throw this.fail(502, 'Could not talk to n8n: ' + e.message);
    }
    if (res.status === 404) throw this.fail(502, `n8n does not know the webhook "fbpost-${name}". Import the "Facebook post maker" workflow and switch it to Active (Publish).`);
    if (res.status >= 500) throw this.fail(502, 'The Facebook post maker workflow stopped with an error. Open its latest execution in n8n to see why. If it says the key is wrong (for example the workflow was imported again), press "Send to n8n again" in Settings > Facebook reposts.');
    let d = parseJson(res.text); if (Array.isArray(d)) d = d[0];
    if (res.status < 200 || res.status >= 300 || !d) throw this.fail(502, 'n8n answered without usable data. Open the latest execution of the Facebook post maker workflow.');
    return d;
  }
  // Gives n8n the Ollama address saved in Settings (the same way the WAHA key is sent). Never throws.
  async sync(opts = {}) {
    if (this.demo) return { ok: true, demo: true };
    if (!this.settings.repostKey()) return { ok: false, error: 'Nothing saved yet.' };
    try {
      const d = await this.call('config', opts.clear ? { clear: true } : { ollamaUrl: this.settings.repost().ollamaUrl }, 20000);
      return d && d.ok === false ? { ok: false, error: d.error || 'n8n did not accept the details.' } : { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  }
  async check() {
    const r = this.settings.repost();
    const items = [];
    if (this.demo) return { ok: true, items: [{ label: 'Demo mode', ok: true, detail: 'Nothing is contacted.' }] };
    if (!this.settings.repostComplete()) return { ok: false, items: [{ label: 'Your page', ok: false, detail: 'Fill in your page ID and token above and press Save first.' }] };
    try {
      const res = await request('GET', `${config.fbGraph}/${VER}/${encodeURIComponent(r.targetPageId)}?fields=id,name&access_token=${encodeURIComponent(r.targetPageToken)}`, { timeoutMs: 20000 });
      const d = parseJson(res.text) || {};
      if (res.status === 200 && d.id) items.push({ label: 'Your page (posts are published here)', ok: true, detail: `The token works for "${d.name || d.id}". Publishing permission is only proven by the first real post.` });
      else items.push({ label: 'Your page (posts are published here)', ok: false, detail: 'Facebook said: ' + String((d.error && d.error.message) || 'HTTP ' + res.status).replace(/[.\s]+$/, '') + '. Check the page ID and that the token has pages_manage_posts and is not expired.' });
    } catch (e) { items.push({ label: 'Your page (posts are published here)', ok: false, detail: 'Could not reach Facebook: ' + e.message }); }
    try { const d = await this.call('check', { model: r.model, searxUrl: config.searxUrl }, 60000); items.push(...(Array.isArray(d.items) ? d.items.slice(0, 6).map((i) => ({ label: String(i.label || ''), ok: i.ok === true, detail: String(i.detail || '') })) : [])); }
    catch (e) { items.push({ label: 'n8n workflow "Facebook post maker"', ok: false, detail: e.message }); }
    return { ok: items.every((i) => i.ok), items };
  }

  // ---- write a post from the company caption
  async write(b) {
    const caption = String(b.caption || '').trim().slice(0, 8000);
    if (!caption) throw this.fail(400, 'Paste the company caption first.');
    const media = b.mediaId ? this.data.media[String(b.mediaId)] : null;
    if (b.mediaId && !media) throw this.fail(400, 'That photo or video is no longer here. Choose it again.');
    this.settings.setPostPrefs({ region: b.region, phone: b.phone, blockWords: b.blockWords, model: b.model });
    const r = this.settings.repost();
    if (typeof b.phone === 'string' && b.phone.trim() && !r.phone) throw this.fail(400, 'The phone number looks wrong. Use digits, spaces and + only, for example +971 55 123 4567.');
    let d;
    if (this.demo) d = demoMake(caption, r);
    else {
      if (!this.settings.repostKey()) throw this.fail(400, 'Set up Settings > Facebook reposts first (page ID, token, Ollama address) and press Save.');
      d = await this.call('make', { caption, region: r.region, phone: r.phone, blockWords: r.blockWords, model: r.model }, 300000);
    }
    if (!d || d.ok !== true) throw this.fail(422, (d && d.error) || 'The post could not be written.');
    const now = new Date().toISOString();
    let post = b.postId ? this.data.posts.find((p) => p.id === b.postId && p.status !== 'published') : null;
    if (!post) { post = { id: crypto.randomBytes(6).toString('hex'), createdAt: now }; this.data.posts.push(post); }
    Object.assign(post, { status: 'draft', mediaId: b.mediaId ? String(b.mediaId) : (post.mediaId || ''), text: String(d.text).slice(0, 5000), vehicle: String(d.vehicle || ''), specs: d.specs || [], hashtags: d.hashtags || [], keywords: d.keywords || [], region: String(d.region || ''), usedFallback: !!d.usedFallback, searchWorked: d.searchWorked !== false, companyCaption: caption.slice(0, 3000), error: '', updatedAt: now });
    this.save();
    return { ok: true, post: this.view(post) };
  }
  find(id) { const p = this.data.posts.find((x) => x.id === id); if (!p) throw this.fail(404, 'That post is no longer here.'); return p; }
  edit(id, text) { const p = this.find(id); if (p.status === 'published') throw this.fail(409, 'Already published.'); p.text = String(text || '').slice(0, 5000); p.updatedAt = new Date().toISOString(); this.save(); return { ok: true, post: this.view(p) }; }
  discard(id) {
    const p = this.find(id);
    this.data.posts = this.data.posts.filter((x) => x.id !== id);
    if (p.mediaId && !this.data.posts.some((x) => x.mediaId === p.mediaId)) this.dropMedia(p.mediaId);
    this.save(); return { ok: true };
  }

  // ---- publish on YOUR page
  async publish(id, text) {
    const p = this.find(id);
    if (p.status === 'published') return { ok: false, error: 'Already published.' };
    if (typeof text === 'string') p.text = text.slice(0, 5000);
    const message = String(p.text || '').trim();
    if (!message) return { ok: false, error: 'The post text is empty.' };
    const r = this.settings.repost();
    if (!this.demo && !this.settings.repostComplete()) return { ok: false, error: 'Add your page ID and token in Settings > Facebook reposts first.' };
    const m = p.mediaId ? this.data.media[p.mediaId] : null;
    let out;
    try {
      if (this.demo) out = { id: 'DEMO_' + p.id };
      else out = await this.postToFacebook(r, m, message);
    } catch (e) {
      p.status = 'failed'; p.error = e.message; p.updatedAt = new Date().toISOString(); this.save();
      return { ok: false, error: e.message };
    }
    p.status = 'published'; p.error = ''; p.fbId = String(out.post_id || out.id || '');
    p.publishedUrl = this.demo ? '' : 'https://www.facebook.com/' + p.fbId;
    p.updatedAt = new Date().toISOString(); this.save();
    return { ok: true, post: this.view(p) };
  }
  // The multipart body is built by hand so the post text reaches Facebook exactly as written (the built-in FormData
  // would turn every line break into \r\n). The file is streamed from disk, so a big video does not fill memory.
  async postToFacebook(r, m, message) {
    const page = encodeURIComponent(r.targetPageId);
    const fields = [['access_token', r.targetPageToken]];
    let url, file = null;
    if (m) {
      file = path.join(this.mediaDir, m.file);
      if (!fs.existsSync(file)) throw new Error('The photo or video file is missing on this computer. Discard this draft and add it again.');
      if (m.type === 'image') { url = `${config.fbGraph}/${VER}/${page}/photos`; fields.push(['caption', message], ['published', 'true']); }
      else { url = `${config.fbVideo}/${VER}/${page}/videos`; fields.push(['description', message]); }
    } else { url = `${config.fbGraph}/${VER}/${page}/feed`; fields.push(['message', message]); }
    const boundary = '----chiyoaki' + crypto.randomBytes(12).toString('hex');
    const textParts = fields.map(([k, v]) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`, 'utf8'));
    const safeName = path.basename(m ? m.name || m.file : 'x').replace(/[^\w.\-]/g, '_');
    const head = Buffer.from(file ? `--${boundary}\r\nContent-Disposition: form-data; name="source"; filename="${safeName}"\r\nContent-Type: ${IMAGE[path.extname(m.file)] || VIDEO[path.extname(m.file)] || 'application/octet-stream'}\r\n\r\n` : '');
    const tail = Buffer.from(file ? `\r\n--${boundary}--\r\n` : `--${boundary}--\r\n`);
    const length = textParts.reduce((n, p) => n + p.length, 0) + head.length + (file ? fs.statSync(file).size : 0) + tail.length;
    async function* body() { for (const p of textParts) yield p; if (file) { yield head; for await (const c of fs.createReadStream(file)) yield c; } yield tail; }
    let res;
    try {
      res = await fetch(url, { method: 'POST', headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': String(length) }, body: Readable.toWeb(Readable.from(body())), duplex: 'half', signal: AbortSignal.timeout(15 * 60 * 1000) });
    } catch (e) { throw new Error('Could not reach Facebook: ' + (e.name === 'TimeoutError' ? 'the upload took too long' : e.cause && e.cause.message || e.message)); }
    const d = parseJson(await res.text()) || {};
    if (!res.ok || d.error) throw new Error(String((d.error && d.error.message) || 'Facebook answered HTTP ' + res.status));
    return d;
  }
}

// Demo mode: a simple version of what the workflow does, so the screen can be tried without n8n. Nothing is posted.
function demoMake(caption, r) {
  const lines = caption.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/(https?:|www\.|@|#|\+?\d[\d\s]{8,})/.test(l) && !/enquir|contact|follow|sales|chiyo/i.test(l));
  const m = lines.join(' | ').match(/((?:19|20)\d{2})\s+([A-Za-z][\w-]*(?:\s+[A-Za-z0-9][\w-]*){0,3})/);
  const vehicle = m ? `${m[1]} ${m[2].split(/\s*[|,.]/)[0]}`.replace(/\b([A-Za-z])(\w*)/g, (x, a, b) => a.toUpperCase() + b.toLowerCase()) : '';
  if (!vehicle) return { ok: false, error: 'I could not find a vehicle or its details in that caption. Paste the full company caption.' };
  const specs = lines.join('|').split('|').map((s) => s.trim()).filter((s) => s.length > 2 && s.length < 40 && /\d|automatic|hybrid|diesel|turbo|suv/i.test(s) && s.toLowerCase() !== vehicle.toLowerCase()).slice(0, 4).map((s) => s.charAt(0) + s.slice(1).toLowerCase());
  const base = vehicle.replace(/^\d{4}\s+/, '').replace(/\s+/g, '');
  const hashtags = ['#' + base, '#' + base.replace(/Hybrid$/, ''), r.region ? '#CarsForSale' + r.region.replace(/[^A-Za-z0-9]/g, '') : '#CarsForSale'];
  const text = ['\u{1F699} ' + vehicle, '', ...specs.map((s) => '✔ ' + s), ...(r.phone ? ['', '\u{1F4DE} ' + r.phone] : []), '', hashtags.join(' ')].join('\n');
  return { ok: true, text, vehicle, specs, hashtags, keywords: [], region: r.region, usedFallback: false, searchWorked: true };
}

module.exports = { FbPosts, LABEL };

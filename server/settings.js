// Keys and other secrets typed in the Settings screen. Stored only in ./data/settings.json on this computer.
const fs = require('node:fs');
const path = require('node:path');

const crypto = require('node:crypto');

const last4 = (v) => (v && v.length > 4 ? v.slice(-4) : '');
const EMPTY_REPOST = () => ({ targetPageId: '', targetPageToken: '', ollamaUrl: 'http://host.docker.internal:11434', key: '', region: '', phone: '', blockWords: 'chiyo, chiyo-aki, chiyoaki', model: 'llama3.2', pageName: 'Chiyo-Aki' });
const text = (v, max) => String(v || '').slice(0, max);

class Settings {
  constructor(dir) {
    this.file = path.join(dir, 'settings.json');
    this.data = { serperKey: '', wahaKey: '', repost: EMPTY_REPOST(), keys: [] };
    try {
      const v = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (v && typeof v === 'object') this.data = { serperKey: String(v.serperKey || ''), wahaKey: String(v.wahaKey || ''), repost: { ...EMPTY_REPOST(), ...Object.fromEntries(Object.entries(v.repost && typeof v.repost === 'object' ? v.repost : {}).filter(([k, x]) => k in EMPTY_REPOST() && typeof x === 'string' && x)) }, keys: Array.isArray(v.keys) ? v.keys.filter((k) => k && k.name) : [] };
    } catch { /* first start */ }
  }
  save() {
    try {
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
      fs.renameSync(tmp, this.file);
    } catch (e) { console.error('Could not save settings', e.message); }
  }
  // What the browser may see: never the full key.
  publicView() {
    return {
      serper: { set: !!this.data.serperKey, last4: last4(this.data.serperKey) },
      waha: { set: !!this.data.wahaKey, last4: last4(this.data.wahaKey) },
      reposts: {
        targetPageId: this.data.repost.targetPageId, ollamaUrl: this.data.repost.ollamaUrl,
        targetToken: { set: !!this.data.repost.targetPageToken, last4: last4(this.data.repost.targetPageToken) },
        connected: this.repostComplete(),
        region: this.data.repost.region, phone: this.data.repost.phone, blockWords: this.data.repost.blockWords, model: this.data.repost.model, pageName: this.data.repost.pageName,
      },
      keys: this.data.keys.map((k) => ({ name: k.name, set: !!k.value, last4: last4(k.value) })),
    };
  }
  serperKey() { return this.data.serperKey; }
  wahaKey() { return this.data.wahaKey; }
  // Facebook reposts: the details typed in Settings. They are sent to n8n; the browser only ever sees the last 4 characters.
  repost() { return this.data.repost; }
  repostKey() { return this.data.repost.key; }
  repostComplete() { const r = this.data.repost; return !!(r.targetPageId && r.targetPageToken); }
  // Region, phone number, words to remove and AI model used by the post maker (not secret)
  setPostPrefs(b) {
    const r = this.data.repost;
    if (typeof b.region === 'string') r.region = b.region.replace(/[^\p{L}\p{N} ,.'-]/gu, '').trim().slice(0, 60);
    if (typeof b.phone === 'string') r.phone = /^[+\d][\d\s().-]{5,28}$/.test(b.phone.trim()) ? b.phone.trim() : '';
    if (typeof b.blockWords === 'string') r.blockWords = b.blockWords.split(/[,\n]/).map((w) => w.trim()).filter(Boolean).slice(0, 30).join(', ').slice(0, 500);
    if (typeof b.pageName === 'string') r.pageName = b.pageName.replace(/[^\p{L}\p{N} .&'-]/gu, '').trim().slice(0, 40);
    if (typeof b.model === 'string' && /^[\w.\-:/]{1,80}$/.test(b.model.trim())) r.model = b.model.trim();
    this.save();
  }
  // Throws a plain-words error for values n8n would refuse anyway, so nothing half-saved is left behind.
  static checkRepost(r) {
    const bad = (m) => Object.assign(new Error(m), { status: 400 });
    const t = (v) => (typeof v === 'string' ? v.trim() : '');
    for (const [k, label] of [['targetPageId', 'Your page ID']]) if (t(r[k]) && !/^[\w.\-]{3,100}$/.test(t(r[k]))) throw bad(`${label} looks wrong. Use the number from the page's About section.`);
    for (const [k, label] of [['targetPageToken', 'Your page token']]) if (t(r[k]) && !/^\S{8,1500}$/.test(t(r[k]))) throw bad(`${label} looks wrong. Paste it without spaces or line breaks.`);
    if (t(r.ollamaUrl) && !/^https?:\/\/\S+$/i.test(t(r.ollamaUrl))) throw bad('The Ollama address must start with http:// or https://');
  }  update(body) {
    if (typeof body.serperKey === 'string' && body.serperKey.trim()) this.data.serperKey = body.serperKey.trim().slice(0, 300);
    if (typeof body.wahaKey === 'string' && body.wahaKey.trim()) this.data.wahaKey = body.wahaKey.trim().slice(0, 300);
    if (body.repost && typeof body.repost === 'object') {
      const r = body.repost;
      Settings.checkRepost(r);
      for (const k of ['targetPageId', 'targetPageToken']) if (typeof r[k] === 'string' && r[k].trim()) this.data.repost[k] = text(r[k].trim(), 1500);
      if (typeof r.ollamaUrl === 'string' && r.ollamaUrl.trim()) this.data.repost.ollamaUrl = text(r.ollamaUrl.trim().replace(/\/+$/, ''), 300);
      // The key that protects the n8n webhooks is made here once; the person never has to see or type it.
      if (!this.data.repost.key) this.data.repost.key = crypto.randomBytes(24).toString('hex');
    }
    // Removes the saved Facebook details (the key stays, because n8n remembers it)
    if (body.clearRepost === true) this.data.repost = { ...EMPTY_REPOST(), key: this.data.repost.key, region: this.data.repost.region, phone: this.data.repost.phone, blockWords: this.data.repost.blockWords, model: this.data.repost.model, pageName: this.data.repost.pageName };
    if (body.clearWaha === true) this.data.wahaKey = '';
    if (body.clearSerper === true) this.data.serperKey = '';
    if (Array.isArray(body.keys)) {
      const old = new Map(this.data.keys.map((k) => [k.name, k.value]));
      const seen = new Set();
      const next = [];
      for (const k of body.keys.slice(0, 30)) {
        const name = String((k && k.name) || '').trim().slice(0, 60);
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        const value = String((k && k.value) || '').trim().slice(0, 500) || old.get(name) || '';
        next.push({ name, value });
      }
      this.data.keys = next;
    }
    this.save();
  }
}

module.exports = { Settings };

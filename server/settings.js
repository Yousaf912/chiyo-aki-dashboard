// Keys and other secrets typed in the Settings screen. Stored only in ./data/settings.json on this computer.
const fs = require('node:fs');
const path = require('node:path');

const last4 = (v) => (v && v.length > 4 ? v.slice(-4) : '');

class Settings {
  constructor(dir) {
    this.file = path.join(dir, 'settings.json');
    this.data = { serperKey: '', keys: [] };
    try {
      const v = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (v && typeof v === 'object') this.data = { serperKey: String(v.serperKey || ''), keys: Array.isArray(v.keys) ? v.keys.filter((k) => k && k.name) : [] };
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
      keys: this.data.keys.map((k) => ({ name: k.name, set: !!k.value, last4: last4(k.value) })),
    };
  }
  serperKey() { return this.data.serperKey; }
  update(body) {
    if (typeof body.serperKey === 'string' && body.serperKey.trim()) this.data.serperKey = body.serperKey.trim().slice(0, 300);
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

// WhatsApp sales AI: chats live in the user's Postgres (through n8n). This app only calls the n8n webhooks.
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { request, parseJson } = require('./http-client');
const { toChatId, phoneOf } = require('./phone');
const { DemoChats } = require('./wa-demo');

class Whatsapp {
  constructor(dir, settings) {
    this.settings = settings;
    this.file = path.join(dir, 'offers.json');
    try { this.offers = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}; } catch { this.offers = {}; }
    this.demo = config.demo ? new DemoChats() : null;
  }
  saveOffers() { try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.offers)); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { console.error('Could not write offers', e.message); } }

  async call(method, p, { query, body } = {}) {
    const url = config.n8nBase + p + (query ? '?' + new URLSearchParams(query).toString() : '');
    let res;
    try { res = await request(method, url, { body, timeoutMs: 20000 }); }
    catch (e) {
      if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) throw new Error(`Cannot reach n8n at ${config.n8nBase}. Check that n8n is running and N8N_BASE_URL is correct.`);
      throw new Error('Could not talk to n8n: ' + e.message);
    }
    if (res.status === 404) throw new Error(`n8n does not know the webhook "${p}". Import "WhatsApp dashboard API" in n8n, run its table setup once and click Publish.`);
    const data = parseJson(res.text);
    if (res.status < 200 || res.status >= 300) throw new Error('The WhatsApp workflow stopped with an error: ' + ((data && data.message) || res.text.slice(0, 200) || 'status ' + res.status));
    if (data === null) throw new Error('The WhatsApp workflow answered with something unexpected. Open its latest execution in n8n to see why.');
    return data;
  }

  async chats() {
    const d = this.demo ? this.demo.list() : await this.call('GET', config.waChatsPath);
    return (Array.isArray(d.chats) ? d.chats : []).map((c) => this.shape(c));
  }
  shape(c) {
    const phone = phoneOf(c.id);
    return { ...c, phone, name: c.name || (phone ? '+' + phone : 'Unknown'), unread: Number(c.unread) || 0, hasName: !!c.name };
  }
  async chat(id) {
    const d = this.demo ? this.demo.get(id) : await this.call('GET', config.waMessagesPath, { query: { customerId: id } });
    const meta = d.meta || {};
    const phone = phoneOf(id);
    return {
      id, phone,
      name: meta.company_name || (d.profile && d.profile.whatsapp_name) || meta.whatsapp_name || (phone ? '+' + phone : 'Unknown'),
      meta: { ...meta, ai_enabled: meta.ai_enabled !== false }, profile: d.profile || {},
      messages: (Array.isArray(d.messages) ? d.messages : []).map((m) => ({ id: String(m.id), direction: m.direction, body: m.body, status: m.status, at: m.created_at })),
    };
  }
  async send(b) {
    const id = toChatId(b.customerId || b.phone);
    if (!id) throw Object.assign(new Error('That WhatsApp number does not look right. Use the country code and digits only, for example 18761234567.'), { status: 400 });
    const text = String(b.text || '').trim();
    if (!text) throw Object.assign(new Error('Write a message first.'), { status: 400 });
    const payload = { customerId: id, text, runId: String(b.runId || ''), name: String(b.name || ''), website: String(b.website || ''), country: String(b.country || '') };
    const r = this.demo ? this.demo.send(payload) : await this.call('POST', config.waSendPath, { body: payload });
    if (!r || r.ok !== true) throw Object.assign(new Error((r && r.error) || 'The message was not sent.'), { status: 502 });
    if (payload.runId) { this.offers[payload.runId] = { customerId: id, sentAt: r.sentAt || new Date().toISOString(), text }; this.saveOffers(); }
    return { ok: true, customerId: id, sentAt: r.sentAt };
  }
  async setAi(id, enabled) {
    const r = this.demo ? this.demo.setAi(id, enabled) : await this.call('POST', config.waAiPath, { body: { customerId: id, enabled: !!enabled } });
    return { ok: true, aiEnabled: r.aiEnabled !== false && !!r.aiEnabled };
  }
  // Gives n8n the WAHA key typed in Settings (both WhatsApp workflows read it from Postgres).
  async syncWaha() {
    if (this.demo) return { ok: true, demo: true };
    try { await this.call('POST', config.waConfigPath, { body: { wahaKey: this.settings.wahaKey() } }); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  }
  // Checks every link of the chain and says in plain words what is missing.
  async health() {
    const items = [];
    const add = (label, ok, detail) => items.push({ label, ok, detail });
    if (this.demo) return [{ label: 'Demo mode', ok: true, detail: 'Sample chats only. Nothing is sent.' }];
    add('WAHA key saved in Settings', !!this.settings.wahaKey(), this.settings.wahaKey() ? 'Saved' : 'Paste the WAHA key above and press Save.');
    let up = false;
    try { const r = await request('GET', config.n8nBase + '/healthz', { timeoutMs: 4000 }); up = r.status === 200; } catch { /* below */ }
    add('n8n reachable', up, up ? config.n8nBase : `Cannot reach ${config.n8nBase}. Check N8N_BASE_URL in .env.`);
    if (!up) return items;
    try { await this.call('GET', config.waChatsPath); add('Workflow "WhatsApp dashboard API" published', true, 'Chats webhook answers'); }
    catch (e) { add('Workflow "WhatsApp dashboard API" published', false, e.message); }
    try {
      const r = await request('GET', config.n8nBase + config.wahaIncomingPath, { timeoutMs: 6000 });
      const t = String(r.text || '');
      const registered = r.status !== 404 || /not registered for GET|POST/i.test(t);
      add('Sales AI v3 incoming link published', registered, registered ? config.wahaIncomingPath + ' is listening' : `n8n has no listener at ${config.wahaIncomingPath}. Publish the Sales AI v3 workflow, and unpublish the old v2 (two workflows cannot share this path).`);
    } catch (e) { add('Sales AI v3 incoming link published', false, e.message); }
    return items;
  }
  // Deletes the chat, the AI memory and the saved profile of one customer (an opted-out customer's profile stays so the opt-out is respected).
  async remove(id) {
    const r = this.demo ? this.demo.remove(id) : await this.call('POST', config.waDeletePath, { body: { customerId: id } });
    if (!r || r.ok !== true) throw Object.assign(new Error('The chat could not be deleted.'), { status: 502 });
    for (const [run, o] of Object.entries(this.offers)) if (o.customerId === id) delete this.offers[run];
    this.saveOffers();
    return { ok: true, messages: r.messages || 0, memory: r.memory || 0, profileDeleted: !!r.profileDeleted };
  }
  async markRead(id) {
    if (this.demo) this.demo.read(id); else await this.call('POST', config.waReadPath, { body: { customerId: id } });
    return { ok: true };
  }
}
module.exports = { Whatsapp };

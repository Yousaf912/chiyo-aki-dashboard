// In-memory WhatsApp chats for demo mode and for the mock n8n used in tests. Nothing is really sent.
const { toChatId } = require('./phone');

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();

class DemoChats {
  constructor({ autoReply = true, replyDelayMs = 2500 } = {}) {
    this.autoReply = autoReply; this.replyDelayMs = replyDelayMs;
    this.seq = 100; this.chats = new Map();
    const seed = (id, meta, msgs, unread) => {
      this.chats.set(id, { meta: { id, ai_enabled: true, ...meta }, profile: meta.profile || {}, messages: msgs.map(([d, b, m], i) => ({ id: ++this.seq, direction: d, body: b, status: 'sent', created_at: ago(m) })), lastRead: unread ? ago(10000) : new Date().toISOString() });
    };
    seed('18765550142@c.us', { company_name: 'Kingston Auto Traders', country: 'Jamaica', website: 'https://kingstonautotraders.example', whatsapp_name: 'Andre',
      profile: { sales_stage: 'negotiation', customer_status: 'warm', customer_type: 'dealer', preferred_vehicle: 'Toyota Hilux 2019-2021 diesel', fuel_type: 'Diesel', quantity: 3, destination_country: 'Jamaica', destination_port: 'Kingston', purchase_timeline: 'within 2 months', buying_signal: 'asked about shipping cost', last_objection: 'price' } },
      [['out', 'Hello, this is Muhammad from Chiyo Aki. We have Toyota Hilux diesel units ready for Jamaica. Would you like the list?', 190], ['in', 'Hi. Yes please, what year are they?', 150], ['ai', 'They are 2019 to 2021, low mileage. How many units are you looking for?', 149], ['in', 'Maybe 3. What is the best price landed in Kingston?', 40]], true);
    seed('18765550177@c.us', { company_name: 'Montego Bay Motors', country: 'Jamaica', website: 'https://mobaymotors.example', whatsapp_name: '', profile: { sales_stage: 'qualification', customer_status: 'new' } },
      [['out', 'Hello, Chiyo Aki here. We export Japanese used vehicles to Jamaica. Can I send you our current stock?', 1500], ['in', 'Not now thanks', 1400]], false);
  }
  list() {
    const chats = [...this.chats.values()].map((c) => {
      const last = c.messages[c.messages.length - 1];
      const p = c.profile || {};
      return { id: c.meta.id, name: c.meta.company_name || c.meta.whatsapp_name || '', company_name: c.meta.company_name || null, website: c.meta.website || null, country: c.meta.country || null,
        ai_enabled: c.meta.ai_enabled, source_run_id: c.meta.source_run_id || null, sales_stage: p.sales_stage || null, customer_status: p.customer_status || null, do_not_contact: !!p.do_not_contact,
        last_body: last ? last.body : null, last_direction: last ? last.direction : null, last_at: last ? last.created_at : null,
        unread: c.messages.filter((m) => m.direction === 'in' && m.created_at > c.lastRead).length };
    });
    chats.sort((a, b) => String(b.last_at).localeCompare(String(a.last_at)));
    return { chats };
  }
  get(id) {
    const c = this.chats.get(id);
    if (!c) return { meta: {}, profile: {}, messages: [] };
    return { meta: c.meta, profile: c.profile, messages: c.messages.slice(-300) };
  }
  ensure(id, extra = {}) {
    if (!this.chats.has(id)) this.chats.set(id, { meta: { id, ai_enabled: true }, profile: {}, messages: [], lastRead: new Date().toISOString() });
    const c = this.chats.get(id);
    for (const [k, v] of Object.entries(extra)) if (v) c.meta[k] = v;
    return c;
  }
  push(c, direction, body) { const m = { id: ++this.seq, direction, body, status: 'sent', created_at: new Date().toISOString() }; c.messages.push(m); return m; }
  send(b) {
    const id = toChatId(b.customerId || b.phone);
    const text = String(b.text || '').trim();
    if (!id) return { ok: false, error: 'That WhatsApp number does not look right. Use the country code and digits only, for example 18761234567.' };
    if (!text) return { ok: false, error: 'Write a message first.' };
    const c = this.ensure(id, { company_name: b.name, website: b.website, country: b.country, source_run_id: b.runId });
    if (c.profile.do_not_contact) return { ok: false, error: 'This customer asked not to be contacted, so the message was not sent.' };
    const m = this.push(c, 'out', text); c.lastRead = m.created_at;
    if (this.autoReply) this.simulate(id);
    return { ok: true, customerId: id, messageId: String(m.id), sentAt: m.created_at };
  }
  simulate(id) {
    setTimeout(() => {
      const c = this.chats.get(id); if (!c) return;
      this.push(c, 'in', 'Thanks, what is the price for the first one?');
      if (!c.meta.ai_enabled) return;
      setTimeout(() => { if (c.meta.ai_enabled) this.push(c, 'ai', 'Hi, I will send you the exact price with shipping to Kingston shortly. Which port do you prefer?'); }, this.replyDelayMs);
    }, this.replyDelayMs);
  }
  setAi(id, enabled) { const c = this.ensure(id); c.meta.ai_enabled = !!enabled; return { ok: true, aiEnabled: c.meta.ai_enabled }; }
  remove(id) { const had = this.chats.get(id); this.chats.delete(id); return { ok: true, messages: had ? had.messages.length : 0, memory: had ? 2 : 0, profileDeleted: !!had }; }
  read(id) { const c = this.chats.get(id); if (c) c.lastRead = new Date().toISOString(); return { ok: true }; }
}
module.exports = { DemoChats };

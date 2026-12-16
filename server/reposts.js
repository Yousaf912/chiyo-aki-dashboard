// Facebook reposts: the n8n workflow "Facebook reposts" reads the company page, writes a caption with Ollama
// and publishes on your page. This class only talks to that workflow (status, settings, run, approve / reject).
// The page IDs, tokens and key are typed in Settings, stay on this server and are sent to n8n; the browser never sees them.
const config = require('./config');
const { request, parseJson } = require('./http-client');
const { RepostsDemo } = require('./reposts-demo');

const MODES = ['dryrun', 'approval', 'auto'];

class Reposts {
  constructor(settings) {
    this.settings = settings;
    this.demo = config.demo ? new RepostsDemo() : null;
  }
  fail(status, message) { return Object.assign(new Error(message), { status }); }
  key() { return this.settings.repostKey(); }

  async call(method, name, body, timeoutMs) {
    if (this.demo) return this.demo.handle(method, name, body || {});
    const url = `${config.n8nBase}${config.repostPath}-${name}?key=${encodeURIComponent(this.key())}`;
    let res;
    try { res = await request(method, url, { body: method === 'POST' ? (body || {}) : undefined, timeoutMs }); }
    catch (e) {
      if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) throw this.fail(502, `Cannot reach n8n at ${config.n8nBase}. Check that n8n is running.`);
      if (e.code === 'ETIMEDOUT') throw this.fail(504, 'n8n took too long to answer. If Ollama is slow, wait a minute and try again.');
      throw this.fail(502, 'Could not talk to n8n: ' + e.message);
    }
    if (res.status === 404) throw this.fail(502, `n8n does not know the webhook "fbrepost-${name}". Import the "Facebook reposts" workflow and switch it to Active (Publish).`);
    if (res.status >= 500) throw this.fail(502, 'The Facebook reposts workflow stopped with an error. Open its latest execution in n8n to see why. If it says the key is wrong (for example the workflow was imported again), press Save in Settings > Facebook reposts to send the details again.');
    let d = parseJson(res.text); if (Array.isArray(d)) d = d[0];
    if (res.status < 200 || res.status >= 300 || !d) throw this.fail(502, 'n8n answered without usable data. Open the latest execution of the Facebook reposts workflow.');
    return d;
  }

  // Sends the saved Facebook details to n8n (the same way the WAHA key is sent). Never throws.
  async sync(opts = {}) {
    const r = this.settings.repost();
    if (this.demo) return { ok: true, demo: true };
    if (!r.key) return { ok: false, error: 'Nothing saved yet.' };
    const body = opts.clear ? { clear: true } : { sourcePageId: r.sourcePageId, sourcePageToken: r.sourcePageToken, targetPageId: r.targetPageId, targetPageToken: r.targetPageToken, ollamaUrl: r.ollamaUrl };
    try {
      const d = await this.call('POST', 'config', body, 20000);
      return d && d.ok === false ? { ok: false, error: d.error || 'n8n did not accept the details.' } : { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  }

  // "Check Facebook connection": n8n tries both pages and Ollama and says which one fails.
  async check() {
    if (!this.settings.repostComplete()) return { ok: false, items: [{ label: 'Facebook details', ok: false, detail: 'Fill in both page IDs and tokens above and press Save first.' }] };
    const d = await this.call('POST', 'check', {}, 90000);
    return { ok: !!d.ok, items: Array.isArray(d.items) ? d.items.slice(0, 10).map((i) => ({ label: String(i.label || ''), ok: i.ok === true, detail: String(i.detail || '') })) : [] };
  }

  status() { return this.call('GET', 'status', null, 20000); }

  // Only known settings are passed on; n8n checks the values again.
  saveSettings(b) {
    const out = {};
    if (typeof b.enabled === 'boolean') out.enabled = b.enabled;
    if (MODES.includes(b.mode)) out.mode = b.mode;
    for (const k of ['maxAgeHours', 'maxPostsPerRun']) if (b[k] !== undefined && Number.isFinite(Number(b[k]))) out[k] = Number(b[k]);
    if (typeof b.requirePhoto === 'boolean') out.requirePhoto = b.requirePhoto;
    for (const k of ['keywordFilter', 'defaultHashtags']) if (b[k] !== undefined) out[k] = Array.isArray(b[k]) ? b[k].map(String).slice(0, 40) : String(b[k]).slice(0, 1000);
    if (typeof b.contactLine === 'string') out.contactLine = b.contactLine.slice(0, 300);
    if (typeof b.ollamaModel === 'string') out.ollamaModel = b.ollamaModel.slice(0, 80);
    return this.call('POST', 'settings', out, 20000);
  }

  // The workflow answers at once and keeps working; the screen watches "lastRun" in the status.
  run() { return this.call('POST', 'run', {}, 20000); }

  decide(b) {
    const sourceId = String(b.sourceId || '').slice(0, 120);
    if (!sourceId) throw this.fail(400, 'Choose a post first.');
    if (!['approve', 'reject'].includes(b.action)) throw this.fail(400, 'Unknown action.');
    const body = { action: b.action, sourceId };
    if (b.action === 'approve' && typeof b.finalText === 'string') body.finalText = b.finalText.slice(0, 4000);
    return this.call('POST', 'approve', body, 120000); // publishing a photo can take a while
  }
}

module.exports = { Reposts };

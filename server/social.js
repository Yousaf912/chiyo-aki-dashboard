// Social media leads: the search runs in n8n (workflow "Social media leads (SearXNG)").
// This class starts a run, keeps its progress while the dashboard page is closed, and reads the saved leads.
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { request, parseJson } = require('./http-client');

const PLATFORMS = ['facebook', 'instagram', 'tiktok'];
const AGES = [7, 14, 30, 60, 90, 180];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (v, n) => String(v == null ? '' : v).replace(/[\r\n"]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v, max, n) => (Array.isArray(v) ? v : String(v || '').split(/[\n,]+/)).map((x) => clean(x, n)).filter(Boolean).slice(0, max);

class Social {
  constructor(dir) {
    this.file = path.join(dir, 'social-runs.json');
    try { this.history = JSON.parse(fs.readFileSync(this.file, 'utf8')) || []; } catch { this.history = []; }
    this.current = null;
    this.demoLeads = null;
  }
  save() { try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.history.slice(0, 20))); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { console.error('Could not write social runs', e.message); } }
  fail(status, message) { return Object.assign(new Error(message), { status }); }

  status() { return { run: this.current, history: this.history.slice(0, 10), searxUrl: config.searxUrl, demo: !!config.demo }; }

  validate(b) {
    const country = clean(b.country, 60);
    const models = list(b.models, 20, 60);
    const areas = list(b.areas, 10, 60);
    const platforms = list(b.platforms, 6, 20).map((p) => p.toLowerCase()).filter((p) => PLATFORMS.includes(p));
    const classifiedSites = list(b.classifiedSites, 6, 80).map((s) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]).filter((s) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(s));
    const maxAgeDays = AGES.includes(Number(b.maxAgeDays)) ? Number(b.maxAgeDays) : 30;
    if (!country) throw this.fail(400, 'Choose a country first.');
    if (!platforms.length && !classifiedSites.length) throw this.fail(400, 'Choose at least one platform.');
    const generalSearch = b.generalSearch !== false;
    if (!models.length && !generalSearch) throw this.fail(400, 'Choose at least one vehicle model, or turn on "Also search for dealers without a model".');
    return { country, areas, models, platforms, classifiedSites, maxAgeDays, includeUndated: b.includeUndated !== false, generalSearch };
  }

  async start(body) {
    if (this.current && this.current.status === 'running') throw this.fail(409, 'A social media search is already running. Wait for it to finish.');
    const params = this.validate(body || {});
    const run = { id: 'soc-' + Date.now().toString(36), status: 'running', startedAt: new Date().toISOString(), finishedAt: null, params, summary: null, error: '' };
    this.current = run;
    (config.demo ? this.runDemo(run) : this.runN8n(run)).catch((e) => this.finish(run, null, e.message || 'The search failed.'));
    return run;
  }

  finish(run, summary, error) {
    run.status = error ? 'failed' : 'completed'; run.finishedAt = new Date().toISOString(); run.summary = summary; run.error = error || '';
    this.history.unshift({ id: run.id, status: run.status, startedAt: run.startedAt, finishedAt: run.finishedAt, params: run.params, summary, error: run.error });
    this.save();
  }

  async runN8n(run) {
    const body = { ...run.params, runId: run.id, searxUrl: config.searxUrl };
    let res;
    try { res = await request('POST', config.n8nBase + config.socialRunPath, { body, timeoutMs: 0 }); }
    catch (e) {
      if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) return this.finish(run, null, `Cannot reach n8n at ${config.n8nBase}. Check that n8n is running.`);
      return this.finish(run, null, 'Could not talk to n8n: ' + e.message);
    }
    if (res.status === 404) return this.finish(run, null, 'n8n does not know the webhook "social-run". Import the "Social media leads (SearXNG)" workflow and click Publish.');
    let d = parseJson(res.text); if (Array.isArray(d)) d = d[0];
    if (res.status < 200 || res.status >= 300 || !d) return this.finish(run, null, 'The workflow stopped with an error in n8n. Open its latest execution to see which node failed (usually a Google Sheets credential).');
    if (d.ok === false) return this.finish(run, null, d.error || 'The search failed.');
    this.finish(run, d, '');
  }

  async runDemo(run) {
    await wait(4500);
    const leads = this.sampleLeads();
    const q = run.params.models.length * run.params.platforms.length + run.params.platforms.length;
    this.finish(run, { ok: true, queries: q, failedQueries: 0, rawResults: 63, found: leads.length, added: leads.length, skippedExisting: 0, dated: leads.filter((l) => l.postDate !== 'Not shown').length, undated: leads.filter((l) => l.postDate === 'Not shown').length, tooOld: 9, notRelevant: 31, privateSellers: 6, wrongSite: 4, duplicates: 3, capped: false, unresponsive: [],
      sample: leads.slice(0, 3).map((l) => ({ page_name: l.pageName, platform: l.platform, post_date: l.postDate, post_url: l.postUrl })) }, '');
  }

  sampleLeads() {
    if (this.demoLeads) return this.demoLeads;
    const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    const mk = (pageName, platform, profileUrl, postUrl, age, models, matchType, snippet, phone) => ({ foundAt: day(0) + ' 10:00', platform, pageName, profileUrl, postUrl, postDate: age == null ? 'Not shown' : day(age), ageDays: age, dateSource: age == null ? 'none' : 'text', models, matchType, country: 'Jamaica', region: 'Kingston', snippet, phone: phone || '', email: '', query: '', status: 'New', runId: 'demo', key: postUrl });
    this.demoLeads = [
      mk('Fast Lane Motors', 'Facebook', 'https://www.facebook.com/fastlanemotors', 'https://www.facebook.com/fastlanemotors/posts/pfbid0demo1', 1, 'Toyota Aqua', 'Sells this model', 'Just arrived! Toyota Aqua 2022 hybrid, Kingston. Call +1 876 555 0142', '+1 876 555 0142'),
      mk('Island Autos JA', 'Instagram', 'https://www.instagram.com/islandautosja/', 'https://www.instagram.com/p/demo2/', 3, 'Nissan Note', 'Sells this model', 'Nissan Note e-Power in stock. Japanese imports weekly. DM to buy.', ''),
      mk('Jam Cars', 'TikTok', 'https://www.tiktok.com/@jamcars', 'https://www.tiktok.com/@jamcars/video/123', 6, 'Toyota Aqua', 'Mentions this model', 'Used car dealer Kingston: Toyota Aqua and hybrid imports', ''),
      mk('Kingston Car Hub', 'Facebook', 'https://www.facebook.com/kingstoncarhub', 'https://www.facebook.com/kingstoncarhub/posts/pfbid0demo4', 12, '', 'Might need it', 'Used car dealership Kingston, Honda Fit and Suzuki Swift imports', '8765550177'),
      mk('Palm Motors', 'Facebook', 'https://www.facebook.com/palmmotors', 'https://www.facebook.com/palmmotors/posts/pfbid0demo5', null, 'Nissan Note', 'Mentions this model', 'Palm Motors car dealer: Nissan Note available now', ''),
    ];
    return this.demoLeads;
  }

  async leads() {
    if (config.demo) { const l = this.sampleLeads(); return { ok: true, total: l.length, leads: l }; }
    let res;
    try { res = await request('GET', config.n8nBase + config.socialLeadsPath, { timeoutMs: 60000 }); }
    catch (e) {
      if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) throw this.fail(502, `Cannot reach n8n at ${config.n8nBase}. Check that n8n is running.`);
      throw this.fail(502, 'Could not talk to n8n: ' + e.message);
    }
    if (res.status === 404) throw this.fail(502, 'n8n does not know the webhook "social-leads". Import the "Social media leads (SearXNG)" workflow and click Publish.');
    let d = parseJson(res.text); if (Array.isArray(d)) d = d[0];
    if (res.status < 200 || res.status >= 300 || !d) throw this.fail(502, 'The leads workflow stopped with an error. Open its latest execution in n8n to see why (usually the Google Sheets credential).');
    if (d.ok === false) throw this.fail(422, d.error || 'The leads could not be read.');
    return d;
  }

  // Asks SearXNG one test question, from the dashboard container, and explains what went wrong if it fails.
  async health() {
    const url = config.searxUrl;
    if (config.demo) return { ok: true, url, results: 18, note: 'Demo mode: no real check was made.' };
    let res;
    try { res = await request('GET', url + '/search?q=toyota+aqua+dealer+kingston&format=json', { timeoutMs: 30000 }); }
    catch (e) {
      const refused = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT'].includes(e.code);
      return { ok: false, url, error: refused ? `The dashboard cannot reach SearXNG at ${url}. Start it first (docker compose up -d in the searxng folder) and check the port.` : 'Could not talk to SearXNG: ' + e.message };
    }
    if (res.status === 403) return { ok: false, url, error: 'SearXNG answered 403. Its JSON format is switched off. Use the settings.yml from the searxng folder (it contains "formats: [html, json]"), then restart SearXNG.' };
    const d = parseJson(res.text);
    if (res.status < 200 || res.status >= 300 || !d) return { ok: false, url, error: `SearXNG answered with status ${res.status} and no JSON. Check its logs: docker compose logs searxng.` };
    const n = (d.results || []).length;
    const bad = (d.unresponsive_engines || []).map((x) => (Array.isArray(x) ? x.join(': ') : String(x)));
    if (!n) return { ok: false, url, error: 'SearXNG works but returned no results. The search engines may be blocking it right now' + (bad.length ? ' (' + bad.slice(0, 4).join('; ') + ')' : '') + '. Wait a few minutes and test again.' };
    return { ok: true, url, results: n, unresponsive: bad.slice(0, 6) };
  }
}
module.exports = { Social };

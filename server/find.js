// "Find customers": region lookup, customer searches (runs in n8n) and the saved customers list.
const crypto = require('node:crypto');
const config = require('./config');
const { request, parseJson } = require('./http-client');

const STEPS = [
  { key: 'plan', title: 'Prepare the searches' },
  { key: 'search', title: 'Search Google Maps' },
  { key: 'contacts', title: 'Find websites and contacts' },
  { key: 'save', title: 'Save to Google Sheet' },
].map((s) => ({ ...s, state: 'pending', detail: '' }));

const publicRun = (r) => { const { token, ...rest } = r; return rest; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function explain(err, status, text, webhookPath) {
  const body = parseJson(text) || {};
  if (err) {
    if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(err.code)) return `Cannot reach n8n at ${config.n8nBase}. Check that n8n is running and N8N_BASE_URL is correct.`;
    return 'Could not talk to n8n: ' + err.message;
  }
  if (status === 404 && webhookPath && webhookPath.startsWith('/webhook-test/')) {
    return 'The n8n test webhook is not listening. In n8n, click "Execute workflow" for this webhook, then retry it from the dashboard. Test webhooks are temporary and accept only one request per listen.';
  }
  if (status === 404) return 'n8n does not know this webhook. Import the "Find customers" workflow, check the webhook path, switch it to Active (toggle at the top right), and try again.';
  return 'The workflow stopped with an error: ' + (body.message || String(text || '').slice(0, 300) || 'status ' + status);
}

const domainOf = (u) => { try { return new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

class Find {
  constructor(store, settings) {
    this.store = store;
    this.settings = settings;
    this.file = require('node:path').join(store.dir, 'find-runs.json');
    this.demoFile = require('node:path').join(store.dir, 'demo-customers.json');
    this.runs = store.read(this.file);
    for (const r of this.runs) {
      if (r.status === 'running') {
        r.status = 'failed'; r.finishedAt = new Date().toISOString();
        r.error = 'The app was restarted while this search was running. If the workflow finished in n8n, the customers are in your Google Sheet.';
        const open = r.steps.find((s) => s.state === 'running'); if (open) open.state = 'failed';
      }
    }
    this.saveRuns();
    this.cache = { at: 0, rows: null };
    this.lastSheet = { ok: null, error: '' };
    this.demoAdded = config.demo ? store.read(this.demoFile) : [];
  }

  saveRuns() { this.runs = this.runs.slice(0, 50); this.store.write(this.file, this.runs); }
  list() { return this.runs.map(publicRun); }
  active() { return this.runs.find((r) => r.status === 'running'); }
  raw(id) { return this.runs.find((r) => r.id === id); }

  // ---- regions of a country (one quick AI call in n8n)
  async regions(country) {
    if (config.demo) {
      await wait(900);
      const demo = require('./demo-regions.json');
      return demo[country.toLowerCase()] || demo.default;
    }
    let res;
    try { res = await request('POST', config.n8nBase + config.regionsPath, { body: { country }, timeoutMs: 120000 }); }
    catch (err) { throw new Error(explain(err, null, '', config.regionsPath)); }
    if (res.status < 200 || res.status >= 300) throw new Error(explain(null, res.status, res.text, config.regionsPath));
    let data = parseJson(res.text); if (Array.isArray(data)) data = data[0];
    const list = data && Array.isArray(data.regions) ? data.regions.map((x) => String(x).trim()).filter(Boolean) : [];
    if (!list.length) throw new Error('The workflow did not return any regions. Try again or add places by hand.');
    return [...new Set(list)];
  }

  // ---- runs
  start(params) {
    const run = {
      id: 'find-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'),
      token: crypto.randomBytes(12).toString('hex'),
      country: params.country, regions: params.regions, queries: params.queries, max: params.max, mode: params.mode,
      myDealersCount: params.myDealers.length,
      status: 'running', startedAt: new Date().toISOString(), finishedAt: null, error: '',
      steps: STEPS.map((s) => ({ ...s })), summary: null,
    };
    run.steps[0].state = 'running';
    this.runs.unshift(run); this.saveRuns();
    (config.demo ? this.runDemo(run, params) : this.runN8n(run, params)).catch((e) => this.fail(run, 'Unexpected error: ' + e.message));
    return publicRun(run);
  }

  progress(id, token, { step, detail }) {
    const run = this.raw(id);
    if (!run || run.token !== token) return false;
    const i = run.steps.findIndex((s) => s.key === step);
    if (i < 0 || run.status !== 'running') return true;
    for (let k = 0; k <= i; k++) if (run.steps[k].state !== 'done') run.steps[k].state = 'done';
    if (detail) run.steps[i].detail = String(detail).slice(0, 200);
    const next = run.steps[i + 1]; if (next && next.state === 'pending') next.state = 'running';
    this.saveRuns(); return true;
  }

  fail(run, message) {
    run.status = 'failed'; run.finishedAt = new Date().toISOString(); run.error = message;
    const open = run.steps.find((s) => s.state === 'running') || run.steps.find((s) => s.state === 'pending');
    if (open) open.state = 'failed';
    this.saveRuns();
  }

  complete(run, summary) {
    run.status = 'completed'; run.finishedAt = new Date().toISOString();
    for (const s of run.steps) if (s.state !== 'done') s.state = 'done';
    run.summary = summary; this.cache.at = 0; this.saveRuns();
  }

  async runN8n(run, params) {
    const body = {
      runId: run.id, country: params.country, regions: params.regions, queries: params.queries, max: params.max,
      mode: params.mode, myDealers: params.myDealers, serperKey: this.settings.serperKey(),
      callbackUrl: `${config.callbackBase}/api/find-runs/${run.id}/progress?token=${run.token}`,
    };
    let res;
    try { res = await request('POST', config.n8nBase + config.findPath, { body, timeoutMs: 0 }); }
    catch (err) { return this.fail(run, explain(err, null, '', config.findPath)); }
    if (res.status < 200 || res.status >= 300) return this.fail(run, explain(null, res.status, res.text, config.findPath));
    let data = parseJson(res.text); if (Array.isArray(data)) data = data[0];
    if (!data || typeof data !== 'object' || data.ok === undefined) return this.fail(run, 'n8n finished but did not return a summary. Check that the last node of the run branch is "Respond With Summary".');
    if (data.ok === false) return this.fail(run, data.error || 'The search failed.');
    this.complete(run, { found: data.found || 0, added: data.added || 0, skippedExisting: data.skippedExisting || 0, skippedMine: data.skippedMine || 0, searches: data.searches || 0, queries: data.queries || [] });
  }

  async runDemo(run, params) {
    const sample = require('./demo-customers.json');
    const details = [`${params.regions.length} places, 12 search phrases`, '3 new customers, 8 known ones skipped (12 searches)', '3 customers checked for websites and contacts', '3 customers added to the sheet'];
    for (let i = 0; i < 4; i++) { await wait(1500); this.progress(run.id, run.token, { step: run.steps[i].key, detail: details[i] }); }
    await wait(400);
    const have = new Set([...sample, ...this.demoAdded].map((c) => c.id));
    const fresh = [
      ['Harbour View Motors', 'Harbour View', '876-555-0142'], ['Northside Auto Traders', 'Ocho Rios', '876-555-0178'],
      ['Crown Point Vehicle Imports', 'Mandeville', '876-555-0119'],
    ].map(([name, region, phone], i) => ({
      id: 'demo-' + domainOf(name.toLowerCase().replace(/\s/g, '') + '.com'), name, country: params.country, region, address: region + ', ' + params.country,
      phone, website: 'https://' + name.toLowerCase().replace(/[^a-z]/g, '') + '.com', rating: 4.1 + i * 0.2, reviews: 20 + i * 11, category: 'Used car dealer',
      query: (params.queries[0] || 'used car dealers') + ' / ' + region, status: 'found on website', email: 'info@' + name.toLowerCase().replace(/[^a-z]/g, '') + '.com', whatsapp: '', brands: 'Toyota, Honda', socialLinks: '', foundAt: new Date().toISOString(),
    })).filter((c) => !have.has(c.id));
    this.demoAdded.push(...fresh); this.store.write(this.demoFile, this.demoAdded);
    this.complete(run, { found: 41, added: fresh.length, skippedExisting: 5, skippedMine: 3, searches: 12, queries: params.queries.length ? params.queries : ['used car dealers', 'car importers', 'Japanese used car dealers'] });
  }

  // ---- customers saved in the Google Sheet "Customers" (read through the n8n "customers-list" webhook)
  async customers(force = false) {
    if (!force && this.cache.rows && Date.now() - this.cache.at < config.resultsCacheMs) return this.cache.rows;
    let rows = [];
    if (config.demo) {
      rows = [...require('./demo-customers.json'), ...this.demoAdded];
      this.lastSheet = { ok: true, error: '' };
    } else {
      try {
        const res = await request('GET', config.n8nBase + config.customersPath, { timeoutMs: 60000 });
        if (res.status < 200 || res.status >= 300) throw new Error(explain(null, res.status, res.text, config.customersPath));
        let data = parseJson(res.text); if (Array.isArray(data)) data = data[0];
        rows = data && Array.isArray(data.customers) ? data.customers.filter((c) => c && (c.name || c.website)) : [];
        this.lastSheet = { ok: true, error: '' };
      } catch (err) {
        this.lastSheet = { ok: false, error: err.code ? explain(err, null, '', config.customersPath) : err.message };
        rows = null;
      }
    }
    const out = { rows: (rows || []).map((c, i) => ({ ...c, id: c.id || 'row-' + (i + 1) })), ok: rows !== null, error: rows === null ? this.lastSheet.error : '' };
    out.rows.sort((a, b) => String(b.foundAt || '').localeCompare(String(a.foundAt || '')));
    this.cache = { at: Date.now(), rows: out };
    return out;
  }
}

module.exports = { Find, domainOf };

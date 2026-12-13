// Starts n8n runs, follows their progress, and reads saved results back through n8n.
const crypto = require('node:crypto');
const config = require('./config');
const { request, parseJson } = require('./http-client');
const { summarize } = require('./summary');

const STEP_TEMPLATE = (saveToSheet) => [
  { key: 'crawl', title: 'Crawl website pages' },
  { key: 'analyse', title: 'Analyse business with AI' },
  { key: 'match', title: 'Match with our stock' },
  { key: 'save', title: saveToSheet ? 'Save to Google Sheet' : 'Save result in this app' },
].map((s) => ({ ...s, state: 'pending', detail: '' }));

const publicRun = (r) => { const { token, ...rest } = r; return rest; };

function explainN8nError(err, status, bodyText) {
  const body = parseJson(bodyText) || {};
  if (err) {
    if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
      return `Cannot reach n8n at ${config.n8nBase}. Check that n8n is running and N8N_BASE_URL is correct.`;
    }
    return 'Could not talk to n8n: ' + err.message;
  }
  if (status === 404) {
    return 'n8n does not know this webhook. Open the workflow in n8n, check the Run webhook path is "website-data-run", and switch the workflow to Active (toggle at the top right).';
  }
  const msg = body.message || bodyText.slice(0, 300) || 'n8n answered with status ' + status;
  return 'The workflow stopped with an error: ' + msg;
}

class Runs {
  constructor(store) {
    this.store = store;
    this.cache = { at: 0, results: null };
    this.lastSheet = { ok: null, error: '', at: 0 };
  }

  list() { return this.store.runs.map(publicRun); }
  get(id) { const r = this.store.runs.find((x) => x.id === id); return r ? publicRun(r) : null; }
  raw(id) { return this.store.runs.find((x) => x.id === id); }
  active() { return this.store.runs.find((r) => r.status === 'running'); }

  start({ clientName, websiteUrl, country, saveToSheet }) {
    const run = {
      id: 'run-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'),
      token: crypto.randomBytes(12).toString('hex'),
      clientName, websiteUrl, country, saveToSheet,
      status: 'running',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      error: '',
      resultId: null,
      summary: null,
      steps: STEP_TEMPLATE(saveToSheet),
    };
    run.steps[0].state = 'running';
    this.store.addRun(run);
    (config.demo ? this.executeDemo(run) : this.executeN8n(run)).catch((e) => this.fail(run, 'Unexpected error: ' + e.message));
    return publicRun(run);
  }

  progress(id, token, { step, detail }) {
    const run = this.raw(id);
    if (!run || run.token !== token) return false;
    const i = run.steps.findIndex((s) => s.key === step);
    if (i < 0 || run.status !== 'running') return true;
    for (let k = 0; k <= i; k++) if (run.steps[k].state !== 'done') run.steps[k].state = 'done';
    if (detail) run.steps[i].detail = String(detail).slice(0, 200);
    const next = run.steps[i + 1];
    if (next && next.state === 'pending') next.state = 'running';
    this.store.saveRuns();
    return true;
  }

  fail(run, message) {
    run.status = 'failed';
    run.finishedAt = new Date().toISOString();
    run.error = message;
    const open = run.steps.find((s) => s.state === 'running') || run.steps.find((s) => s.state === 'pending');
    if (open) open.state = 'failed';
    this.store.saveRuns();
  }

  complete(run, result) {
    run.status = 'completed';
    run.finishedAt = new Date().toISOString();
    for (const s of run.steps) if (s.state !== 'done') s.state = 'done';
    result.runId = result.runId || run.id;
    result.savedAt = result.savedAt || run.finishedAt;
    result.country = result.country || run.country;
    run.resultId = result.runId;
    run.summary = summarize(result, run.resultId);
    if (!run.steps[2].detail) run.steps[2].detail = `${run.summary.offerItems} units recommended`;
    if (!run.saveToSheet || config.demo) {
      this.store.addLocalResult({ ...result, _source: config.demo ? 'demo' : 'local' });
    }
    this.cache.at = 0;
    this.store.saveRuns();
  }

  async executeN8n(run) {
    const url = config.n8nBase + config.runPath;
    const body = {
      runId: run.id,
      clientName: run.clientName,
      websiteUrl: run.websiteUrl,
      country: run.country,
      saveToSheet: run.saveToSheet,
      callbackUrl: `${config.callbackBase}/api/runs/${run.id}/progress?token=${run.token}`,
    };
    let res;
    try { res = await request('POST', url, { body, timeoutMs: 0 }); }
    catch (err) { return this.fail(run, explainN8nError(err)); }
    if (res.status < 200 || res.status >= 300) return this.fail(run, explainN8nError(null, res.status, res.text));
    let data = parseJson(res.text);
    if (Array.isArray(data)) data = data[0];
    if (!data || typeof data !== 'object' || !data.client) {
      return this.fail(run, 'n8n finished but did not return a result. Make sure the last node of the run branch is "Respond With Result".');
    }
    this.complete(run, data);
  }

  async executeDemo(run) {
    const sample = require('./demo-result.json');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const details = ['6 pages read', 'Dealer, confidence high, 6 vehicles found', '7 of 96 units recommended', 'Saved'];
    for (let i = 0; i < 4; i++) {
      await wait(1800);
      this.progress(run.id, run.token, { step: run.steps[i].key, detail: details[i] });
    }
    await wait(500);
    const result = JSON.parse(JSON.stringify(sample));
    result.client = run.clientName; result.website = run.websiteUrl; result.country = run.country;
    result.runId = run.id; result.savedAt = new Date().toISOString();
    this.complete(run, result);
  }

  // ---- results (saved in the Google Sheet, read through the n8n "results" webhook)
  async fetchSheet() {
    if (config.demo) { this.lastSheet = { ok: true, error: '', at: Date.now() }; return [require('./demo-result.json')]; }
    try {
      const res = await request('GET', config.n8nBase + config.resultsPath, { timeoutMs: 60000 });
      if (res.status < 200 || res.status >= 300) throw new Error(explainN8nError(null, res.status, res.text));
      let data = parseJson(res.text);
      if (Array.isArray(data)) data = data[0];
      const list = data && Array.isArray(data.results) ? data.results : [];
      this.lastSheet = { ok: true, error: '', at: Date.now() };
      return list.filter((r) => r && typeof r === 'object' && (r.client || r.website));
    } catch (err) {
      this.lastSheet = { ok: false, error: err.code ? explainN8nError(err) : err.message, at: Date.now() };
      return null;
    }
  }

  async results(force = false) {
    if (!force && this.cache.results && Date.now() - this.cache.at < config.resultsCacheMs) return this.cache.results;
    const sheet = await this.fetchSheet();
    const rows = [];
    const seen = new Set();
    (sheet || []).forEach((r, i) => {
      const id = r.runId || `row-${i + 1}`;
      seen.add(id);
      rows.push({ ...r, runId: id, _source: 'sheet' });
    });
    for (const r of this.store.local) if (!seen.has(r.runId)) rows.push(r);
    rows.sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
    const out = { rows, sheetOk: sheet !== null, sheetError: sheet === null ? this.lastSheet.error : '' };
    this.cache = { at: Date.now(), results: out };
    return out;
  }
}

module.exports = { Runs };

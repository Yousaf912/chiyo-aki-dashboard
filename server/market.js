// Market research: one country, five tabs. Every tab is one call to the n8n workflow "Market research".
// This class runs the tabs one after another (so you can leave the page), keeps the finished reports on disk
// and gives the sales tab the checked facts of the other tabs.
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { request, parseJson } = require('./http-client');

const TOPICS = [
  { id: 'import_rules', title: 'Import rules and taxes' },
  { id: 'market', title: 'Market and demand' },
  { id: 'money_logistics', title: 'Money and logistics' },
  { id: 'indian_vehicles', title: 'Indian vehicles' },
  { id: 'sales_strategy', title: 'Sales playbook' },
];
const clean = (v, n) => String(v == null ? '' : v).replace(/[\r\n"]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v, max, n) => (Array.isArray(v) ? v : String(v || '').split(/[\n,]+/)).map((x) => clean(x, n)).filter(Boolean).slice(0, max);
const slugOf = (c, f) => (clean(c, 60) + '--' + clean(f, 60)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const LEVEL_TEXT = { cross_checked: 'official + cross-checked', official: 'official source', two_sites: 'not official, 2 sites', one_site: 'not official, 1 site', check: 'check', advice: 'advice' };

class Market {
  constructor(dir, settings) {
    this.file = path.join(dir, 'market-reports.json');
    this.settings = settings;
    try { this.reports = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}; } catch { this.reports = {}; }
    this.current = null;
  }
  save() { try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.reports)); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { console.error('Could not write market reports', e.message); } }
  fail(status, message) { return Object.assign(new Error(message), { status }); }

  status() {
    const reports = Object.entries(this.reports).map(([slug, r]) => ({ slug, country: r.country, focus: r.focus, updatedAt: r.updatedAt, topics: Object.keys(r.tabs || {}), demo: !!r.demo }))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return { run: this.current, reports, topics: TOPICS, searxUrl: config.searxUrl, serperSet: !!this.settings.serperKey(), demo: !!config.demo };
  }
  report(slug) { const r = this.reports[slug]; if (!r) throw this.fail(404, 'This report was not found.'); return { slug, ...r }; }
  remove(slug) { if (!this.reports[slug]) throw this.fail(404, 'This report was not found.'); delete this.reports[slug]; this.save(); return { ok: true }; }

  validate(b) {
    const country = clean(b.country, 60);
    if (country.length < 3) throw this.fail(400, 'Enter a country first.');
    const focus = clean(b.focus || 'Indian vehicles', 80) || 'Indian vehicles';
    const provider = b.provider === 'serper' ? 'serper' : 'searxng';
    if (provider === 'serper' && !config.demo && !this.settings.serperKey()) throw this.fail(400, 'Add your Serper key in Settings first, or choose SearXNG (free).');
    const ids = TOPICS.map((t) => t.id);
    const topics = (Array.isArray(b.topics) && b.topics.length ? b.topics : ids).filter((t) => ids.includes(t));
    if (!topics.length) throw this.fail(400, 'Choose at least one tab.');
    topics.sort((a, b2) => ids.indexOf(a) - ids.indexOf(b2));
    const domains = list(b.officialDomains, 10, 80).map((s) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]).filter((s) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(s));
    return { country, focus, provider, topics, officialDomains: domains, models: list(b.models, 6, 50) };
  }

  async start(body) {
    if (this.current && this.current.status === 'running') throw this.fail(409, 'A market research run is already going. Wait for it to finish.');
    const p = this.validate(body || {});
    const slug = slugOf(p.country, p.focus);
    const run = { id: 'mkt-' + Date.now().toString(36), slug, status: 'running', startedAt: new Date().toISOString(), finishedAt: null, params: p, current: null, done: [], errors: {} };
    this.current = run;
    if (!this.reports[slug]) this.reports[slug] = { country: p.country, focus: p.focus, createdAt: run.startedAt, updatedAt: run.startedAt, tabs: {}, demo: !!config.demo };
    this.loop(run).catch((e) => { run.status = 'failed'; run.finishedAt = new Date().toISOString(); run.errors._run = e.message; });
    return run;
  }

  contextFor(slug) {
    const r = this.reports[slug]; if (!r) return '';
    const lines = [];
    for (const t of TOPICS) {
      const tab = r.tabs[t.id]; if (!tab || t.id === 'sales_strategy') continue;
      lines.push('== ' + t.title + ' ==');
      (tab.facts || []).filter((f) => f.level !== 'check').slice(0, 12).forEach((f) => lines.push('- ' + f.label + ': ' + f.value + ' [' + LEVEL_TEXT[f.level] + ']'));
    }
    return lines.join('\n').slice(0, 5500);
  }

  async loop(run) {
    for (const id of run.params.topics) {
      run.current = id;
      try {
        const res = config.demo ? await this.demoTab(id, run.params) : await this.callN8n(id, run);
        if (res && res.ok) {
          const rep = this.reports[run.slug];
          rep.tabs[id] = res; rep.updatedAt = new Date().toISOString(); this.save();
          run.done.push(id);
        } else run.errors[id] = (res && res.error) || 'The tab failed.';
      } catch (e) { run.errors[id] = e.message || 'The tab failed.'; }
    }
    run.current = null; run.finishedAt = new Date().toISOString();
    run.status = run.done.length ? 'completed' : 'failed';
  }

  async callN8n(topic, run) {
    const p = run.params;
    const body = { country: p.country, focus: p.focus, topic, provider: p.provider, searxUrl: config.searxUrl, serperKey: p.provider === 'serper' ? this.settings.serperKey() : '', officialDomains: p.officialDomains, models: p.models, context: topic === 'sales_strategy' ? this.contextFor(run.slug) : '' };
    let res;
    try { res = await request('POST', config.n8nBase + config.marketPath, { body, timeoutMs: 0 }); }
    catch (e) {
      if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) throw new Error(`Cannot reach n8n at ${config.n8nBase}. Check that n8n is running.`);
      throw new Error('Could not talk to n8n: ' + e.message);
    }
    if (res.status === 404) throw new Error('n8n does not know the webhook "market-research". Import the "Market research (country intelligence)" workflow and click Publish.');
    let d = parseJson(res.text); if (Array.isArray(d)) d = d[0];
    if (res.status < 200 || res.status >= 300 || !d) throw new Error('The workflow stopped with an error in n8n. Open its latest execution to see which node failed (usually the Gemini credential).');
    return d;
  }

  async health() { // same check as the social page: can the dashboard reach SearXNG
    const { Social } = require('./social');
    return new Social(path.dirname(this.file)).health();
  }

  // ---- demo mode: clearly marked sample content, no real research
  async demoTab(id, p) {
    await new Promise((r) => setTimeout(r, 1200));
    const S = [
      { n: 1, title: 'Sample official customs page', url: 'https://customs.example.gov/vehicles', domain: 'customs.example.gov', official: true, read: true },
      { n: 2, title: 'Sample tax authority page', url: 'https://tax.example.gov/rates', domain: 'tax.example.gov', official: true, read: true },
      { n: 3, title: 'Sample dealer blog', url: 'https://cars.example.com/guide', domain: 'cars.example.com', official: false, read: true },
    ];
    const F = (label, value, level, sources) => ({ label, value, level, sources, missingNumbers: [] });
    const P = (kind, text, level, sources) => ({ kind, text, level, sources, missingNumbers: [] });
    const T = {
      import_rules: { summary: 'SAMPLE TEXT (demo mode, not real research). The real tab lists the age limit, duties and taxes with the official page each one comes from.', facts: [F('Age limit for used vehicles', 'Sample: 10 years', 'cross_checked', [1, 3]), F('Customs duty rate', 'Sample: 20% of CIF value', 'official', [1]), F('Sales tax / GCT / VAT', 'Sample: 15%', 'official', [2]), F('Other fees and levies', 'Sample: 0.5% handling fee', 'one_site', [3])],
        sections: [{ title: 'Duties and taxes', points: [P('fact', 'Sample duty point taken from an official page.', 'official', [1]), P('advice', 'Sample advice: quote the customer the landed price, not only the CNF price.', 'advice', [])] }], gaps: ['Sample gap: excise rate not found. Ask a customs broker.'] },
      market: { summary: 'SAMPLE TEXT (demo mode). The real tab shows what sells, price ranges, buyers and competitors.', facts: [F('Best-selling makes and models', 'Sample: small hybrids and compact SUVs', 'one_site', [3])], sections: [{ title: 'What sells', points: [P('fact', 'Sample market point.', 'one_site', [3])] }], gaps: ['Sample gap: no official sales statistics found.'] },
      money_logistics: { summary: 'SAMPLE TEXT (demo mode). The real tab covers ports, shipping cost and time, payment methods and clearance.', facts: [F('Main port(s) for vehicles', 'Sample: main seaport', 'official', [1])], sections: [{ title: 'Shipping', points: [P('fact', 'Sample shipping point.', 'official', [1])] }], gaps: [] },
      indian_vehicles: { summary: 'SAMPLE TEXT (demo mode). The real tab covers Indian brands in the country, duty for Indian-origin vehicles and price position against Japanese used.', facts: [F('Are Indian-made vehicles right-hand drive?', 'Sample: yes, many models', 'two_sites', [3, 2])], sections: [{ title: 'Presence today', points: [P('fact', 'Sample Indian vehicle point.', 'two_sites', [3, 2])] }], gaps: [] },
      sales_strategy: { summary: 'SAMPLE TEXT (demo mode). The real playbook uses the checked facts of the other tabs.', facts: [], sections: [{ title: 'What to say (hooks)', points: [P('advice', 'Sample hook: "These cars are right-hand drive and ship new from the factory."', 'advice', [])] }, { title: 'First 30 days plan', points: [P('advice', 'Sample plan: week 1 contact 20 dealers, week 2 send offers.', 'advice', [])] }], gaps: [] },
    }[id];
    const all = [...T.facts, ...T.sections.flatMap((s) => s.points.filter((x) => x.kind === 'fact'))];
    return { ok: true, demo: true, topic: id, title: TOPICS.find((t) => t.id === id).title, country: p.country, focus: p.focus, provider: p.provider, generatedAt: new Date().toISOString(), ...T,
      sources: id === 'sales_strategy' ? [] : S, checked: { total: all.length, crossChecked: all.filter((x) => x.level === 'cross_checked').length, official: all.filter((x) => x.level === 'official').length, unofficial: all.filter((x) => x.level === 'one_site' || x.level === 'two_sites').length, needsCheck: 0, droppedWithoutSource: 0 },
      warnings: ['Demo mode: this is sample text, not real research.'], stats: { searches: 0, rawResults: 0, pagesRead: 0, officialPagesRead: 0 } };
  }
}
module.exports = { Market, TOPICS };

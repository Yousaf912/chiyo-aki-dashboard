// Japan CNF calculator: saved defaults (fee table etc.) and the two lookups that run in n8n
// (today's USD to yen rate, and the size of a vehicle). The calculation itself runs in the browser.
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { request, parseJson } = require('./http-client');

const DEFAULTS = {
  auctionFeeYen: 40000, freightPerM3Usd: 180, profitPct: 10, freightRoundYen: 0, cnfRoundUsd: 0,
  tiers: [
    { upTo: 500000, fee: 60000 }, { upTo: 1000000, fee: 80000 }, { upTo: 2000000, fee: 120000 }, { upTo: 3000000, fee: 150000 },
    { upTo: 4000000, pct: 6 }, { upTo: 5000000, pct: 7.5 }, { upTo: null, pct: 10 },
  ],
};
const DEMO_SIZES = [
  { re: /aqua/i, v: [4050, 1695, 1485], label: 'Toyota Aqua' }, { re: /note/i, v: [4045, 1695, 1520], label: 'Nissan Note' },
  { re: /hilux/i, v: [5325, 1855, 1815], label: 'Toyota Hilux' },
];

function parseTiers(arr) {
  if (!Array.isArray(arr) || arr.length < 1 || arr.length > 20) return null;
  const t = arr.map((x) => ({ upTo: x.upTo == null || x.upTo === '' ? null : Number(x.upTo), ...(x.pct != null && x.pct !== '' ? { pct: Number(x.pct) } : { fee: Number(x.fee) }) }));
  const each = t.every((x) => (x.upTo === null || (Number.isFinite(x.upTo) && x.upTo > 0)) && ((x.pct !== undefined && x.pct >= 0 && x.pct <= 100) || (x.fee !== undefined && Number.isFinite(x.fee) && x.fee >= 0)));
  const order = t.every((x, i) => (i === t.length - 1 ? x.upTo === null : x.upTo !== null && (i === 0 || x.upTo > t[i - 1].upTo)));
  return each && order ? t : null;
}

class Cnf {
  constructor(dir, settings) { this.file = path.join(dir, 'cnf-config.json'); this.settings = settings; this.data = this.load(); }
  fail(status, message) { return Object.assign(new Error(message), { status }); }
  load() { try { return this.clean(JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { return this.clean({}); } }
  clean(b) {
    const n = (v, d, min, max) => { const x = Number(v); return Number.isFinite(x) && x >= min && x <= max ? x : d; };
    const out = {
      auctionFeeYen: n(b.auctionFeeYen, DEFAULTS.auctionFeeYen, 0, 1e7), freightPerM3Usd: n(b.freightPerM3Usd, DEFAULTS.freightPerM3Usd, 0.01, 1e5),
      profitPct: n(b.profitPct, DEFAULTS.profitPct, 0, 500),
      freightRoundYen: [0, 1000, 10000, 50000].includes(Number(b.freightRoundYen)) ? Number(b.freightRoundYen) : 0,
      cnfRoundUsd: [0, 10, 50, 100].includes(Number(b.cnfRoundUsd)) ? Number(b.cnfRoundUsd) : 0,
      tiers: DEFAULTS.tiers,
    };
    const t = parseTiers(b.tiers); if (t) out.tiers = t;
    return out;
  }
  getConfig() { return this.data; }
  setConfig(body) {
    if (body.tiers !== undefined && !parseTiers(body.tiers)) throw this.fail(400, 'The fee table is not valid: each row needs a fee in yen or a percent, the "up to" amounts must go up from row to row, and the last row must have no limit.');
    const next = this.clean({ ...this.data, ...body });
    this.data = next;
    try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(next)); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { throw this.fail(500, 'Could not save: ' + e.message); }
    return next;
  }

  async call(method, p, body, timeoutMs) {
    let res;
    try { res = await request(method, config.n8nBase + p, { body, timeoutMs }); }
    catch (e) {
      if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) throw this.fail(502, `Cannot reach n8n at ${config.n8nBase}. Check that n8n is running.`);
      throw this.fail(502, 'Could not talk to n8n: ' + e.message);
    }
    if (res.status === 404) throw this.fail(502, `n8n does not know the webhook "${p.split('/').pop()}". Import the "Japan CNF lookups" workflow and click Publish.`);
    let r = parseJson(res.text); if (Array.isArray(r)) r = r[0];
    if (res.status < 200 || res.status >= 300 || !r) throw this.fail(502, 'The lookup stopped with an error in n8n. Open its latest execution to see why (usually the Gemini credential).');
    return r;
  }

  async rate() {
    if (config.demo) return { ok: true, rate: 155.38, date: new Date().toISOString().slice(0, 10), source: 'sample rate (demo mode)' };
    return this.call('GET', config.cnfRatePath, undefined, 45000);
  }

  async dimensions({ vehicle, year }) {
    const v = String(vehicle || '').trim().slice(0, 100), y = String(year || '').replace(/[^0-9]/g, '').slice(0, 4);
    if (v.length < 3) throw this.fail(400, 'Type the vehicle name and model first, for example "Toyota Aqua".');
    if (config.demo) {
      const hit = DEMO_SIZES.find((d) => d.re.test(v));
      if (!hit) return { ok: false, error: 'Demo mode only knows Toyota Aqua, Nissan Note and Toyota Hilux.' };
      const [L, W, H] = hit.v;
      return { ok: true, vehicle: v, year: y, confidence: 'high', best: { length_mm: L, width_mm: W, height_mm: H, variant: '', agreeing_sources: 2, sources: [{ title: hit.label + ' specifications (sample)', url: 'https://example.com/sample', domain: 'example.com' }] },
        alternatives: [{ length_mm: L - 55, width_mm: W, height_mm: H - 40, variant: 'older generation (sample)', agreeing_sources: 1, sources: [] }], note: 'Sample data in demo mode.' };
    }
    const key = this.settings.serperKey();
    if (!key) throw this.fail(400, 'Add your Serper key in Settings first. It is used to search the web for the vehicle size.');
    return this.call('POST', config.cnfDimensionsPath, { vehicle: v, year: y, serperKey: key }, 120000);
  }
}
module.exports = { Cnf };

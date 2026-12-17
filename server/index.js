const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { Store } = require('./store');
const { Runs } = require('./runs');
const { summarize } = require('./summary');
const { request } = require('./http-client');
const { Settings } = require('./settings');
const { Find, domainOf } = require('./find');
const { Whatsapp } = require('./whatsapp');
const { Stock } = require('./stock');

const store = new Store(config.dataDir);
const runs = new Runs(store);
const settings = new Settings(config.dataDir);
const find = new Find(store, settings);
const wa = new Whatsapp(config.dataDir, settings);
const stock = new Stock(config.dataDir);
const social = new (require('./social').Social)(config.dataDir);
const market = new (require('./market').Market)(config.dataDir, settings);
const cnf = new (require('./cnf').Cnf)(config.dataDir, settings);
const fbposts = new (require('./fbposts').FbPosts)(settings);
const brand = new (require('./brand').Brand)(settings);
const carvideo = new (require('./carvideo').CarVideo)(settings, fbposts, brand);
const photolab = new (require('./photolab').PhotoLab)(brand);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.map': 'application/json',
};

const send = (res, status, data) => {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
};

function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}

function cleanUrl(input) {
  let s = String(input || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
    return u.href.replace(/\/$/, '');
  } catch { return null; }
}

let n8nStatus = { ok: null, detail: 'Not checked yet', at: 0 };
async function checkN8n() {
  if (config.demo) return { ok: true, detail: 'Demo mode (no n8n needed)', at: Date.now() };
  if (Date.now() - n8nStatus.at < 10000) return n8nStatus;
  try {
    const r = await request('GET', config.n8nBase + '/healthz', { timeoutMs: 4000 });
    n8nStatus = { ok: r.status === 200, detail: r.status === 200 ? 'Connected' : 'n8n answered with status ' + r.status, at: Date.now() };
  } catch (e) {
    n8nStatus = { ok: false, detail: 'Cannot reach ' + config.n8nBase, at: Date.now() };
  }
  return n8nStatus;
}

async function api(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/status' && m === 'GET') {
    const n8n = await checkN8n();
    let sheets;
    if (config.demo) sheets = { ok: true, detail: 'Demo mode (sample data)' };
    else {
      if (runs.lastSheet.ok === null) await runs.results(false);
      sheets = runs.lastSheet.ok ? { ok: true, detail: 'Connected' } : { ok: false, detail: runs.lastSheet.error || 'Not connected' };
    }
    return send(res, 200, { n8n, sheets, demo: config.demo, sheetUrl: config.sheetUrl, customersSheetUrl: config.customersSheetUrl, serperKeySet: config.demo || !!settings.serperKey() });
  }

  if (p === '/api/runs' && m === 'GET') return send(res, 200, { runs: runs.list(), active: !!runs.active() });

  if (p === '/api/runs' && m === 'POST') {
    const body = await readBody(req).catch((e) => ({ __error: e.message }));
    if (body.__error) return send(res, 400, { error: body.__error });
    const websiteUrl = cleanUrl(body.websiteUrl);
    if (!websiteUrl) return send(res, 400, { error: 'Enter a valid website, for example https://dealer.com' });
    if (runs.active()) return send(res, 409, { error: 'A run is already in progress. Wait for it to finish.' });
    const country = String(body.country || '').trim().slice(0, 60) || 'Jamaica';
    const clientName = String(body.clientName || '').trim().slice(0, 120) || new URL(websiteUrl).hostname.replace(/^www\./, '');
    const run = runs.start({ clientName, websiteUrl, country, saveToSheet: body.saveToSheet !== false });
    return send(res, 202, { run });
  }

  let mm = p.match(/^\/api\/runs\/([\w-]+)$/);
  if (mm && m === 'GET') { const r = runs.get(mm[1]); return r ? send(res, 200, { run: r }) : send(res, 404, { error: 'Run not found' }); }

  mm = p.match(/^\/api\/runs\/([\w-]+)\/progress$/);
  if (mm && m === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const ok = runs.progress(mm[1], url.searchParams.get('token') || '', body);
    res.writeHead(ok ? 204 : 403); return res.end();
  }

  if (p === '/api/results' && m === 'GET') {
    const out = await runs.results(url.searchParams.get('refresh') === '1');
    const list = out.rows.map((r) => summarize(r, r.runId));
    return send(res, 200, { results: list, sheet: { ok: out.sheetOk, error: out.sheetError }, sheetUrl: config.sheetUrl });
  }

  mm = p.match(/^\/api\/results\/([^/]+)$/);
  if (mm && m === 'GET') {
    const out = await runs.results(false);
    const id = decodeURIComponent(mm[1]);
    const r = out.rows.find((x) => x.runId === id);
    return r ? send(res, 200, { result: r }) : send(res, 404, { error: 'Result not found. Press "Refresh from Sheet" on the Results page.' });
  }


  // ---- settings (keys)
  if (p === '/api/settings' && m === 'GET') return send(res, 200, settings.publicView());
  if (p === '/api/settings' && m === 'POST') {
    const body = await readBody(req).catch((e) => ({ __error: e.message }));
    if (body.__error) return send(res, 400, { error: body.__error });
    try { settings.update(body); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
    const view = settings.publicView();
    if (typeof body.wahaKey === 'string' && body.wahaKey.trim() || body.clearWaha === true || body.syncWaha === true) view.wahaSync = await wa.syncWaha();
    if ((body.repost && typeof body.repost === 'object') || body.syncRepost === true) view.repostSync = await fbposts.sync();
    else if (body.clearRepost === true) view.repostSync = await fbposts.sync({ clear: true });
    return send(res, 200, view);
  }

  // ---- find customers
  if (p === '/api/regions' && m === 'POST') {
    const body = await readBody(req).catch((e) => ({ __error: e.message }));
    const country = String(body.country || '').trim().slice(0, 60);
    if (body.__error || !country) return send(res, 400, { error: 'Enter a country first.' });
    try { return send(res, 200, { country, regions: await find.regions(country) }); }
    catch (e) { return send(res, 502, { error: e.message }); }
  }

  if (p === '/api/find-runs' && m === 'GET') return send(res, 200, { runs: find.list(), active: !!find.active() });
  if (p === '/api/find-runs' && m === 'POST') {
    const body = await readBody(req).catch((e) => ({ __error: e.message }));
    if (body.__error) return send(res, 400, { error: body.__error });
    const lines = (v) => (Array.isArray(v) ? v : String(v || '').split(/[\n,]+/)).map((x) => String(x).trim()).filter(Boolean);
    const country = String(body.country || '').trim().slice(0, 60);
    const regions = [...new Set(lines(body.regions))].slice(0, 150);
    const queries = lines(body.queries).slice(0, 40);
    const myDealers = [...new Set(lines(body.myDealers))].slice(0, 1000);
    const max = Math.min(500, Math.max(1, Math.round(Number(body.max)) || 60));
    const mode = body.mode === 'my_list' ? 'my_list' : 'find_new';
    if (!country) return send(res, 400, { error: 'Enter a country.' });
    if (!regions.length) return send(res, 400, { error: 'Select at least one region or city.' });
    if (mode === 'my_list' && !myDealers.length) return send(res, 400, { error: 'Paste your dealer names first, or switch to "Find new customers".' });
    if (!config.demo && !settings.serperKey()) return send(res, 400, { error: 'Add your Serper key in Settings first.' });
    if (find.active()) return send(res, 409, { error: 'A search is already running. Wait for it to finish.' });
    return send(res, 202, { run: find.start({ country, regions, queries, myDealers, max, mode }) });
  }
  let fm = p.match(/^\/api\/find-runs\/([\w-]+)\/progress$/);
  if (fm && m === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    const ok = find.progress(fm[1], url.searchParams.get('token') || '', body);
    res.writeHead(ok ? 204 : 403); return res.end();
  }

  // domain -> website-data result id, so the customer list can show "website data collected"
  const checkedMap = async () => {
    const map = new Map();
    try {
      const out = await runs.results(false);
      for (const r of out.rows) { const d = domainOf(r.website); if (d && !map.has(d)) map.set(d, r.runId); }
    } catch { /* optional */ }
    return map;
  };
  if (p === '/api/customers' && m === 'GET') {
    const out = await find.customers(url.searchParams.get('refresh') === '1');
    const map = await checkedMap();
    const list = out.rows.map((c) => ({ ...c, websiteResultId: map.get(domainOf(c.website)) || null }));
    return send(res, 200, { customers: list, sheet: { ok: out.ok, error: out.error }, customersSheetUrl: config.customersSheetUrl });
  }
  mm = p.match(/^\/api\/customers\/([^/]+)$/);
  if (mm && m === 'GET') {
    const out = await find.customers(false);
    const id = decodeURIComponent(mm[1]);
    const c = out.rows.find((x) => x.id === id);
    if (!c) return send(res, 404, { error: 'Customer not found. Press "Refresh from Sheet" on the All customers page.' });
    const map = await checkedMap();
    return send(res, 200, { customer: { ...c, websiteResultId: map.get(domainOf(c.website)) || null } });
  }

  // ---- Stock upload
  if (p === '/api/social/status' && m === 'GET') return send(res, 200, social.status());
  if (p === '/api/social/health' && m === 'GET') return send(res, 200, await social.health());
  if (p === '/api/social/leads' && m === 'GET') { try { return send(res, 200, await social.leads()); } catch (e) { return send(res, e.status || 502, { error: e.message }); } }
  if (p === '/api/social/run' && m === 'POST') {
    const body = await readBody(req, 64 * 1024).catch(() => null);
    if (!body) return send(res, 400, { error: 'Could not read the request.' });
    try { return send(res, 200, await social.start(body)); } catch (e) { return send(res, e.status || 500, { error: e.message }); }
  }
  if (p === '/api/market/status' && m === 'GET') return send(res, 200, market.status());
  if (p === '/api/market/health' && m === 'GET') return send(res, 200, await market.health());
  if (p === '/api/market/report' && m === 'GET') { try { return send(res, 200, market.report(url.searchParams.get('slug') || '')); } catch (e) { return send(res, e.status || 500, { error: e.message }); } }
  if (p === '/api/market/report' && m === 'DELETE') { try { return send(res, 200, market.remove(url.searchParams.get('slug') || '')); } catch (e) { return send(res, e.status || 500, { error: e.message }); } }
  if (p === '/api/market/run' && m === 'POST') {
    const body = await readBody(req, 64 * 1024).catch(() => null);
    if (!body) return send(res, 400, { error: 'Could not read the request.' });
    try { return send(res, 200, await market.start(body)); } catch (e) { return send(res, e.status || 500, { error: e.message }); }
  }
  if (p === '/api/cnf/config' && m === 'GET') return send(res, 200, cnf.getConfig());
  if (p === '/api/cnf/config' && m === 'PUT') {
    const body = await readBody(req, 64 * 1024).catch(() => null);
    if (!body) return send(res, 400, { error: 'Could not read the settings.' });
    try { return send(res, 200, cnf.setConfig(body)); } catch (e) { return send(res, e.status || 500, { error: e.message }); }
  }
  if (p === '/api/cnf/rate' && m === 'GET') { try { return send(res, 200, await cnf.rate()); } catch (e) { return send(res, e.status || 502, { error: e.message }); } }
  if (p === '/api/cnf/dimensions' && m === 'POST') {
    const body = await readBody(req, 16 * 1024).catch(() => null);
    if (!body) return send(res, 400, { error: 'Could not read the request.' });
    try { return send(res, 200, await cnf.dimensions(body)); } catch (e) { return send(res, e.status || 502, { error: e.message }); }
  }
  if (p === '/api/stock/list' && m === 'GET') { try { return send(res, 200, await stock.list()); } catch (e) { return send(res, e.status || 502, { error: e.message }); } }
  if (p === '/api/stock/save' && m === 'POST') {
    const body = await readBody(req, 6 * 1024 * 1024).catch((e) => ({ __error: e.message }));
    if (body.__error) return send(res, 413, { error: 'The table is too large or could not be read.' });
    try { return send(res, 200, await stock.saveTable(body)); } catch (e) { return send(res, e.status || 502, { error: e.message }); }
  }
  if (p === '/api/stock/history' && m === 'GET') return send(res, 200, { history: stock.history });
  if (p === '/api/stock/upload' && m === 'POST') {
    const body = await readBody(req, 18 * 1024 * 1024).catch((e) => ({ __error: e.message }));
    if (body.__error) return send(res, 413, { error: 'The file is too large or could not be read.' });
    try { return send(res, 200, await stock.upload(body)); } catch (e) { return send(res, e.status || 502, { error: e.message }); }
  }

  // ---- WhatsApp sales AI (chats are stored in the user's Postgres by n8n)
  const waFail = (e) => send(res, e.status || 502, { error: e.message });
  if (p === '/api/offers' && m === 'GET') return send(res, 200, { offers: wa.offers });
  if (p === '/api/wa/chats' && m === 'GET') { try { return send(res, 200, { chats: await wa.chats() }); } catch (e) { return waFail(e); } }
  if (p === '/api/wa/health' && m === 'GET') { try { return send(res, 200, { items: await wa.health() }); } catch (e) { return waFail(e); } }
  if (p === '/api/wa/send' && m === 'POST') {
    const body = await readBody(req).catch((e) => ({ __error: e.message }));
    if (body.__error) return send(res, 400, { error: body.__error });
    try { return send(res, 200, await wa.send(body)); } catch (e) { return waFail(e); }
  }
  mm = p.match(/^\/api\/wa\/chats\/([^/]+)(?:\/(ai|read))?$/);
  if (mm) {
    const id = decodeURIComponent(mm[1]);
    try {
      if (!mm[2] && m === 'GET') return send(res, 200, { chat: await wa.chat(id) });
      if (!mm[2] && m === 'DELETE') return send(res, 200, await wa.remove(id));
      if (mm[2] === 'ai' && m === 'POST') { const b = await readBody(req).catch(() => ({})); return send(res, 200, await wa.setAi(id, b.enabled === true)); }
      if (mm[2] === 'read' && m === 'POST') return send(res, 200, await wa.markRead(id));
    } catch (e) { return waFail(e); }
  }

  // ---- Facebook reposts: photo/video + company caption -> short post (n8n workflow "Facebook post maker") -> your page
  const fbFail = (e) => send(res, e.status || 502, { error: e.message });
  if (p === '/api/fbposts' && m === 'GET') return send(res, 200, fbposts.list());
  if (p === '/api/fbposts/media' && m === 'POST') { try { return send(res, 200, await fbposts.receiveMedia(req, url.searchParams.get('name'))); } catch (e) { return fbFail(e); } }
  mm = p.match(/^\/api\/fbposts\/media\/([0-9a-f]{16})$/);
  if (mm && m === 'GET') return fbposts.streamMedia(mm[1], req, res);
  if (p === '/api/fbposts/check' && m === 'POST') { try { return send(res, 200, await fbposts.check()); } catch (e) { return fbFail(e); } }
  if (p === '/api/fbposts/write' && m === 'POST') {
    const body = await readBody(req, 256 * 1024).catch(() => null);
    if (!body) return send(res, 400, { error: 'Could not read the request.' });
    try { return send(res, 200, await fbposts.write(body)); } catch (e) { return fbFail(e); }
  }
  mm = p.match(/^\/api\/fbposts\/([0-9a-f]{12})\/(save|publish|discard)$/);
  if (mm && m === 'POST') {
    const body = await readBody(req, 64 * 1024).catch(() => null);
    if (!body) return send(res, 400, { error: 'Could not read the request.' });
    try {
      if (mm[2] === 'save') return send(res, 200, fbposts.edit(mm[1], body.text));
      if (mm[2] === 'discard') return send(res, 200, fbposts.discard(mm[1]));
      return send(res, 200, await fbposts.publish(mm[1], body.text));
    } catch (e) { return fbFail(e); }
  }

  // ---- Photo studio menu: your car pictures -> professional pictures (free studio container)
  if (p === '/api/photostudio' && m === 'GET') return send(res, 200, photolab.list());
  if (p === '/api/photostudio/status' && m === 'GET') { try { return send(res, 200, await photolab.status()); } catch (e) { return fbFail(e); } }
  if (p === '/api/photostudio/upload' && m === 'POST') { try { return send(res, 200, await photolab.upload(req, url.searchParams.get('name'))); } catch (e) { return fbFail(e); } }
  mm = p.match(/^\/api\/photostudio\/([0-9a-f]{12})\/(img|make|remove|poster)$/);
  if (mm) {
    try {
      if (mm[2] === 'img' && m === 'GET') return photolab.stream(mm[1], url.searchParams.get('v'), url.searchParams.get('download') === '1', res);
      if (m === 'POST') {
        const body = await readBody(req, 16 * 1024).catch(() => null);
        if (!body) return send(res, 400, { error: 'Could not read the request.' });
        if (mm[2] === 'make') return send(res, 200, await photolab.make(mm[1], body));
        if (mm[2] === 'remove') return send(res, 200, photolab.remove(mm[1]));
        if (mm[2] === 'poster') return send(res, 200, await photolab.poster(mm[1], body));
      }
    } catch (e) { return fbFail(e); }
  }
  if (p === '/api/photostudio/backgrounds' && m === 'GET') return send(res, 200, photolab.backgrounds());
  if (p === '/api/photostudio/backgrounds/upload' && m === 'POST') { try { return send(res, 200, await photolab.uploadBackground(req, url.searchParams.get('name'))); } catch (e) { return fbFail(e); } }
  mm = p.match(/^\/api\/photostudio\/backgrounds\/([0-9a-f]{8})\/(img|update|remove)$/);
  if (mm) {
    try {
      if (mm[2] === 'img' && m === 'GET') return photolab.streamBackground(mm[1], res);
      if (m === 'POST') {
        const body = await readBody(req, 4 * 1024).catch(() => null); if (!body) return send(res, 400, { error: 'Could not read the request.' });
        if (mm[2] === 'update') return send(res, 200, photolab.updateBackground(mm[1], body));
        if (mm[2] === 'remove') return send(res, 200, photolab.removeBackground(mm[1]));
      }
    } catch (e) { return fbFail(e); }
  }
  if (p === '/api/photostudio/poster-info' && m === 'GET') return send(res, 200, photolab.posterInfo());
  if (p === '/api/photostudio/poster-suggest' && m === 'POST') { const body = await readBody(req, 16 * 1024).catch(() => null); if (!body) return send(res, 400, { error: 'Could not read the request.' }); return send(res, 200, { ok: true, features: require('./poster').suggest(body.text) }); }
  mm = p.match(/^\/api\/photostudio\/icon\/([a-z0-9]{2,16})$/);
  if (mm && m === 'GET') { try { const png = await require('./poster').iconPng(mm[1], '#' + brand.palette().accent.replace('#', '')); res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400' }); return res.end(png); } catch (e) { return fbFail(e); } }

  // ---- Car video: details + pictures (n8n) -> caption / English-voice video -> your page
  if (p === '/api/carvideo' && m === 'GET') return send(res, 200, carvideo.list());
  if (p === '/api/carvideo/tools' && m === 'GET') { try { return send(res, 200, await carvideo.tools()); } catch (e) { return fbFail(e); } }
  if (p === '/api/carvideo/research' && m === 'POST') {
    const body = await readBody(req, 16 * 1024).catch(() => null);
    if (!body) return send(res, 400, { error: 'Could not read the request.' });
    try { return send(res, 200, await carvideo.research(body)); } catch (e) { return fbFail(e); }
  }
  if (p === '/api/carvideo/brand' && m === 'GET') return send(res, 200, brand.view());
  if (p === '/api/carvideo/brand' && m === 'POST') {
    const body = await readBody(req, 16 * 1024).catch(() => null);
    if (!body) return send(res, 400, { error: 'Could not read the request.' });
    try { return send(res, 200, brand.update(body)); } catch (e) { return fbFail(e); }
  }
  mm = p.match(/^\/api\/carvideo\/brand\/(logo|photo)(?:\/(remove))?$/);
  if (mm) {
    try {
      if (m === 'GET' && !mm[2]) return brand.stream(mm[1], res);
      if (m === 'POST' && mm[2]) return send(res, 200, brand.remove(mm[1]));
      if (m === 'POST') return send(res, 200, await brand.upload(mm[1], req, url.searchParams.get('name')));
    } catch (e) { return fbFail(e); }
  }
  mm = p.match(/^\/api\/carvideo\/([0-9a-f]{12})(?:\/(pic\/[\w-]{1,8}|video|download|pictures|save|rewrite|build|publish|discard))?$/);
  if (mm) {
    const id = mm[1]; const act = mm[2] || '';
    try {
      if (!act && m === 'GET') return send(res, 200, { ok: true, project: carvideo.view(carvideo.find(id)) });
      if (act.startsWith('pic/') && m === 'GET') return await carvideo.streamPicture(id, act.slice(4), res);
      if (act === 'video' && m === 'GET') return carvideo.streamVideo(id, req, res, false);
      if (act === 'download' && m === 'GET') return carvideo.streamVideo(id, req, res, true);
      if (act === 'pictures' && m === 'POST') return send(res, 200, await carvideo.receivePicture(id, req, url.searchParams.get('name')));
      if (m === 'POST' && ['save', 'rewrite', 'build', 'publish', 'discard'].includes(act)) {
        const body = await readBody(req, 128 * 1024).catch(() => null);
        if (!body) return send(res, 400, { error: 'Could not read the request.' });
        if (act === 'save') return send(res, 200, carvideo.edit(id, body));
        if (act === 'rewrite') return send(res, 200, await carvideo.rewrite(id, body));
        if (act === 'build') return send(res, 200, await carvideo.startBuild(id));
        if (act === 'discard') return send(res, 200, carvideo.discard(id));
        if (body.caption !== undefined || body.options) carvideo.edit(id, { caption: body.caption });
        return send(res, 200, await carvideo.publish(id, body.kind === 'reel' ? 'reel' : 'photos', body));
      }
    } catch (e) { return fbFail(e); }
  }

  return send(res, 404, { error: 'Not found' });
}

function serveStatic(req, res, url) {
  const root = config.distDir;
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  let file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (path.extname(rel)) { res.writeHead(404); return res.end('Not found'); }
    file = path.join(root, 'index.html'); // single-page app fallback
  }
  if (!fs.existsSync(file)) {
    res.writeHead(503, { 'Content-Type': 'text/plain' });
    return res.end('The app has not been built yet. Run: npm run build');
  }
  const ext = path.extname(file);
  const cacheControl = ['.html', '.js', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=3600';
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cacheControl });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Server error: ' + e.message });
  }
});

server.listen(config.port, () => {
  console.log(`Chiyo Aki dashboard running on http://localhost:${config.port}${config.demo ? '  (DEMO MODE)' : ''}`);
  if (!config.demo) console.log(`n8n: ${config.n8nBase}  | run webhook: ${config.runPath} | results webhook: ${config.resultsPath}`);
});

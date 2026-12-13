const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { Store } = require('./store');
const { Runs } = require('./runs');
const { summarize } = require('./summary');
const { request } = require('./http-client');

const store = new Store(config.dataDir);
const runs = new Runs(store);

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
    return send(res, 200, { n8n, sheets, demo: config.demo, sheetUrl: config.sheetUrl });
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

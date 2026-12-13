// Fake n8n for testing the dashboard without n8n. Usage: PORT=5999 node test/mock-n8n.js
const http = require('http'); const fs = require('fs'); const path = require('path');
const demo = JSON.parse(fs.readFileSync(path.join(__dirname, '../server/demo-result.json'), 'utf8'));
const saved = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
http.createServer(async (req, res) => {
  const body = await new Promise((ok) => { let b = ''; req.on('data', (c) => b += c); req.on('end', () => ok(b)); });
  if (req.url.startsWith('/webhook/website-data-run') && req.method === 'POST') {
    const j = JSON.parse(body);
    const cb = (step, detail) => fetch(j.callbackUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ step, detail }) });
    await sleep(600); await cb('crawl', '12 pages read');
    await sleep(600); await cb('analyse', 'Dealer, confidence high, 40 vehicles found');
    await sleep(600); await cb('match', '7 of 96 units recommended');
    const r = { ...demo, runId: j.runId, client: j.clientName, website: j.websiteUrl, savedAt: new Date().toISOString() };
    if (j.saveToSheet) saved.push(r);
    await sleep(400); await cb('save', 'Row added');
    res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(r));
  }
  if (req.url.startsWith('/webhook/website-data-results')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ results: saved })); }
  if (req.url === '/healthz') { res.setHeader('content-type','application/json'); return res.end('{"status":"ok"}'); }
  res.statusCode = 404; res.end('no');
}).listen(process.env.PORT || 5999, () => console.log('mock n8n up'));

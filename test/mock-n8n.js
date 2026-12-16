// Fake n8n for testing the dashboard without n8n. Usage: PORT=5999 node test/mock-n8n.js
const http = require('http'); const fs = require('fs'); const path = require('path');
const demo = JSON.parse(fs.readFileSync(path.join(__dirname, '../server/demo-result.json'), 'utf8'));
const { DemoChats } = require('../server/wa-demo');
const wa = new DemoChats({ replyDelayMs: Number(process.env.WA_DELAY) || 1500 });
const saved = [];
const customers = [];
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
  if (req.url.startsWith('/webhook/find-regions')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ regions: ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru'] })); }
  if (req.url.startsWith('/webhook/find-customers-run') && req.method === 'POST') {
    const j = JSON.parse(body);
    const cb = (step, detail) => fetch(j.callbackUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ step, detail }) });
    if (!j.serperKey) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ ok: false, error: 'No Serper key was received.' })); }
    for (const [step, detail] of [['plan', 'x'], ['search', '2 new customers'], ['contacts', '2 checked'], ['save', '2 added']]) { await sleep(500); await cb(step, detail); }
    customers.push({ id: 'm' + customers.length, name: 'Mock Dealer ' + customers.length, country: j.country, region: j.regions[0], address: 'Street, ' + j.regions[0], phone: '+254 700 000 000', website: 'https://mock' + customers.length + '.com', rating: 4.2, reviews: 12, category: 'Car dealer', query: 'car dealers / ' + j.regions[0], status: 'found on website', foundAt: new Date().toISOString(), email: '', whatsapp: '', brands: '', socialLinks: '' });
    res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ ok: true, found: 9, added: 1, skippedExisting: 2, skippedMine: 1, searches: 4, queries: ['car dealers'] }));
  }
  if (req.url.startsWith('/webhook/customers-list')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ customers })); }
  const j2 = (o) => { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(o)); };
  const u = new URL(req.url, 'http://x');
  const fb = u.pathname.match(/^\/webhook\/fbpost-(\w+)$/);
  if (fb) {
    const b = JSON.parse(body || '{}');
    if (fb[1] === 'config') return j2({ ok: true });
    if (fb[1] === 'check') return j2({ ok: true, items: [{ label: 'Ollama (writes the posts)', ok: true, detail: 'Mock' }, { label: 'Keyword search (what people search for)', ok: true, detail: 'Mock' }] });
    return j2({ ok: true, text: '\u{1F699} 2026 Kia Sorento Hybrid\n\n\u2714 1.6L turbo hybrid\n\n#KiaSorento', vehicle: '2026 Kia Sorento Hybrid', specs: ['1.6L turbo hybrid'], hashtags: ['#KiaSorento'], keywords: [], region: b.region || '', usedFallback: false, searchWorked: true });
  }
  if (u.pathname === '/webhook/wa-chats') return j2(wa.list());
  if (u.pathname === '/webhook/wa-messages') return j2(wa.get(u.searchParams.get('customerId') || ''));
  if (u.pathname === '/webhook/wa-send') return j2(wa.send(JSON.parse(body || '{}')));
  if (u.pathname === '/webhook/wa-ai') { const b = JSON.parse(body || '{}'); return j2(wa.setAi(b.customerId, b.enabled)); }
  if (u.pathname === '/webhook/wa-config') { global.wahaKey = JSON.parse(body || '{}').wahaKey; return j2({ ok: true }); }
  if (u.pathname === '/webhook/wa-read') { const b = JSON.parse(body || '{}'); return j2(wa.read(b.customerId)); }
  if (req.url === '/healthz') { res.setHeader('content-type','application/json'); return res.end('{"status":"ok"}'); }
  res.statusCode = 404; res.end('no');
}).listen(process.env.PORT || 5999, () => console.log('mock n8n up'));

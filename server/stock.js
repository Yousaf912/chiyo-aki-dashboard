// Stock upload: the file goes to n8n, which reads it and updates the Google Sheet the sales AI uses.
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { request, parseJson } = require('./http-client');

const MAX_BYTES = 12 * 1024 * 1024;

class Stock {
  constructor(dir) {
    this.demoTable = null;
    this.dir = dir; this.file = path.join(dir, 'stock-history.json');
    try { this.history = JSON.parse(fs.readFileSync(this.file, 'utf8')) || []; } catch { this.history = []; }
  }
  save() { try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.history.slice(0, 30))); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { console.error('Could not write stock history', e.message); } }
  fail(status, message) { return Object.assign(new Error(message), { status }); }

  async upload({ filename, mode, dataBase64 }) {
    const name = String(filename || '').replace(/[^\w.\- ]+/g, '_').slice(0, 120);
    const ext = name.split('.').pop().toLowerCase();
    if (!['pdf', 'xlsx', 'csv'].includes(ext)) throw this.fail(400, 'Only PDF, XLSX and CSV files are supported.');
    if (!['replace', 'append'].includes(mode)) throw this.fail(400, 'Choose "Replace all stock" or "Add to current stock".');
    const data = String(dataBase64 || '');
    if (!data) throw this.fail(400, 'The file is empty.');
    if (Math.floor(data.length * 0.75) > MAX_BYTES) throw this.fail(413, 'The file is larger than 12 MB. Split it into smaller files.');

    let r;
    if (config.demo) {
      r = { ok: true, added: 12, skipped: 0, previousCount: mode === 'replace' ? 9 : 0, backup: [] };
      await new Promise((ok) => setTimeout(ok, 800));
    } else {
      let res;
      try { res = await request('POST', config.n8nBase + config.stockUploadPath, { body: { filename: name, mode, dataBase64: data }, timeoutMs: 280000 }); }
      catch (e) {
        if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) throw this.fail(502, `Cannot reach n8n at ${config.n8nBase}. Check that n8n is running.`);
        throw this.fail(502, 'Could not talk to n8n: ' + e.message);
      }
      if (res.status === 404) throw this.fail(502, 'n8n does not know the webhook "stock-upload". Import the "Stock upload" workflow and click Publish.');
      r = parseJson(res.text);
      if (res.status < 200 || res.status >= 300 || !r) throw this.fail(502, 'The stock workflow stopped with an error. Open its latest execution in n8n to see why.');
    }
    if (r.ok !== true) throw this.fail(422, r.error || 'The stock file could not be processed.');

    let backupFile = '';
    if (Array.isArray(r.backup) && r.backup.length) {
      backupFile = 'stock-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
      try {
        fs.writeFileSync(path.join(this.dir, backupFile), JSON.stringify(r.backup));
        const old = fs.readdirSync(this.dir).filter((f) => f.startsWith('stock-backup-')).sort();
        for (const f of old.slice(0, Math.max(0, old.length - 5))) fs.unlinkSync(path.join(this.dir, f));
      } catch (e) { backupFile = ''; }
    }
    const entry = { at: new Date().toISOString(), filename: name, mode, added: Number(r.added) || 0, skipped: Number(r.skipped) || 0, previousCount: Number(r.previousCount) || 0, backupFile };
    this.history.unshift(entry); this.save();
    return { ok: true, ...entry };
  }
}

const DEMO_COLUMNS = ['Make', 'Model', 'Year', 'Fuel', 'Transmission', 'Mileage', 'Color', 'Price', 'Status'];
const DEMO_ROWS = [
  ['Toyota', 'Hilux Travo Overland Plus', '2023', 'Diesel', 'Automatic', '12000', 'White', '57900', 'Available'],
  ['Toyota', 'Land Cruiser Prado', '2022', 'Diesel', 'Automatic', '21000', 'Black', '48500', 'Available'],
  ['Honda', 'Vezel Hybrid', '2021', 'Hybrid', 'Automatic', '34000', 'Pearl', '17900', 'Available'],
  ['Nissan', 'Navara', '2020', 'Diesel', 'Manual', '58000', 'Silver', '24800', 'Reserved'],
  ['Suzuki', 'Jimny', '2022', 'Petrol', 'Manual', '9000', 'Green', '21500', 'Available'],
];

Stock.prototype.list = async function list() {
  if (config.demo) {
    if (!this.demoTable) this.demoTable = { columns: DEMO_COLUMNS, rows: DEMO_ROWS.map((r) => Object.fromEntries(DEMO_COLUMNS.map((c, i) => [c, r[i]]))) };
    return { ok: true, hasHeader: true, columns: this.demoTable.columns, rows: this.demoTable.rows, total: this.demoTable.rows.length };
  }
  let res;
  try { res = await request('GET', config.n8nBase + config.stockListPath, { timeoutMs: 60000 }); }
  catch (e) {
    if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) throw this.fail(502, `Cannot reach n8n at ${config.n8nBase}. Check that n8n is running.`);
    throw this.fail(502, 'Could not talk to n8n: ' + e.message);
  }
  if (res.status === 404) throw this.fail(502, 'n8n does not know the webhook "stock-list". Import the latest "Stock upload and list" workflow and click Publish.');
  const r = parseJson(res.text);
  if (res.status < 200 || res.status >= 300 || !r) throw this.fail(502, 'The stock list workflow stopped with an error. Open its latest execution in n8n to see why (usually the Google Sheets credential).');
  if (r.ok !== true) throw this.fail(422, r.error || 'The stock sheet could not be read.');
  return r;
};

Stock.prototype.saveTable = async function saveTable({ columns, rows }) {
  if (!Array.isArray(columns) || !columns.length || !Array.isArray(rows)) throw this.fail(400, 'The table is not valid.');
  if (rows.length > 5000) throw this.fail(400, 'Too many rows (maximum 5000).');
  const cols = columns.map((c) => String(c));
  const clean = rows.map((r) => Object.fromEntries(cols.map((c) => [c, r && r[c] != null ? String(r[c]).slice(0, 2000) : '']))).filter((r) => cols.some((c) => r[c].trim() !== ''));
  if (!clean.length) throw this.fail(400, 'Keep at least one vehicle. To empty the stock use Upload stock > Replace all stock.');
  const before = await this.list();               // read the sheet again so the backup is what is really there now
  const backupFile = 'stock-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
  try {
    fs.writeFileSync(path.join(this.dir, backupFile), JSON.stringify(before.rows || []));
    const old = fs.readdirSync(this.dir).filter((f) => f.startsWith('stock-backup-')).sort();
    for (const f of old.slice(0, Math.max(0, old.length - 5))) fs.unlinkSync(path.join(this.dir, f));
  } catch (e) { throw this.fail(500, 'Could not write the backup copy on this computer, so nothing was saved: ' + e.message); }
  if (config.demo) { this.demoTable = { columns: cols, rows: clean }; }
  else {
    let res;
    try { res = await request('POST', config.n8nBase + config.stockSavePath, { body: { columns: cols, rows: clean, hasHeader: before.hasHeader !== false }, timeoutMs: 240000 }); }
    catch (e) { throw this.fail(502, 'Could not talk to n8n: ' + e.message); }
    if (res.status === 404) throw this.fail(502, 'n8n does not know the webhook "stock-save". Import the latest "Stock upload and list" workflow and click Publish.');
    const r = parseJson(res.text);
    if (res.status < 200 || res.status >= 300 || !r) throw this.fail(502, 'The save stopped with an error in n8n. Check the stock sheet now: the old rows are in the backup file ' + backupFile + ' in the data folder.');
    if (r.ok !== true) throw this.fail(422, r.error || 'The stock could not be saved.');
  }
  const entry = { at: new Date().toISOString(), filename: 'Edited in dashboard', mode: 'edit', added: clean.length, skipped: 0, previousCount: (before.rows || []).length, backupFile };
  this.history.unshift(entry); this.save();
  return { ok: true, saved: clean.length, backupFile };
};

module.exports = { Stock };

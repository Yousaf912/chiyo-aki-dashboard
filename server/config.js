const path = require('node:path');
const env = process.env;
const flag = (v) => /^(1|true|yes|on)$/i.test(String(v || ''));
const trim = (s) => String(s || '').replace(/\/+$/, '');

module.exports = {
  port: Number(env.PORT) || 3000,
  // Where this app finds n8n (n8n usually runs in Docker on the same computer)
  n8nBase: trim(env.N8N_BASE_URL || 'http://host.docker.internal:5678'),
  runPath: env.N8N_RUN_PATH || '/webhook/website-data-run',
  resultsPath: env.N8N_RESULTS_PATH || '/webhook/website-data-results',
  // Where n8n finds this app (used for live progress callbacks)
  callbackBase: trim(env.APP_CALLBACK_BASE || 'http://host.docker.internal:3000'),
  sheetUrl: env.SHEET_URL || '',
  demo: flag(env.DEMO_MODE),
  dataDir: env.DATA_DIR || path.join(__dirname, '..', 'data'),
  distDir: path.join(__dirname, '..', 'dist'),
  resultsCacheMs: 20000,
};

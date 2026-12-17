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
  regionsPath: env.N8N_REGIONS_PATH || '/webhook/find-regions',
  findPath: env.N8N_FIND_PATH || '/webhook/find-customers-run',
  customersPath: env.N8N_CUSTOMERS_PATH || '/webhook/customers-list',
  waChatsPath: env.N8N_WA_CHATS_PATH || '/webhook/wa-chats',
  waMessagesPath: env.N8N_WA_MESSAGES_PATH || '/webhook/wa-messages',
  waSendPath: env.N8N_WA_SEND_PATH || '/webhook/wa-send',
  waAiPath: env.N8N_WA_AI_PATH || '/webhook/wa-ai',
  waConfigPath: env.N8N_WA_CONFIG_PATH || '/webhook/wa-config',
  wahaIncomingPath: env.N8N_WA_INCOMING_PATH || '/webhook/waha-incoming',
  waDeletePath: env.N8N_WA_DELETE_PATH || '/webhook/wa-delete',
  stockUploadPath: env.N8N_STOCK_UPLOAD_PATH || '/webhook/stock-upload',
  searxUrl: (env.SEARXNG_URL || 'http://host.docker.internal:8888').replace(/\/+$/, ''),
  socialRunPath: env.N8N_SOCIAL_RUN_PATH || '/webhook/social-run',
  socialLeadsPath: env.N8N_SOCIAL_LEADS_PATH || '/webhook/social-leads',
  marketPath: env.N8N_MARKET_PATH || '/webhook/market-research',
  cnfRatePath: env.N8N_CNF_RATE_PATH || '/webhook/cnf-rate',
  cnfDimensionsPath: env.N8N_CNF_DIMENSIONS_PATH || '/webhook/cnf-dimensions',
  stockListPath: env.N8N_STOCK_LIST_PATH || '/webhook/stock-list',
  stockSavePath: env.N8N_STOCK_SAVE_PATH || '/webhook/stock-save',
  waReadPath: env.N8N_WA_READ_PATH || '/webhook/wa-read',
  // Facebook reposts (workflow "Facebook post maker"): only the webhook path. Pages, tokens and the key are entered in Settings.
  postPath: (env.N8N_POST_PATH || '/webhook/fbpost').replace(/\/+$/, ''),
  // Facebook Graph API (only changed in tests)
  fbGraph: trim(env.FB_GRAPH_BASE || 'https://graph.facebook.com'),
  fbVideo: trim(env.FB_VIDEO_BASE || 'https://graph-video.facebook.com'),
  // Where n8n finds this app (used for live progress callbacks)
  callbackBase: trim(env.APP_CALLBACK_BASE || 'http://host.docker.internal:3000'),
  sheetUrl: env.SHEET_URL || '',
  customersSheetUrl: env.CUSTOMERS_SHEET_URL || '',
  // The free "photo studio" container (cut-out, plate logo, studio background) used by the Car video screen
  studioUrl: trim(env.STUDIO_URL || 'http://photo-studio:8000'),
  demo: flag(env.DEMO_MODE),
  dataDir: env.DATA_DIR || path.join(__dirname, '..', 'data'),
  distDir: path.join(__dirname, '..', 'dist'),
  resultsCacheMs: 20000,
};

async function call(path, options = {}) {
  let res;
  try {
    res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...options });
  } catch {
    throw new Error('Cannot reach the dashboard server. Is it running?');
  }
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}

export const api = {
  status: () => call('/api/status'),
  runs: () => call('/api/runs'),
  startRun: (body) => call('/api/runs', { method: 'POST', body: JSON.stringify(body) }),
  results: (refresh) => call('/api/results' + (refresh ? '?refresh=1' : '')),
  result: (id) => call('/api/results/' + encodeURIComponent(id)),
  settings: () => call('/api/settings'),
  saveSettings: (body) => call('/api/settings', { method: 'POST', body: JSON.stringify(body) }),
  regions: (country) => call('/api/regions', { method: 'POST', body: JSON.stringify({ country }) }),
  findRuns: () => call('/api/find-runs'),
  startFind: (body) => call('/api/find-runs', { method: 'POST', body: JSON.stringify(body) }),
  customers: (refresh) => call('/api/customers' + (refresh ? '?refresh=1' : '')),
  customer: (id) => call('/api/customers/' + encodeURIComponent(id)),
  offers: () => call('/api/offers'),
  waHealth: () => call('/api/wa/health'),
  socialStatus: () => call('/api/social/status'),
  socialHealth: () => call('/api/social/health'),
  socialLeads: () => call('/api/social/leads'),
  socialRun: (body) => call('/api/social/run', { method: 'POST', body: JSON.stringify(body) }),
  marketStatus: () => call('/api/market/status'),
  marketHealth: () => call('/api/market/health'),
  marketReport: (slug) => call('/api/market/report?slug=' + encodeURIComponent(slug)),
  marketDelete: (slug) => call('/api/market/report?slug=' + encodeURIComponent(slug), { method: 'DELETE' }),
  marketRun: (body) => call('/api/market/run', { method: 'POST', body: JSON.stringify(body) }),
  cnfConfig: () => call('/api/cnf/config'),
  cnfSaveConfig: (body) => call('/api/cnf/config', { method: 'PUT', body: JSON.stringify(body) }),
  cnfRate: () => call('/api/cnf/rate'),
  cnfDimensions: (body) => call('/api/cnf/dimensions', { method: 'POST', body: JSON.stringify(body) }),
  stockList: () => call('/api/stock/list'),
  stockSave: (body) => call('/api/stock/save', { method: 'POST', body: JSON.stringify(body) }),
  stockHistory: () => call('/api/stock/history'),
  stockUpload: (body) => call('/api/stock/upload', { method: 'POST', body: JSON.stringify(body) }),
  waDelete: (id) => call('/api/wa/chats/' + encodeURIComponent(id), { method: 'DELETE' }),
  waChats: () => call('/api/wa/chats'),
  waChat: (id) => call('/api/wa/chats/' + encodeURIComponent(id)),
  waSend: (body) => call('/api/wa/send', { method: 'POST', body: JSON.stringify(body) }),
  waAi: (id, enabled) => call('/api/wa/chats/' + encodeURIComponent(id) + '/ai', { method: 'POST', body: JSON.stringify({ enabled }) }),
  waRead: (id) => call('/api/wa/chats/' + encodeURIComponent(id) + '/read', { method: 'POST', body: '{}' }),
};

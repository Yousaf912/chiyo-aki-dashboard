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
  fbPosts: () => call('/api/fbposts'),
  fbCheck: () => call('/api/fbposts/check', { method: 'POST', body: '{}' }),
  fbWrite: (body) => call('/api/fbposts/write', { method: 'POST', body: JSON.stringify(body) }),
  fbSave: (id, text) => call(`/api/fbposts/${id}/save`, { method: 'POST', body: JSON.stringify({ text }) }),
  fbPublish: (id, text) => call(`/api/fbposts/${id}/publish`, { method: 'POST', body: JSON.stringify({ text }) }),
  fbDiscard: (id) => call(`/api/fbposts/${id}/discard`, { method: 'POST', body: '{}' }),
  cvList: () => call('/api/carvideo'),
  cvTools: () => call('/api/carvideo/tools'),
  cvResearch: (body) => call('/api/carvideo/research', { method: 'POST', body: JSON.stringify(body) }),
  cvGet: (id) => call(`/api/carvideo/${id}`),
  cvSave: (id, body) => call(`/api/carvideo/${id}/save`, { method: 'POST', body: JSON.stringify(body) }),
  cvRewrite: (id, body) => call(`/api/carvideo/${id}/rewrite`, { method: 'POST', body: JSON.stringify(body || {}) }),
  cvBuild: (id) => call(`/api/carvideo/${id}/build`, { method: 'POST', body: '{}' }),
  cvPublish: (id, body) => call(`/api/carvideo/${id}/publish`, { method: 'POST', body: JSON.stringify(body) }),
  cvDiscard: (id) => call(`/api/carvideo/${id}/discard`, { method: 'POST', body: '{}' }),
  psList: () => call('/api/photostudio'),
  psStatus: () => call('/api/photostudio/status'),
  psMake: (id, body) => call(`/api/photostudio/${id}/make`, { method: 'POST', body: JSON.stringify(body) }),
  psPosterInfo: () => call('/api/photostudio/poster-info'),
  psPosterSuggest: (text) => call('/api/photostudio/poster-suggest', { method: 'POST', body: JSON.stringify({ text }) }),
  psPoster: (id, body) => call(`/api/photostudio/${id}/poster`, { method: 'POST', body: JSON.stringify(body) }),
  psRemove: (id) => call(`/api/photostudio/${id}/remove`, { method: 'POST', body: '{}' }),
  psUpload: async (file) => {
    const r = await fetch('/api/photostudio/upload?name=' + encodeURIComponent(file.name), { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'The upload failed.');
    return d;
  },
  psBgUpload: async (file) => {
    const r = await fetch('/api/photostudio/backgrounds/upload?name=' + encodeURIComponent(file.name), { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'The upload failed.');
    return d;
  },
  psBgUpdate: (id, body) => call(`/api/photostudio/backgrounds/${id}/update`, { method: 'POST', body: JSON.stringify(body) }),
  psBgRemove: (id) => call(`/api/photostudio/backgrounds/${id}/remove`, { method: 'POST', body: '{}' }),
  cvBrand: () => call('/api/carvideo/brand'),
  cvBrandSave: (body) => call('/api/carvideo/brand', { method: 'POST', body: JSON.stringify(body) }),
  cvBrandRemove: (kind) => call(`/api/carvideo/brand/${kind}/remove`, { method: 'POST', body: '{}' }),
  cvBrandUpload: async (kind, file) => {
    const r = await fetch(`/api/carvideo/brand/${kind}?name=` + encodeURIComponent(file.name), { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'The upload failed.');
    return d;
  },
  cvUpload: async (id, file) => {
    const r = await fetch(`/api/carvideo/${id}/pictures?name=` + encodeURIComponent(file.name), { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'The upload failed.');
    return d;
  },
  fbUpload: async (file) => {
    const r = await fetch('/api/fbposts/media?name=' + encodeURIComponent(file.name), { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'The upload failed.');
    return d;
  },
  waRead: (id) => call('/api/wa/chats/' + encodeURIComponent(id) + '/read', { method: 'POST', body: '{}' }),
};

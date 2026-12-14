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
};

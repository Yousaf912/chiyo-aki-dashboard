// Turns a full workflow result into the short row shown in the Results table.
function domainOf(site) {
  try { return new URL(/^https?:\/\//i.test(site) ? site : 'https://' + site).hostname.replace(/^www\./, ''); }
  catch { return String(site || ''); }
}

function summarize(r, id) {
  const a = r.analysis || {};
  const o = r.offer || {};
  const c = r.contacts || {};
  const vehicles = Array.isArray(r.dealer_vehicles) ? r.dealer_vehicles.length : 0;
  return {
    id,
    dealer: r.client || domainOf(r.website),
    website: r.website || '',
    domain: domainOf(r.website),
    country: r.country || '',
    type: a.business_type || 'unknown',
    vehicles: typeof r.dealer_vehicles_found === 'number' ? r.dealer_vehicles_found : vehicles,
    emails: (c.emails || []).length,
    phones: (c.phones || []).length,
    whatsapp: (c.whatsapp || []).length,
    offerItems: Array.isArray(o.recommended_items) ? o.recommended_items.length : 0,
    confidence: a.confidence || 'unknown',
    warnings: (r.warnings || []).length,
    pagesCrawled: r.pagesCrawled || 0,
    savedAt: r.savedAt || null,
    source: r._source || 'sheet',
  };
}

module.exports = { summarize, domainOf };

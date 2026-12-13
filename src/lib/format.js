export const cap = (s) => { const t = String(s || ''); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ''; };
export const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
export const digits = (s) => String(s || '').replace(/\D/g, '');

export function priceRangeText(pr) {
  if (!pr) return 'Unknown';
  const cur = pr.currency && pr.currency !== 'unknown' ? pr.currency : '';
  const n = (v) => (typeof v === 'number' ? v.toLocaleString('en-US') : v);
  if (pr.low != null && pr.high != null) return `${cur}${n(pr.low)} - ${cur}${n(pr.high)}`;
  if (pr.low != null) return `From ${cur}${n(pr.low)}`;
  if (pr.tier && pr.tier !== 'unknown') return cap(pr.tier);
  return 'Unknown';
}

export function formatWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
  }
}

export function loadEdits(id) {
  try { return JSON.parse(localStorage.getItem('ca-offer:' + id) || 'null') || {}; } catch { return {}; }
}
export function saveEdits(id, data) {
  try { localStorage.setItem('ca-offer:' + id, JSON.stringify(data)); } catch { /* storage unavailable */ }
}

export function domainOf(site) {
  try { return new URL(/^https?:\/\//i.test(site) ? site : 'https://' + site).hostname.replace(/^www\./, ''); }
  catch { return String(site || ''); }
}

// Same rules as the server and the n8n workflow: digits only, 8 to 15 long, Jamaica numbers get the 1 prefix.
export function toChatId(input) {
  const s = String(input == null ? '' : input).trim();
  if (/^[\w.-]+@(c\.us|lid)$/.test(s)) return s;
  let d = s.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 && /^(876|658)/.test(d)) d = '1' + d;
  if (d.length < 8 || d.length > 15) return null;
  return d + '@c.us';
}
export const phoneOf = (chatId) => (/@lid$/.test(String(chatId)) ? '' : String(chatId || '').split('@')[0]);

// Valid numbers found on a dealer's website, WhatsApp numbers first, no duplicates.
export function phoneCandidates(contacts) {
  const c = contacts || {};
  const out = []; const seen = new Set();
  const add = (raw, kind) => {
    const id = toChatId(raw);
    if (!id || seen.has(id)) return;
    seen.add(id); out.push({ id, phone: phoneOf(id), raw: String(raw), kind });
  };
  (c.whatsapp || []).forEach((x) => add(x, 'WhatsApp'));
  (c.phones || []).forEach((x) => add(x, 'Phone'));
  return out;
}

export const draftKey = (chatId) => 'ca-wa-draft:' + chatId;
export function loadDraft(chatId) { try { return localStorage.getItem(draftKey(chatId)) || ''; } catch { return ''; } }
export function saveDraft(chatId, text) {
  try { if (text) localStorage.setItem(draftKey(chatId), text); else localStorage.removeItem(draftKey(chatId)); } catch { /* storage unavailable */ }
}

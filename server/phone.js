// Turns whatever is typed or scraped into a WhatsApp chat id (digits@c.us), or null if it cannot be a real number.
function toChatId(input) {
  const s = String(input == null ? '' : input).trim();
  if (/^[\w.-]+@(c\.us|lid)$/.test(s)) return s;
  let d = s.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 && /^(876|658)/.test(d)) d = '1' + d; // Jamaica numbers written without the country code
  if (d.length < 8 || d.length > 15) return null;
  return d + '@c.us';
}
const phoneOf = (chatId) => { const d = String(chatId || '').split('@')[0]; return /@lid$/.test(String(chatId)) ? '' : d; };
module.exports = { toChatId, phoneOf };

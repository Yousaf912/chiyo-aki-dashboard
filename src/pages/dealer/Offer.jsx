import { useEffect, useState } from 'react';
import { Alert, Chip, CopyButton } from '../../components/Ui.jsx';
import { IconExternal } from '../../components/Icons.jsx';
import { loadEdits, saveEdits, formatWhen } from '../../lib/format.js';
import { navigate } from '../../lib/router.js';
import { phoneCandidates, toChatId, saveDraft } from '../../lib/phone.js';

const PLACEHOLDER = '[ADD PRICE]';
const MATCH = {
  same_model: ['ok', 'Same model'],
  same_brand: ['info', 'Same brand'],
  new_to_dealer: ['mute', 'New to dealer'],
  unknown: ['mute', 'Not compared'],
};

function PriceNotice({ text }) {
  return text.includes(PLACEHOLDER)
    ? <Alert tone="warn">Replace <strong>{PLACEHOLDER}</strong> with your final price before you send this.</Alert>
    : <Alert tone="ok">No price placeholder left. Check the text, then send.</Alert>;
}

export default function Offer({ r, id, sent }) {
  const o = r.offer || {};
  const items = Array.isArray(o.recommended_items) ? o.recommended_items : [];
  const saved = loadEdits(id);
  const [wa, setWa] = useState(saved.wa ?? (o.whatsapp_message || ''));
  const [subject, setSubject] = useState(saved.subject ?? (o.email_subject || ''));
  const [body, setBody] = useState(saved.body ?? (o.email_body || ''));
  useEffect(() => { saveEdits(id, { wa, subject, body }); }, [id, wa, subject, body]);

  const c = r.contacts || {};
  const candidates = phoneCandidates(c);
  const [phone, setPhone] = useState(candidates.length ? candidates[0].phone : '');
  const [waError, setWaError] = useState('');
  const chatId = toChatId(phone);
  const openChat = () => {
    if (!chatId) { setWaError('Enter a valid WhatsApp number with the country code, for example 18761234567.'); return; }
    saveDraft(chatId, wa);
    navigate('/whatsapp/chats/' + encodeURIComponent(chatId), { run: id, name: r.client || '', site: r.website || '', country: r.country || '' });
  };
  const email = (c.emails || [])[0] || '';
  const mailLink = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const edited = wa !== (o.whatsapp_message || '') || subject !== (o.email_subject || '') || body !== (o.email_body || '');
  const reset = () => { setWa(o.whatsapp_message || ''); setSubject(o.email_subject || ''); setBody(o.email_body || ''); };
  const words = wa.trim() ? wa.trim().split(/\s+/).length : 0;

  if (!items.length && !wa) {
    return (
      <section className="card">
        <h2>Our offer</h2>
        <p className="text">{o.fit_assessment || 'No stock matched this dealer, so no offer was written.'}</p>
      </section>
    );
  }

  return (
    <>
      <section className="card">
        <h2>Why this offer</h2>
        <p className="text">{o.fit_assessment || '-'}</p>
        {o.offer_summary && <p className="text muted">{o.offer_summary}</p>}
      </section>

      <section className="card card-flush">
        <div className="card-head-pad"><h2>Recommended from our stock ({items.length})</h2></div>
        <div className="table-scroll">
          <table className="t" style={{ minWidth: 780 }}>
            <thead><tr><th scope="col" style={{ width: '38%' }}>Vehicle</th><th scope="col" style={{ width: '11%' }}>Fuel</th><th scope="col" style={{ width: '14%' }}>Transmission</th><th scope="col" style={{ width: '14%' }}>Colour</th><th scope="col" style={{ width: '7%' }}>Qty</th><th scope="col" style={{ width: '16%' }}>Match</th></tr></thead>
            <tbody>
              {items.map((it) => {
                const [tone, label] = MATCH[it.matches_dealer] || MATCH.unknown;
                return (
                  <tr key={it.stock_id}>
                    <td><div className="cell-stack"><span className="cell-title" style={{ fontSize: 14 }}>{it.inventory_item}</span>{it.why_it_fits && <span className="cell-sub">{it.why_it_fits}</span>}</div></td>
                    <td>{it.fuel || '-'}</td><td>{it.transmission || '-'}</td><td>{it.color || '-'}</td><td>{it.qty_suggested}</td>
                    <td><Chip tone={tone}>{label}</Chip></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="cols">
        {sent ? (
          <section className="card card-lg" style={{ flex: '1 1 420px' }}>
            <div className="msg-meta"><h2>WhatsApp offer</h2><Chip tone="ok">Offer sent</Chip></div>
            <p className="text">The offer was sent on WhatsApp{sent.sentAt ? ' on ' + formatWhen(sent.sentAt) : ''}{sent.customerId ? ' to +' + sent.customerId.split('@')[0] : ''}. The conversation, and the AI replies, are in the chat.</p>
            <div className="row-wrap"><button type="button" className="btn btn-primary" onClick={() => navigate('/whatsapp/chats/' + encodeURIComponent(sent.customerId))}>Open chat</button></div>
          </section>
        ) : (
          <section className="card card-lg" style={{ flex: '1 1 420px' }}>
            <div className="msg-meta"><h2>WhatsApp message</h2><span className="hint">{words} words</span></div>
            <PriceNotice text={wa} />
            <label htmlFor="wa" className="sr-only">WhatsApp message</label>
            <textarea id="wa" className="input" rows={9} value={wa} onChange={(e) => setWa(e.target.value)} />
            <div className="field">
              <label htmlFor="wa-number">WhatsApp number (with country code)</label>
              <div className="row-wrap" style={{ gap: 8 }}>
                <input id="wa-number" className="input" style={{ flex: '1 1 200px' }} type="text" inputMode="tel" placeholder="18761234567" value={phone} onChange={(e) => { setPhone(e.target.value); setWaError(''); }} />
                {candidates.length > 1 && (
                  <select className="input" aria-label="Numbers found on the website" value="" onChange={(e) => { if (e.target.value) { setPhone(e.target.value); setWaError(''); } }}>
                    <option value="">Numbers found ({candidates.length})</option>
                    {candidates.map((x) => <option key={x.id} value={x.phone}>+{x.phone} ({x.kind})</option>)}
                  </select>
                )}
              </div>
              {waError && <span className="field-error">{waError}</span>}
            </div>
            <div className="row-wrap">
              <CopyButton text={wa} label="Copy message" className="btn btn-secondary" />
              <button type="button" className="btn btn-primary" onClick={openChat}>Open WhatsApp <IconExternal size={16} /></button>
            </div>
            <span className="hint">{chatId ? `Opens the chat with +${phone.replace(/\D/g, '')} here in the dashboard, with this message ready in the type bar. Press Send there.` : candidates.length ? 'Check the number above.' : 'No usable WhatsApp number was found on the website. Type the number to continue.'}</span>
          </section>
        )}

        <section className="card card-lg" style={{ flex: '1 1 420px' }}>
          <div className="msg-meta"><h2>Email</h2></div>
          <PriceNotice text={body} />
          <div className="field"><label htmlFor="subj">Subject</label><input id="subj" className="input" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
          <div className="field"><label htmlFor="body">Message</label><textarea id="body" className="input" rows={10} value={body} onChange={(e) => setBody(e.target.value)} /></div>
          <div className="row-wrap">
            <CopyButton text={`Subject: ${subject}\n\n${body}`} label="Copy email" className="btn btn-primary" />
            <a className="btn btn-secondary" href={mailLink}>Open mail app</a>
          </div>
          <span className="hint">{email ? `Will be addressed to ${email}.` : 'No email address was found for this dealer.'}</span>
        </section>
      </div>
      {edited && <div><button type="button" className="btn btn-secondary" onClick={reset}>Reset messages to the original text</button></div>}

      <div className="cols">
        {(o.objection_handling || []).length > 0 && <section className="card" style={{ flex: '1 1 320px' }}><h2>If they push back</h2><ul className="list">{o.objection_handling.map((x, i) => <li key={i}>{x}</li>)}</ul></section>}
        {(o.next_steps || []).length > 0 && <section className="card" style={{ flex: '1 1 320px' }}><h2>Next steps</h2><ul className="list">{o.next_steps.map((x, i) => <li key={i}>{x}</li>)}</ul></section>}
      </div>
    </>
  );
}

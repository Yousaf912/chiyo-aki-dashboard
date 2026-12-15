import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { navigate } from '../lib/router.js';
import { loadDraft, saveDraft, phoneOf } from '../lib/phone.js';
import { Alert, Chip, Spinner } from '../components/Ui.jsx';
import { IconBack, IconExternal, IconInfo, IconSearch, IconSend, IconTrash } from '../components/Icons.jsx';

const PLACEHOLDER = '[ADD PRICE]';
const chatPath = (id) => '/whatsapp/chats/' + encodeURIComponent(id);

const initials = (name) => {
  const w = String(name || '').replace(/^\+/, '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  if (/^\d/.test(w[0])) return '#';
  return (w[0][0] + (w[1] ? w[1][0] : '')).toUpperCase();
};
const timeOf = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
const sameDay = (a, b) => a.toDateString() === b.toDateString();
function dayLabel(iso) {
  const d = new Date(iso); const now = new Date();
  if (sameDay(d, now)) return 'Today';
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}
function listTime(iso) {
  if (!iso) return '';
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (sameDay(d, now)) return timeOf(iso);
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
const who = (dir) => (dir === 'out' ? 'You: ' : dir === 'ai' ? 'AI: ' : '');

function Avatar({ name, size = 44 }) {
  return <span className="wa-avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden="true">{initials(name)}</span>;
}

/* ---------------------------------------------------------------- chat list */
function ChatList({ chats, error, activeId, loaded }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (chats || []).filter((c) =>
      (!needle || (c.name + ' ' + c.phone + ' ' + (c.last_body || '')).toLowerCase().includes(needle)) &&
      (filter === 'all' || (filter === 'unread' && c.unread > 0) || (filter === 'off' && !c.ai_enabled)));
  }, [chats, q, filter]);
  const unreadTotal = (chats || []).reduce((n, c) => n + (c.unread > 0 ? 1 : 0), 0);
  return (
    <section className="wa-list" aria-label="Chats">
      <div className="wa-list-head">
        <h1>WhatsApp sales AI</h1>
        <div className="wa-search">
          <IconSearch size={16} />
          <label htmlFor="wa-q" className="sr-only">Search chats</label>
          <input id="wa-q" type="text" placeholder="Search name, number or message" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="wa-filters" role="group" aria-label="Filter chats">
          {[['all', 'All'], ['unread', 'Unread' + (unreadTotal ? ` (${unreadTotal})` : '')], ['off', 'AI off']].map(([k, label]) => (
            <button key={k} type="button" className={'wa-filter' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="wa-rows">
        {!loaded && !error && <div className="wa-empty"><Spinner /> Loading chats...</div>}
        {loaded && chats.length === 0 && !error && <div className="wa-empty"><strong>No chats yet</strong>Send an offer from <a href="#/website-data/results">Website data</a> and the chat will appear here. Customers who message your WhatsApp number appear here too.</div>}
        {loaded && chats.length > 0 && shown.length === 0 && <div className="wa-empty">No chats match.</div>}
        {shown.map((c) => (
          <a key={c.id} className={'wa-row' + (c.id === activeId ? ' active' : '')} href={'#' + chatPath(c.id)} aria-current={c.id === activeId ? 'page' : undefined}>
            <Avatar name={c.name} />
            <span className="wa-row-main">
              <span className="wa-row-top"><span className="wa-row-name">{c.name}</span><span className={'wa-row-time' + (c.unread ? ' unread' : '')}>{listTime(c.last_at)}</span></span>
              <span className="wa-row-bottom">
                <span className="wa-row-last">{c.last_body ? who(c.last_direction) + c.last_body : 'No messages yet'}</span>
                {!c.ai_enabled && <span className="wa-ai-off" title="AI replies are off for this customer">AI off</span>}
                {c.unread > 0 && <span className="wa-badge" aria-label={c.unread + ' unread'}>{c.unread}</span>}
              </span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- right panel */
const money = (n) => (n == null || n === '' ? '' : Number(n).toLocaleString('en-US'));
function InfoPanel({ chat, ctx, onClose }) {
  const p = chat.profile || {};
  const m = chat.meta || {};
  const run = m.source_run_id || ctx.run;
  const site = m.website || ctx.site;
  const budget = p.budget_min || p.budget_max ? [money(p.budget_min), money(p.budget_max)].filter(Boolean).join(' - ') : '';
  const rows = [
    ['Stage', p.sales_stage], ['Status', p.customer_status], ['Customer type', p.customer_type], ['Wants', p.preferred_vehicle], ['Fuel', p.fuel_type],
    ['Quantity', p.quantity], ['Budget', budget], ['Destination', [p.destination_port, p.destination_country].filter(Boolean).join(', ')],
    ['Timeline', p.purchase_timeline], ['Last objection', p.last_objection], ['Buying signal', p.buying_signal],
    ['Follow up', p.follow_up_at ? new Date(p.follow_up_at).toLocaleDateString() : ''],
  ].filter(([, v]) => v !== undefined && v !== null && v !== '');
  return (
    <aside className="wa-info" aria-label="Customer details">
      <div className="wa-info-head"><strong>Customer</strong><button type="button" className="wa-icon-btn" onClick={onClose} aria-label="Close customer panel">×</button></div>
      <div className="wa-info-who"><Avatar name={chat.name} size={72} /><h2>{chat.name}</h2>{chat.phone && <span className="muted">+{chat.phone}</span>}</div>
      {p.do_not_contact && <Alert tone="bad">This customer asked not to be contacted. Messages cannot be sent.</Alert>}
      <dl className="wa-facts">
        {m.country || ctx.country ? <><dt>Country</dt><dd>{m.country || ctx.country}</dd></> : null}
        {site ? <><dt>Website</dt><dd><a href={/^https?:/i.test(site) ? site : 'https://' + site} target="_blank" rel="noreferrer">{site.replace(/^https?:\/\//, '')} <IconExternal size={13} /></a></dd></> : null}
      </dl>
      <div className="wa-info-links">
        {run && <a className="btn btn-secondary" href={'#/website-data/results/' + encodeURIComponent(run)}>View website data</a>}
        {run && <a className="btn btn-secondary" href={'#/website-data/results/' + encodeURIComponent(run) + '/offer'}>View offer</a>}
      </div>
      <h3>What the AI knows</h3>
      {rows.length === 0
        ? <p className="muted small">Nothing yet. The AI fills this in as the customer talks.</p>
        : <dl className="wa-facts">{rows.map(([k, v]) => <div key={k} className="wa-fact"><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>}
      {p.notes && <><h3>Notes</h3><p className="small">{p.notes}</p></>}
    </aside>
  );
}

/* ------------------------------------------------------------------ chat view */
function ChatView({ id, ctx, onChanged, onBack }) {
  const [chat, setChat] = useState(null);
  const [error, setError] = useState('');
  const [text, setText] = useState(() => loadDraft(id));
  const [pending, setPending] = useState([]);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [info, setInfo] = useState(() => window.innerWidth >= 1280);
  const [aiBusy, setAiBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const scroller = useRef(null);
  const stick = useRef(true);
  const inputRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const d = await api.waChat(id);
      setChat(d.chat); setError('');
      if (d.chat.messages.some((m) => m.direction === 'in')) api.waRead(id).catch(() => {});
    } catch (e) { setError(e.message); }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 3000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => { saveDraft(id, text); }, [id, text]);
  useEffect(() => { const el = inputRef.current; if (el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 160) + 'px'; } }, [text]);
  useEffect(() => { if (inputRef.current) inputRef.current.focus(); }, [id]);

  const messages = chat ? chat.messages : [];
  // drop optimistic bubbles once the real message shows up
  const shownPending = pending.filter((pm) => !messages.some((m) => m.direction === 'out' && m.body === pm.body && new Date(m.at) >= new Date(pm.at) - 5000));
  const total = messages.length + shownPending.length;
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [total, chat && chat.id]);
  const onScroll = () => { const el = scroller.current; if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    if (body.includes(PLACEHOLDER)) { setSendError(`Replace ${PLACEHOLDER} with your final price before you send.`); return; }
    setSending(true); setSendError('');
    const at = new Date().toISOString();
    try {
      await api.waSend({ customerId: id, text: body, runId: ctx.run || '', name: ctx.name || '', website: ctx.site || '', country: ctx.country || '' });
      setPending((p) => [...p, { id: 'p' + Date.now(), body, at }]);
      setText(''); saveDraft(id, ''); stick.current = true;
      if (ctx.run || ctx.name || ctx.site) navigate(chatPath(id)); // clean the address bar, the chat now exists
      load(); onChanged();
    } catch (e) { setSendError(e.message); }
    setSending(false);
  };
  const remove = async () => {
    setDeleting(true); setSendError('');
    try { await api.waDelete(id); saveDraft(id, ''); onChanged(); navigate('/whatsapp'); }
    catch (e) { setSendError(e.message); setConfirmDel(false); setDeleting(false); }
  };
  const onKey = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } };

  const toggleAi = async () => {
    if (!chat || aiBusy) return;
    const next = !chat.meta.ai_enabled;
    setAiBusy(true);
    setChat({ ...chat, meta: { ...chat.meta, ai_enabled: next } });
    try { await api.waAi(id, next); onChanged(); } catch (e) { setSendError(e.message); load(); }
    setAiBusy(false);
  };

  const base = chat || { id, phone: phoneOf(id), name: '', meta: { ai_enabled: true }, profile: {}, messages: [] };
  const view = { ...base, name: (base.meta && base.meta.company_name) || ctx.name || base.name || (phoneOf(id) ? '+' + phoneOf(id) : 'New chat') };
  const aiOn = view.meta.ai_enabled !== false;
  const dnc = !!(view.profile && view.profile.do_not_contact);
  const all = [...messages.map((m) => ({ ...m, key: m.id })), ...shownPending.map((m) => ({ ...m, direction: 'out', status: 'sending', key: m.id }))];
  let lastDay = '';

  return (
    <section className="wa-chat" aria-label={'Chat with ' + view.name}>
      <header className="wa-chat-head">
        <button type="button" className="wa-icon-btn wa-back" onClick={onBack} aria-label="Back to chats"><IconBack /></button>
        <Avatar name={view.name} size={40} />
        <div className="wa-chat-title"><strong>{view.name}</strong><span>{view.phone ? '+' + view.phone : ''}{view.meta.country || ctx.country ? ' · ' + (view.meta.country || ctx.country) : ''}</span></div>
        <div className="wa-ai-switch">
          <span id="wa-ai-label">AI replies</span>
          <button type="button" role="switch" aria-checked={aiOn} aria-labelledby="wa-ai-label" className={'wa-switch' + (aiOn ? ' on' : '')} onClick={toggleAi} disabled={!chat || aiBusy}><span /></button>
          <span className={'wa-ai-state' + (aiOn ? ' on' : '')}>{aiOn ? 'On' : 'Off'}</span>
        </div>
        <button type="button" className={'wa-icon-btn' + (confirmDel ? ' on' : '')} onClick={() => setConfirmDel(!confirmDel)} aria-label="Delete chat" title="Delete chat"><IconTrash /></button>
        <button type="button" className={'wa-icon-btn' + (info ? ' on' : '')} onClick={() => setInfo(!info)} aria-label="Customer details" aria-pressed={info} title="Customer details"><IconInfo /></button>
      </header>

      {confirmDel && (
        <div className="wa-confirm" role="alertdialog" aria-label="Delete this chat">
          <span><strong>Delete this chat?</strong> All messages and everything the AI remembers about this customer (chat memory and saved profile) are removed. This cannot be undone. A customer who asked us not to contact them keeps only that opt-out flag.</span>
          <button type="button" className="btn btn-secondary" onClick={() => setConfirmDel(false)} disabled={deleting}>Cancel</button>
          <button type="button" className="btn-danger" onClick={remove} disabled={deleting}>{deleting ? 'Deleting...' : 'Delete chat'}</button>
        </div>
      )}
      <div className="wa-body">
        <div className="wa-pane">
          {error && <div className="wa-pane-alert"><Alert tone="warn">{error}</Alert></div>}
          {!aiOn && <div className="wa-banner">AI replies are off. The AI will not answer this customer. Type here to reply yourself.</div>}
          <div className="wa-thread" ref={scroller} onScroll={onScroll} role="log" aria-live="polite" aria-label="Messages">
            {!chat && !error && <div className="wa-empty"><Spinner /> Loading chat...</div>}
            {chat && all.length === 0 && <div className="wa-empty"><strong>No messages yet</strong>Check the message below and press Send to start the conversation.</div>}
            {all.map((m) => {
              const day = new Date(m.at).toDateString();
              const sep = day !== lastDay; lastDay = day;
              const mine = m.direction === 'out' || m.direction === 'ai';
              return (
                <div key={m.key} style={{ display: 'contents' }}>
                  {sep && <div className="wa-day"><span>{dayLabel(m.at)}</span></div>}
                  <div className={'wa-msg ' + (mine ? 'mine' : 'theirs') + (m.direction === 'ai' ? ' ai' : '')}>
                    {m.direction === 'ai' && <span className="wa-ai-tag">AI reply</span>}
                    <span className="wa-text">{m.body}</span>
                    <span className="wa-meta">{timeOf(m.at)}{mine && <span className={'wa-tick' + (m.status === 'sending' ? ' sending' : '')} aria-label={m.status === 'sending' ? 'Sending' : 'Sent'}>{m.status === 'sending' ? '○' : '✓'}</span>}</span>
                  </div>
                </div>
              );
            })}
          </div>
          {sendError && <div className="wa-pane-alert"><Alert tone="bad">{sendError}</Alert></div>}
          {dnc
            ? <div className="wa-banner bad">This customer asked not to be contacted, so you cannot send messages.</div>
            : (
              <form className="wa-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <label htmlFor="wa-input" className="sr-only">Message</label>
                <textarea id="wa-input" ref={inputRef} rows={1} placeholder={'Type a message to ' + view.name} value={text} onChange={(e) => { setText(e.target.value); if (sendError) setSendError(''); }} onKeyDown={onKey} />
                <button type="submit" className="wa-send" disabled={!text.trim() || sending} aria-label="Send message">{sending ? <Spinner /> : <IconSend size={20} />}</button>
              </form>
            )}
        </div>
        {info && <InfoPanel chat={view} ctx={ctx} onClose={() => setInfo(false)} />}
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------------- page */
export default function WhatsAppPage({ route }) {
  const activeId = route.parts[1] === 'chats' && route.parts[2] ? route.parts[2] : '';
  const [chats, setChats] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const loadList = useCallback(async () => {
    try { const d = await api.waChats(); setChats(d.chats); setError(''); }
    catch (e) { setError(e.message); }
    setLoaded(true);
  }, []);
  useEffect(() => {
    loadList();
    const t = setInterval(() => { if (!document.hidden) loadList(); }, 6000);
    return () => clearInterval(t);
  }, [loadList]);

  const q = route.query || {};
  const ctx = { run: q.run || '', name: q.name || '', site: q.site || '', country: q.country || '' };

  return (
    <div className={'wa' + (activeId ? ' has-chat' : '')}>
      <div className="wa-left">
        {error && <div className="wa-list-alert"><Alert tone="warn">{error}</Alert></div>}
        <ChatList chats={chats} error={error} activeId={activeId} loaded={loaded} />
      </div>
      {activeId
        ? <ChatView key={activeId} id={activeId} ctx={ctx} onChanged={loadList} onBack={() => navigate('/whatsapp')} />
        : (
          <section className="wa-chat wa-welcome" aria-label="No chat selected">
            <div><strong>Chiyo Aki WhatsApp sales AI</strong><p>Pick a chat on the left. Every customer has their own chat, and you decide per customer whether the AI answers.</p>
              <p className="muted small">To start a new conversation, open a dealer in <a href="#/website-data/results">Website data</a>, go to "Our offer" and press "Open WhatsApp".</p></div>
          </section>
        )}
    </div>
  );
}

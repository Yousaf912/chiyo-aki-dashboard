import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Alert, Chip, Loading, Spinner } from '../components/Ui.jsx';
import { IconExternal, IconRefresh } from '../components/Icons.jsx';

const STATUS = { draft: ['warn', 'Draft'], published: ['ok', 'Published'], failed: ['bad', 'Failed'] };
const TABS = [['drafts', 'Drafts'], ['published', 'Published'], ['all', 'All']];
const EMPTY = {
  drafts: ['No drafts.', 'Add a photo or video and the company caption above, then press Write post.'],
  published: ['Nothing published yet.', 'Posts that went live on your page are listed here with a link.'],
  all: ['No posts yet.', 'Add a photo or video and the company caption above to start.'],
};
const inTab = (x, f) => f === 'all' || (f === 'drafts' ? x.status === 'draft' || x.status === 'failed' : x.status === f);
function ago(iso) {
  const t = Date.parse(iso); if (!Number.isFinite(t)) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) { const m = Math.round(s / 60); return m + (m === 1 ? ' minute ago' : ' minutes ago'); }
  if (s < 86400) { const h = Math.round(s / 3600); return h + (h === 1 ? ' hour ago' : ' hours ago'); }
  const d = Math.round(s / 86400); return d + (d === 1 ? ' day ago' : ' days ago');
}
const mb = (n) => (n / 1048576 < 10 ? (n / 1048576).toFixed(1) : Math.round(n / 1048576)) + ' MB';

function Media({ post }) {
  const [bad, setBad] = useState(false);
  if (!post.mediaUrl || bad) return <div className="rp-nophoto">{post.mediaUrl ? 'The file is missing' : 'Text only'}</div>;
  if (post.mediaType === 'video') return <video src={post.mediaUrl} controls preload="metadata" onError={() => setBad(true)} aria-label="Video for this post" />;
  return <img src={post.mediaUrl} alt="Vehicle for this post" loading="lazy" onError={() => setBad(true)} />;
}

export default function RepostsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);
  const [filter, setFilter] = useState('drafts');
  const [texts, setTexts] = useState({});
  const [busy, setBusy] = useState({});
  const [media, setMedia] = useState(null); // { mediaId, mediaType, name, size, preview }
  const [uploading, setUploading] = useState(false);
  const [caption, setCaption] = useState('');
  const [prefs, setPrefs] = useState(null);
  const [writing, setWriting] = useState(false);
  const alive = useRef(true);
  const fileRef = useRef(null);

  const load = useCallback(async (first) => {
    try {
      const d = await api.fbPosts();
      if (!alive.current) return;
      setData(d); setError('');
      if (first) setPrefs(d.prefs);
    } catch (e) { if (alive.current) setError(e.message); }
  }, []);
  useEffect(() => { alive.current = true; load(true); return () => { alive.current = false; }; }, [load]);

  async function pick(e) {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    setMsg(null); setUploading(true);
    try {
      const r = await api.fbUpload(f);
      if (media && media.preview) URL.revokeObjectURL(media.preview);
      setMedia({ ...r, preview: URL.createObjectURL(f) });
    } catch (err) { setMsg({ tone: 'bad', text: err.message }); }
    setUploading(false); if (fileRef.current) fileRef.current.value = '';
  }
  const clearMedia = () => { if (media && media.preview) URL.revokeObjectURL(media.preview); setMedia(null); };

  async function write(e) {
    e.preventDefault();
    if (!caption.trim()) { setMsg({ tone: 'warn', text: 'Paste the company caption first.' }); return; }
    setWriting(true); setMsg(null);
    try {
      await api.fbWrite({ caption, mediaId: media ? media.mediaId : '', ...prefs });
      setMsg({ tone: 'ok', text: 'Post written. Check it below, edit if you like, then press Publish.' });
      setCaption(''); clearMedia(); setFilter('drafts'); await load();
    } catch (err) { setMsg({ tone: 'bad', text: err.message }); }
    setWriting(false);
  }
  const setBusyFor = (id, v) => setBusy((b) => { const n = { ...b }; if (v) n[id] = v; else delete n[id]; return n; });
  const textOf = (p) => (texts[p.id] !== undefined ? texts[p.id] : p.text);

  async function publish(p) {
    setBusyFor(p.id, 'publish'); setMsg(null);
    try {
      const r = await api.fbPublish(p.id, textOf(p));
      if (r.ok) { setMsg({ tone: 'ok', text: 'Published on your page.' }); setTexts((t) => { const n = { ...t }; delete n[p.id]; return n; }); }
      else setMsg({ tone: 'bad', text: r.error || 'Could not publish.' });
      await load();
    } catch (err) { setMsg({ tone: 'bad', text: err.message }); }
    setBusyFor(p.id, null);
  }
  async function again(p) {
    setBusyFor(p.id, 'again'); setMsg(null);
    try { await api.fbWrite({ caption: p.companyCaption, postId: p.id, ...prefs }); setTexts((t) => { const n = { ...t }; delete n[p.id]; return n; }); setMsg({ tone: 'ok', text: 'Written again with your current region and number.' }); await load(); }
    catch (err) { setMsg({ tone: 'bad', text: err.message }); }
    setBusyFor(p.id, null);
  }
  async function discard(p) {
    if (!window.confirm('Discard this draft and its photo or video?')) return;
    setBusyFor(p.id, 'discard');
    try { await api.fbDiscard(p.id); setMsg({ tone: 'ok', text: 'Discarded.' }); await load(); } catch (err) { setMsg({ tone: 'bad', text: err.message }); }
    setBusyFor(p.id, null);
  }

  const head = (
    <div className="page-head-text">
      <span className="page-eyebrow">WORKFLOW</span>
      <h1 className="page-title">Facebook reposts</h1>
      <p className="page-sub">Add the company's photo or video and its caption. The AI writes a short post about the vehicle for your page.</p>
    </div>
  );
  if (!data && error) return <>{head}<Alert tone="bad">{error}</Alert><div><button type="button" className="btn btn-secondary" onClick={() => load(true)}><IconRefresh size={16} /> Try again</button></div></>;
  if (!data || !prefs) return <>{head}<Loading>Loading...</Loading></>;

  const counts = { drafts: 0, published: 0, all: data.posts.length };
  data.posts.forEach((x) => { if (x.status === 'published') counts.published++; else counts.drafts++; });
  const items = data.posts.filter((x) => inTab(x, filter));
  const setPref = (patch) => setPrefs((p) => ({ ...p, ...patch }));

  return (
    <>
      {head}
      {!data.configured && <Alert tone="warn"><strong>Connect your Facebook page first.</strong> Open <a href="#/settings">Settings &gt; Facebook reposts</a>, enter your page ID, token and the Ollama address, and press Save. You can already write posts; publishing needs the page.</Alert>}
      {error && <Alert tone="bad">{error}</Alert>}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <form className="card card-lg" onSubmit={write}>
        <div className="card-head"><h2>New post</h2></div>
        <div className="field">
          <label htmlFor="rp-file">Photo or video</label>
          <div className="rp-pick">
            <input id="rp-file" ref={fileRef} className="input" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,.jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.m4v" onChange={pick} disabled={uploading} />
            {uploading && <span className="hint"><Spinner /> Uploading...</span>}
          </div>
          {media && (
            <div className="rp-preview">
              {media.mediaType === 'video' ? <video src={media.preview} controls preload="metadata" /> : <img src={media.preview} alt="Chosen vehicle" />}
              <div><strong>{media.name}</strong><span className="hint">{media.mediaType === 'video' ? 'Video' : 'Photo'}, {mb(media.size)}</span><button type="button" className="btn-link" onClick={clearMedia}>Remove</button></div>
            </div>
          )}
          <span className="hint">Photo up to 15 MB (JPG, PNG, WEBP) or video up to 200 MB (MP4, MOV). Leave empty for a text-only post.</span>
        </div>
        <div className="field">
          <label htmlFor="rp-caption">Company caption</label>
          <textarea id="rp-caption" className="input rp-source" rows={8} placeholder="Paste the company's caption here, as it is" value={caption} onChange={(e) => setCaption(e.target.value)} />
          <span className="hint">Phone numbers, e-mails, links, social media lines, hashtags and company details are removed automatically. Only the vehicle and its specifications are kept.</span>
        </div>
        <div className="two-col">
          <div className="field">
            <label htmlFor="rp-region">Your country or region</label>
            <input id="rp-region" className="input" placeholder="e.g. Dubai, Kenya, Australia" value={prefs.region} onChange={(e) => setPref({ region: e.target.value })} />
            <span className="hint">The AI checks what people there search for, and picks keywords and hashtags that fit.</span>
          </div>
          <div className="field">
            <label htmlFor="rp-phone">Phone number for this post</label>
            <input id="rp-phone" className="input" placeholder="+971 55 123 4567" value={prefs.phone} onChange={(e) => setPref({ phone: e.target.value })} />
            <span className="hint">Shown at the end of the post. Leave empty to show none.</span>
          </div>
        </div>
        <details className="rp-more">
          <summary>More options</summary>
          <div className="two-col">
            <div className="field"><label htmlFor="rp-block">Always remove these words</label><input id="rp-block" className="input" value={prefs.blockWords} onChange={(e) => setPref({ blockWords: e.target.value })} /><span className="hint">Lines containing them are dropped. Separate with commas, for example your company name.</span></div>
            <div className="field"><label htmlFor="rp-model">AI model in Ollama</label><input id="rp-model" className="input" value={prefs.model} onChange={(e) => setPref({ model: e.target.value })} /></div>
          </div>
        </details>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary btn-lg" disabled={writing || uploading || !caption.trim()}>{writing ? <><Spinner /> Writing... this can take a minute</> : 'Write post'}</button>
          <span className="hint">Hashtags come from what people search for in your region, not from live Facebook rankings.</span>
        </div>
      </form>

      <section className="card card-lg">
        <nav className="tabs rp-tabs" aria-label="Post filter">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" className={'tab' + (filter === id ? ' active' : '')} aria-current={filter === id ? 'true' : undefined} onClick={() => setFilter(id)}>
              {label}<span className="badge">{counts[id]}</span>
            </button>
          ))}
        </nav>
        {items.length === 0 && <div className="empty-dashed"><strong>{EMPTY[filter][0]}</strong> {EMPTY[filter][1]}</div>}
        <div className="rp-list">
          {items.map((x) => {
            const editable = x.status !== 'published';
            const [tone, label] = STATUS[x.status] || ['mute', x.status];
            const text = textOf(x);
            const b = busy[x.id];
            return (
              <article key={x.id} className={'rp-card ' + x.status}>
                <div className="rp-photo"><Media post={x} /></div>
                <div className="rp-body">
                  <div className="rp-meta">
                    <Chip tone={tone}>{label}</Chip>
                    <strong>{x.vehicle}</strong>
                    <span className="hint">{x.status === 'published' ? 'Published ' : 'Written '}{ago(x.updatedAt)}</span>
                    {x.publishedUrl && <a href={x.publishedUrl} target="_blank" rel="noreferrer">Open on Facebook <IconExternal size={13} /></a>}
                  </div>
                  {editable
                    ? <textarea className="input rp-caption" rows={11} aria-label="Post text" value={text} onChange={(e) => setTexts((t) => ({ ...t, [x.id]: e.target.value }))} />
                    : <p className="rp-text">{x.text}</p>}
                  {editable && <span className="hint">{text.length} characters. Short posts get read.</span>}
                  {x.usedFallback && <p className="hint">The AI did not give a usable answer, so this was written by simple rules. Check it before publishing.</p>}
                  {!x.searchWorked && <p className="hint">The keyword search was not available, so the hashtags are basic.</p>}
                  {x.status === 'failed' && x.error && <p className="field-error">Facebook said: {x.error}</p>}
                  <details className="rp-orig"><summary>Company caption</summary><p>{x.companyCaption}</p></details>
                  {editable && (
                    <div className="rp-actions">
                      <button type="button" className="btn btn-primary" disabled={!!b} onClick={() => publish(x)}>{b === 'publish' ? <><Spinner /> Publishing...</> : x.status === 'failed' ? 'Retry publish' : 'Publish'}</button>
                      <button type="button" className="btn btn-secondary" disabled={!!b} onClick={() => again(x)}>{b === 'again' ? <><Spinner /> Writing...</> : 'Write again'}</button>
                      <button type="button" className="btn btn-secondary" disabled={!!b} onClick={() => discard(x)}>Discard</button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}

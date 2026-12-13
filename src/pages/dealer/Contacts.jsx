import { Alert, CopyButton } from '../../components/Ui.jsx';
import { digits } from '../../lib/format.js';

function ContactCard({ title, items, render }) {
  return (
    <section className="card" style={{ flex: '1 1 300px' }}>
      <h2>{title}</h2>
      {items.length === 0
        ? <p className="text muted" style={{ fontSize: 14 }}>None found on the pages we read.</p>
        : <ul className="link-list">{items.map((x) => <li key={x}>{render(x)}</li>)}</ul>}
    </section>
  );
}

export default function Contacts({ r }) {
  const c = r.contacts || {};
  const emails = c.emails || [], phones = c.phones || [], wa = c.whatsapp || [];
  const socials = r.socials || [];
  const none = emails.length + phones.length + wa.length + socials.length === 0;
  const few = (r.pagesCrawled || 0) < 4;
  return (
    <>
      {none && <Alert tone="warn">No contact details were found.{few ? ` Only ${r.pagesCrawled || 0} page${r.pagesCrawled === 1 ? '' : 's'} could be read, and contact details are usually on the Contact page. Try "Run again".` : ''}</Alert>}
      <div className="row-wrap" style={{ gap: 24, alignItems: 'flex-start' }}>
        <ContactCard title="Emails" items={emails} render={(e) => <><a href={'mailto:' + e}>{e}</a><CopyButton text={e} label="Copy" className="btn-link" /></>} />
        <ContactCard title="Phones" items={phones} render={(p) => <><a href={'tel:' + digits(p)}>{p}</a><CopyButton text={p} label="Copy" className="btn-link" /></>} />
        <ContactCard title="WhatsApp" items={wa} render={(w) => <><a href={'https://wa.me/' + digits(w)} target="_blank" rel="noreferrer">+{digits(w)}</a><CopyButton text={w} label="Copy" className="btn-link" /></>} />
      </div>
      <section className="card">
        <h2>Social links</h2>
        {socials.length === 0
          ? <p className="text muted" style={{ fontSize: 14 }}>None found on the pages we read.</p>
          : <ul className="link-list">{socials.map((s) => <li key={s}><a href={s} target="_blank" rel="noreferrer">{s.replace(/^https?:\/\/(www\.)?/, '')}</a></li>)}</ul>}
      </section>
    </>
  );
}

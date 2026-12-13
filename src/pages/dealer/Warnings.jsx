import { Alert } from '../../components/Ui.jsx';

function tip(w) {
  if (/javascript/i.test(w)) return 'The site draws its content with JavaScript, so some details may be missing.';
  if (/only \d+ page/i.test(w)) return 'Few pages were readable. Try again later, or check the site opens normally in a browser.';
  if (/request/i.test(w) && /fail/i.test(w)) return 'Some pages blocked the crawler or did not answer in time.';
  if (/not crawled/i.test(w)) return 'The site is bigger than the page limit. Raise maxPages in the n8n "Input" node to read more.';
  if (/sections could not be analysed/i.test(w)) return 'Gemini was busy or hit a limit. Run the workflow again.';
  if (/price|cost/i.test(w)) return 'Check the offer text before you send it.';
  return '';
}

export default function Warnings({ r }) {
  const list = r.warnings || [];
  if (!list.length) return <Alert tone="ok">No warnings. This run was clean.</Alert>;
  return (
    <section className="card card-lg">
      <h2>Things to know about this run</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {list.map((w, i) => <Alert key={i} tone="warn"><strong>{w}</strong>{tip(w) && <div style={{ marginTop: 2 }}>{tip(w)}</div>}</Alert>)}
      </div>
    </section>
  );
}

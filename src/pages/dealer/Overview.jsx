import { ConfidenceChip } from '../../components/Ui.jsx';
import { cap, priceRangeText } from '../../lib/format.js';

const known = (v) => v && String(v).toLowerCase() !== 'unknown';

function Section({ title, children }) {
  return <section className="card"><h2>{title}</h2>{children}</section>;
}

export default function Overview({ r }) {
  const a = r.analysis || {};
  const sells = Array.isArray(a.what_they_sell) ? a.what_they_sell : [];
  const gaps = Array.isArray(a.gaps_or_opportunities) ? a.gaps_or_opportunities : [];
  if (a.parse_error) {
    return <div className="alert alert-warn"><div>The business analysis could not be read for this dealer. Press "Run again" to repeat it.</div></div>;
  }
  return (
    <div className="cols">
      <div className="stack" style={{ flex: '2 1 460px' }}>
        <Section title="Business summary"><p className="text">{a.business_summary || 'No summary available.'}</p></Section>
        <Section title="Target customers"><p className="text">{a.target_customers || 'Not stated on the website.'}</p></Section>
        <Section title="Stock signals"><p className="text">{a.stock_signals || 'Not stated on the website.'}</p></Section>
        {sells.length > 0 && (
          <section className="card card-flush">
            <div className="card-head-pad"><h2>What they sell</h2></div>
            <div className="table-scroll">
              <table className="t" style={{ minWidth: 560 }}>
                <thead><tr><th scope="col" style={{ width: '28%' }}>Item</th><th scope="col" style={{ width: '18%' }}>Brand</th><th scope="col" style={{ width: '18%' }}>Category</th><th scope="col" style={{ width: '36%' }}>Notes</th></tr></thead>
                <tbody>
                  {sells.map((s, i) => (
                    <tr key={i}><td>{s.item || '-'}</td><td>{known(s.brand) ? s.brand : '-'}</td><td>{s.category || '-'}</td><td className="muted">{s.notes || ''}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <Section title="Gaps and opportunities">
          {gaps.length ? <ul className="list">{gaps.map((g, i) => <li key={i}>{g}</li>)}</ul> : <p className="text muted">None found.</p>}
        </Section>
      </div>

      <aside className="card card-lg" style={{ flex: '1 1 280px' }}>
        <h2>Key facts</h2>
        <div className="kv"><span className="kv-k">Business type</span><span className="kv-v">{cap(a.business_type || 'unknown')}</span></div>
        <div className="kv"><span className="kv-k">Country</span><span className="kv-v">{r.country || '-'}</span></div>
        <div className="kv"><span className="kv-k">Pages crawled</span><span className="kv-v">{r.pagesCrawled ?? '-'}</span></div>
        <div className="kv"><span className="kv-k">Price range</span><span className="kv-v">{priceRangeText(a.price_range)}</span></div>
        <div className="kv"><span className="kv-k">AI confidence</span><ConfidenceChip value={a.confidence} /></div>
        <div className="kv"><span className="kv-k">Our stock available</span><span className="kv-v">{r.our_stock_count != null ? `${r.our_stock_count} units` : '-'}</span></div>
      </aside>
    </div>
  );
}

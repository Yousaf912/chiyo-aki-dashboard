import { useMemo, useState } from 'react';
import { Chip } from '../../components/Ui.jsx';
import { cap } from '../../lib/format.js';

const PAGE = 50;

export default function Vehicles({ r }) {
  const vehicles = Array.isArray(r.dealer_vehicles) ? r.dealer_vehicles : [];
  const mentioned = r.brands_mentioned_without_listing || [];
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const brands = useMemo(() => {
    const m = {};
    vehicles.forEach((v) => { const k = v.make || 'Unknown'; m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [vehicles]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return n ? vehicles.filter((v) => [v.make, v.model, v.year, v.trim_or_grade, v.fuel, v.condition, v.price_listed].join(' ').toLowerCase().includes(n)) : vehicles;
  }, [vehicles, q]);

  return (
    <>
      <section className="card card-flush">
        <div className="card-head-pad">
          <h2>Vehicles the dealer sells ({vehicles.length})</h2>
          {brands.length > 0 && <div className="chips">{brands.map(([b, n]) => <Chip key={b} tone="mute">{b} x{n}</Chip>)}</div>}
        </div>
        {vehicles.length === 0 ? (
          <div className="empty-box"><strong>No individual vehicles were found</strong><span>The website may not list vehicles, or loads them with JavaScript. Check the Warnings tab.</span></div>
        ) : (
          <>
            <div className="toolbar">
              <label htmlFor="vq" className="sr-only">Search vehicles</label>
              <input id="vq" className="input search" type="text" placeholder="Search make, model, year..." value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
            </div>
            <div className="table-scroll">
              <table className="t" style={{ minWidth: 860 }}>
                <thead><tr><th scope="col" style={{ width: '13%' }}>Make</th><th scope="col" style={{ width: '17%' }}>Model</th><th scope="col" style={{ width: '8%' }}>Year</th><th scope="col" style={{ width: '16%' }}>Trim</th><th scope="col" style={{ width: '13%' }}>Fuel</th><th scope="col" style={{ width: '10%' }}>Condition</th><th scope="col" style={{ width: '15%' }}>Listed price</th><th scope="col" style={{ width: '8%' }}><br /></th></tr></thead>
                <tbody>
                  {shown.slice(0, limit).map((v, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 600 }}>{v.make || '-'}</td>
                      <td>{v.model || '-'}</td>
                      <td>{v.year || '-'}</td>
                      <td>{[v.trim_or_grade, v.drive].filter(Boolean).join(' / ') || '-'}</td>
                      <td>{v.fuel || '-'}</td>
                      <td>{v.condition && v.condition !== 'unknown' ? cap(v.condition) : '-'}</td>
                      <td>{v.price_listed || '-'}</td>
                      <td className="r">{v.source_url ? <a href={v.source_url} target="_blank" rel="noreferrer">Page</a> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {shown.length > limit && <div className="empty-dashed"><button type="button" className="btn-link" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more ({shown.length - limit} left)</button></div>}
            {shown.length === 0 && <div className="empty-dashed">No vehicles match your search.</div>}
          </>
        )}
      </section>
      {mentioned.length > 0 && (
        <section className="card">
          <h2>Brands and models mentioned without a listing</h2>
          <div className="chips">{mentioned.map((m) => <Chip key={m} tone="info">{m}</Chip>)}</div>
        </section>
      )}
    </>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { calculate, teamFeeFor, fmt, summaryText, DEFAULT_TIERS, DEFAULTS } from '../lib/cnf.js';
import { Alert, Chip, Spinner, CopyButton } from '../components/Ui.jsx';
import { IconPlus, IconTrash } from '../components/Icons.jsx';

const ROUND_FREIGHT = [[0, 'No rounding'], [1000, 'Up to the next 1,000 yen'], [10000, 'Up to the next 10,000 yen'], [50000, 'Up to the next 50,000 yen']];
const ROUND_CNF = [[0, 'No rounding'], [10, 'Up to the next 10 USD'], [50, 'Up to the next 50 USD'], [100, 'Up to the next 100 USD']];

function Num({ id, value, onChange, suffix, placeholder, step }) {
  return (
    <div className="cnf-num">
      <input id={id} className="input" inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder} step={step} onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, ''))} />
      {suffix && <span className="cnf-suffix">{suffix}</span>}
    </div>
  );
}

function Step({ n, title, children, aside }) {
  return (
    <section className="card card-lg cnf-step">
      <header className="cnf-step-head"><span className="cnf-badge">{n}</span><h2>{title}</h2>{aside}</header>
      {children}
    </section>
  );
}

export default function CnfPage() {
  const [cfg, setCfg] = useState(null);
  const [tiers, setTiers] = useState(DEFAULT_TIERS);
  const [base, setBase] = useState('');
  const [auction, setAuction] = useState(String(DEFAULTS.auctionFeeYen));
  const [teamManual, setTeamManual] = useState(false);
  const [teamValue, setTeamValue] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [year, setYear] = useState('');
  const [dim, setDim] = useState({ l: '', w: '', h: '' });
  const [dimInfo, setDimInfo] = useState(null);
  const [dimBusy, setDimBusy] = useState(false);
  const [dimErr, setDimErr] = useState('');
  const [perM3, setPerM3] = useState(String(DEFAULTS.freightPerM3Usd));
  const [rate, setRate] = useState('');
  const [rateInfo, setRateInfo] = useState(null);
  const [rateBusy, setRateBusy] = useState(false);
  const [rateErr, setRateErr] = useState('');
  const [profit, setProfit] = useState(String(DEFAULTS.profitPct));
  const [rateTotal, setRateTotal] = useState('');
  const [freightRound, setFreightRound] = useState(0);
  const [cnfRound, setCnfRound] = useState(0);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);

  function fetchRate() {
    setRateBusy(true); setRateErr('');
    api.cnfRate().then((r) => {
      if (r.ok) { setRate(String(r.rate)); setRateInfo(r); } else setRateErr(r.error || 'Could not get the rate.');
    }).catch((e) => setRateErr(e.message)).finally(() => setRateBusy(false));
  }
  useEffect(() => {
    api.cnfConfig().then((c) => {
      setCfg(c); setTiers(c.tiers); setAuction(String(c.auctionFeeYen)); setPerM3(String(c.freightPerM3Usd)); setProfit(String(c.profitPct)); setFreightRound(c.freightRoundYen); setCnfRound(c.cnfRoundUsd);
    }).catch(() => setCfg({}));
    fetchRate();
  }, []);

  function findSize() {
    setDimBusy(true); setDimErr(''); setDimInfo(null);
    api.cnfDimensions({ vehicle, year }).then((r) => {
      if (r.ok) { setDimInfo(r); setDim({ l: String(r.best.length_mm), w: String(r.best.width_mm), h: String(r.best.height_mm) }); }
      else setDimErr(r.error || 'No size found.');
    }).catch((e) => setDimErr(e.message)).finally(() => setDimBusy(false));
  }
  const useSize = (a) => setDim({ l: String(a.length_mm), w: String(a.width_mm), h: String(a.height_mm) });

  const auto = useMemo(() => teamFeeFor(base, tiers), [base, tiers]);
  const result = useMemo(() => calculate({
    baseYen: base, auctionFeeYen: auction, teamFeeYen: teamManual ? teamValue : '', lengthMm: dim.l, widthMm: dim.w, heightMm: dim.h,
    freightPerM3Usd: perM3, usdJpy: rate, usdJpyTotal: rateTotal, profitPct: profit, freightRoundYen: freightRound, cnfRoundUsd: cnfRound, tiers,
  }), [base, auction, teamManual, teamValue, dim, perM3, rate, rateTotal, profit, freightRound, cnfRound, tiers]);
  const m3Preview = useMemo(() => { const l = Number(dim.l), w = Number(dim.w), h = Number(dim.h); return l > 0 && w > 0 && h > 0 ? { l: l / 1000, w: w / 1000, h: h / 1000, m3: (l / 1000) * (w / 1000) * (h / 1000) } : null; }, [dim]);
  const sizeChanged = dimInfo && (String(dimInfo.best.length_mm) !== dim.l || String(dimInfo.best.width_mm) !== dim.w || String(dimInfo.best.height_mm) !== dim.h);

  async function saveDefaults(extra = {}) {
    setSaving(true); setMsg(null);
    try {
      const c = await api.cnfSaveConfig({ auctionFeeYen: Number(String(auction).replace(/,/g, '')), freightPerM3Usd: Number(perM3), profitPct: Number(profit), freightRoundYen: freightRound, cnfRoundUsd: cnfRound, ...extra });
      setCfg(c); setTiers(c.tiers); setMsg({ tone: 'ok', text: 'Saved. These are now your default values.' });
    } catch (e) { setMsg({ tone: 'bad', text: e.message }); }
    setSaving(false);
  }
  const setTier = (i, patch) => setTiers((t) => t.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const tierKind = (t) => (t.pct != null ? 'pct' : 'fee');
  const addTier = () => setTiers((t) => { const last = t[t.length - 1]; const prev = t[t.length - 2]; const up = (prev && prev.upTo ? prev.upTo : 0) + 1000000; return [...t.slice(0, -1), { upTo: up, fee: 0 }, last]; });
  const delTier = (i) => setTiers((t) => (t.length > 1 && t[i].upTo !== null ? t.filter((_, j) => j !== i) : t));
  function resetAll() { setBase(''); setVehicle(''); setYear(''); setDim({ l: '', w: '', h: '' }); setDimInfo(null); setDimErr(''); setTeamManual(false); setTeamValue(''); setMsg(null); }

  const vehicleLabel = [vehicle, year].filter(Boolean).join(' ');
  const r = result;

  return (
    <>
      <div className="page-head-text">
        <span className="page-eyebrow">JAPAN</span>
        <h1 className="page-title">Japan vehicle price (CNF)</h1>
        <p className="page-sub">Work out the CNF price to Jamaica for a vehicle bought in Japan: base price, fees, freight by size, today's exchange rate and your profit.</p>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="cnf-layout">
        <div className="cnf-steps">
          <Step n="1" title="Base price">
            <div className="field"><label htmlFor="cnf-base">Vehicle base price (yen)</label>
              <Num id="cnf-base" value={base} onChange={setBase} suffix="yen" placeholder="for example 1,620,000" /></div>
          </Step>

          <Step n="2" title="Auction fee">
            <div className="field"><label htmlFor="cnf-auction">Auction fee (yen)</label>
              <Num id="cnf-auction" value={auction} onChange={setAuction} suffix="yen" />
              <span className="hint">Normally {fmt(cfg && cfg.auctionFeeYen ? cfg.auctionFeeYen : DEFAULTS.auctionFeeYen)} yen. Change it for this vehicle if the auction charged something else.</span></div>
          </Step>

          <Step n="3" title="Team fee (supplier fee)">
            <p className="cnf-line">
              {auto ? <>Worked out from the base price: <strong>{fmt(auto.fee)} yen</strong> <span className="muted">({auto.label})</span></> : <span className="muted">Enter the base price to see the team fee.</span>}
            </p>
            <label className="cnf-check"><input type="checkbox" checked={teamManual} onChange={(e) => { setTeamManual(e.target.checked); if (e.target.checked && !teamValue && auto) setTeamValue(String(auto.fee)); }} /> Change the team fee for this vehicle</label>
            {teamManual && <div className="field" style={{ marginTop: 8 }}><label htmlFor="cnf-team">Team fee (yen)</label><Num id="cnf-team" value={teamValue} onChange={setTeamValue} suffix="yen" /></div>}
            <details className="cnf-details">
              <summary>Fee table</summary>
              <p className="hint">The team fee depends on the base price. A row applies when the base price is up to and including its limit. The last row has no limit.</p>
              <div className="table-scroll"><table className="t cnf-tiers">
                <thead><tr><th>Base price up to (yen)</th><th>Type</th><th>Fee</th><th aria-label="Remove" /></tr></thead>
                <tbody>{tiers.map((t, i) => (
                  <tr key={i}>
                    <td>{t.upTo === null ? <span className="muted">No limit (and above)</span> : <input className="input" aria-label={'Limit of row ' + (i + 1)} value={t.upTo} onChange={(e) => setTier(i, { upTo: e.target.value.replace(/[^0-9]/g, '') })} />}</td>
                    <td><select className="input" aria-label={'Type of row ' + (i + 1)} value={tierKind(t)} onChange={(e) => setTier(i, e.target.value === 'pct' ? { pct: 5, fee: undefined } : { fee: 0, pct: undefined })}><option value="fee">Fixed yen</option><option value="pct">% of base price</option></select></td>
                    <td><input className="input" aria-label={'Fee of row ' + (i + 1)} value={t.pct != null ? t.pct : t.fee} onChange={(e) => setTier(i, t.pct != null ? { pct: e.target.value.replace(/[^0-9.]/g, '') } : { fee: e.target.value.replace(/[^0-9]/g, '') })} /></td>
                    <td>{t.upTo !== null && <button type="button" className="icon-btn danger" aria-label={'Remove row ' + (i + 1)} onClick={() => delTier(i)}><IconTrash size={16} /></button>}</td>
                  </tr>))}</tbody>
              </table></div>
              <div className="row-wrap" style={{ marginTop: 10 }}>
                <button type="button" className="btn btn-sm" onClick={addTier}><IconPlus size={14} /> Add row</button>
                <button type="button" className="btn btn-sm" onClick={() => setTiers(DEFAULT_TIERS)}>Back to the notebook table</button>
                <button type="button" className="btn btn-sm btn-primary" disabled={saving} onClick={() => saveDefaults({ tiers: tiers.map((t) => ({ ...t, upTo: t.upTo === null ? null : Number(t.upTo), ...(t.pct != null ? { pct: Number(t.pct) } : { fee: Number(t.fee) }) })) })}>Save fee table</button>
              </div>
            </details>
          </Step>

          <Step n="4" title="Freight to Jamaica">
            <div className="cnf-grid2">
              <div className="field"><label htmlFor="cnf-vehicle">Vehicle name and model</label>
                <input id="cnf-vehicle" className="input" value={vehicle} placeholder="for example Toyota Aqua" onChange={(e) => setVehicle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && vehicle.trim().length >= 3) findSize(); }} /></div>
              <div className="field"><label htmlFor="cnf-year">Model year (helps accuracy)</label>
                <input id="cnf-year" className="input" inputMode="numeric" maxLength={4} value={year} placeholder="2023" onChange={(e) => setYear(e.target.value.replace(/[^0-9]/g, ''))} /></div>
            </div>
            <div className="row-wrap"><button type="button" className="btn btn-primary" onClick={findSize} disabled={dimBusy || vehicle.trim().length < 3}>{dimBusy ? <><Spinner /> Searching the web...</> : 'Find size'}</button>
              <span className="hint">Searches the web for the official length, width and height. You can change the numbers below.</span></div>
            {dimErr && <Alert tone="warn">{dimErr}</Alert>}
            {dimInfo && (
              <div className="cnf-found">
                <div className="row-wrap"><Chip tone={dimInfo.confidence === 'high' ? 'ok' : 'warn'}>{dimInfo.confidence === 'high' ? 'Confirmed by ' + dimInfo.best.agreeing_sources + ' websites' : 'Check this size'}</Chip>
                  <span className="muted">{dimInfo.note}</span></div>
                <div className="cnf-sources">{(dimInfo.best.sources || []).map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer noopener">{s.domain || s.title}</a>)}</div>
                {dimInfo.alternatives && dimInfo.alternatives.length > 0 && (
                  <div className="cnf-alts"><span className="muted">Other sizes found (older or other versions):</span>
                    {dimInfo.alternatives.map((a, i) => <button type="button" key={i} className="btn btn-sm" onClick={() => useSize(a)} title={a.variant || ''}>{fmt(a.length_mm)} × {fmt(a.width_mm)} × {fmt(a.height_mm)} mm</button>)}</div>)}
              </div>
            )}
            <div className="cnf-grid3">
              <div className="field"><label htmlFor="cnf-l">Length (mm)</label><Num id="cnf-l" value={dim.l} onChange={(v) => setDim({ ...dim, l: v })} suffix="mm" /></div>
              <div className="field"><label htmlFor="cnf-w">Width (mm)</label><Num id="cnf-w" value={dim.w} onChange={(v) => setDim({ ...dim, w: v })} suffix="mm" /></div>
              <div className="field"><label htmlFor="cnf-h">Height (mm)</label><Num id="cnf-h" value={dim.h} onChange={(v) => setDim({ ...dim, h: v })} suffix="mm" /></div>
            </div>
            {sizeChanged && <span className="hint">You changed the size found on the web.</span>}
            <p className="cnf-line">{m3Preview ? <>In metres: {fmt(m3Preview.l, 3)} × {fmt(m3Preview.w, 3)} × {fmt(m3Preview.h, 3)} = <strong>{fmt(m3Preview.m3, 5)} m³</strong></> : <span className="muted">Enter length, width and height (in mm) to get the cubic metres.</span>}</p>
            <div className="cnf-grid2">
              <div className="field"><label htmlFor="cnf-perm3">Freight per m³ for Jamaica (USD)</label><Num id="cnf-perm3" value={perM3} onChange={setPerM3} suffix="USD" /></div>
              <div className="field"><label htmlFor="cnf-rate">USD to yen rate (1 USD = ? yen)</label><Num id="cnf-rate" value={rate} onChange={setRate} suffix="yen" /></div>
            </div>
            <div className="row-wrap"><button type="button" className="btn btn-sm" onClick={fetchRate} disabled={rateBusy}>{rateBusy ? <><Spinner /> Getting rate...</> : "Get today's rate"}</button>
              {rateInfo && !rateErr && <span className="hint">Rate {rateInfo.rate} from {rateInfo.source}{rateInfo.date ? ', ' + rateInfo.date : ''}. It is a daily market rate; change it if your supplier uses another.</span>}
              {rateErr && <span className="field-error">{rateErr}</span>}</div>
            {r.ok && <p className="cnf-line">{fmt(r.m3, 5)} m³ × {fmt(Number(String(perM3).replace(/,/g, '')))} USD = <strong>{fmt(r.freightUsd, 2)} USD</strong> → <strong>{fmt(r.freightYen)} yen</strong></p>}
          </Step>

          <Step n="5" title="Your profit">
            <div className="field"><label htmlFor="cnf-profit">Profit (% of the total in USD)</label><Num id="cnf-profit" value={profit} onChange={setProfit} suffix="%" /></div>
            <details className="cnf-details">
              <summary>More options</summary>
              <div className="cnf-grid2">
                <div className="field"><label htmlFor="cnf-rate2">Different rate for the final yen to USD step (optional)</label><Num id="cnf-rate2" value={rateTotal} onChange={setRateTotal} suffix="yen" placeholder="same as above" />
                  <span className="hint">Leave empty to use one rate for everything.</span></div>
                <div className="field"><label htmlFor="cnf-fr">Round the freight in yen</label><select id="cnf-fr" className="input" value={freightRound} onChange={(e) => setFreightRound(Number(e.target.value))}>{ROUND_FREIGHT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
                <div className="field"><label htmlFor="cnf-cr">Round the CNF price</label><select id="cnf-cr" className="input" value={cnfRound} onChange={(e) => setCnfRound(Number(e.target.value))}>{ROUND_CNF.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              </div>
            </details>
            <div className="row-wrap"><button type="button" className="btn btn-sm" disabled={saving} onClick={() => saveDefaults()}>Save these as my defaults</button><span className="hint">Saves the auction fee, freight rate per m³, profit % and rounding.</span></div>
          </Step>
        </div>

        <aside className="cnf-result card card-lg" aria-live="polite">
          <h2>CNF price</h2>
          {!r.ok && <p className="muted">Still needed: {r.missing.join(', ')}.</p>}
          {r.ok && (
            <>
              <div className="cnf-big"><span>{fmt(r.cnfUsd, 2)}</span> USD</div>
              <div className="muted">about {fmt(r.cnfYen)} yen</div>
              <dl className="cnf-list">
                <div><dt>Base price</dt><dd>{fmt(r.baseYen)} yen</dd></div>
                <div><dt>Auction fee</dt><dd>{fmt(r.auctionYen)} yen</dd></div>
                <div><dt>Team fee{r.teamIsManual ? ' (changed)' : ''}</dt><dd>{fmt(r.teamYen)} yen</dd></div>
                <div><dt>Freight ({fmt(r.m3, 3)} m³)</dt><dd>{fmt(r.freightYen)} yen</dd></div>
                <div className="cnf-sum"><dt>Total in yen</dt><dd>{fmt(r.totalYen)} yen</dd></div>
                <div><dt>Total in USD (rate {fmt(r.rateTotal, 2)})</dt><dd>{fmt(r.totalUsd, 2)} USD</dd></div>
                <div><dt>Profit {fmt(r.profitPct, 2)}%</dt><dd>{fmt(r.profitUsd, 2)} USD</dd></div>
                <div className="cnf-sum"><dt>CNF{cnfRound ? ' (rounded)' : ''}</dt><dd>{fmt(r.cnfUsd, 2)} USD</dd></div>
              </dl>
              {dimInfo && dimInfo.confidence !== 'high' && !sizeChanged && <Alert tone="warn">The size came from one website only. Check it before you send this price.</Alert>}
              <div className="row-wrap"><CopyButton text={summaryText(vehicleLabel, r)} label="Copy summary" /><button type="button" className="btn" onClick={resetAll}>New vehicle</button></div>
            </>
          )}
        </aside>
      </div>
    </>
  );
}

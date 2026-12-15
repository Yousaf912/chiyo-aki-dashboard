// Japanese vehicle price calculation (CNF to Jamaica), following the notebook pages.
// Pure functions, no network: the screen and the tests both use this file.

// Team fee (also called partner fee or supplier fee) by base price in yen.
// A tier applies when the base price is up to and including "upTo". Either a fixed fee in yen or a percent of the base price.
export const DEFAULT_TIERS = [
  { upTo: 500000, fee: 60000 },
  { upTo: 1000000, fee: 80000 },
  { upTo: 2000000, fee: 120000 },
  { upTo: 3000000, fee: 150000 },
  { upTo: 4000000, pct: 6 },
  { upTo: 5000000, pct: 7.5 },
  { upTo: null, pct: 10 },
];

export const DEFAULTS = { auctionFeeYen: 40000, freightPerM3Usd: 180, profitPct: 10, freightRoundYen: 0, cnfRoundUsd: 0, tiers: DEFAULT_TIERS };

const num = (v) => { if (v === '' || v == null) return NaN; const n = Number(String(v).replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : NaN; };
const roundUp = (v, step) => (step > 0 ? Math.ceil(v / step - 1e-9) * step : v);

export function teamFeeFor(baseYen, tiers = DEFAULT_TIERS) {
  const base = num(baseYen);
  if (!(base >= 0)) return null;
  const list = [...tiers].sort((a, b) => (a.upTo == null ? Infinity : a.upTo) - (b.upTo == null ? Infinity : b.upTo));
  const t = list.find((x) => x.upTo == null || base <= x.upTo) || list[list.length - 1];
  if (!t) return null;
  const fee = t.pct != null ? Math.round(base * t.pct / 100) : Number(t.fee);
  return { fee, tier: t, label: tierLabel(t, list) };
}

export function tierLabel(t, list) {
  const i = list.indexOf(t);
  const from = i > 0 ? list[i - 1].upTo : 0;
  const m = (v) => (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' million';
  const range = t.upTo == null ? `above ${m(from)} yen` : `${m(from)} to ${m(t.upTo)} yen`;
  return `${range}: ${t.pct != null ? t.pct + '% of the base price' : Number(t.fee).toLocaleString('en-US') + ' yen'}`;
}

// i: { baseYen, auctionFeeYen, teamFeeYen (empty = automatic), lengthMm, widthMm, heightMm, freightPerM3Usd, usdJpy, usdJpyTotal (optional), profitPct, freightRoundYen, cnfRoundUsd, tiers }
export function calculate(i) {
  const baseYen = num(i.baseYen), auction = num(i.auctionFeeYen), L = num(i.lengthMm), W = num(i.widthMm), H = num(i.heightMm);
  const rate = num(i.usdJpy), rateTotal = num(i.usdJpyTotal) > 0 ? num(i.usdJpyTotal) : rate;
  const perM3 = num(i.freightPerM3Usd), profitPct = num(i.profitPct);
  const missing = [];
  if (!(baseYen > 0)) missing.push('base price');
  if (!(auction >= 0)) missing.push('auction fee');
  if (!(L > 0 && W > 0 && H > 0)) missing.push('length, width and height');
  if (!(perM3 > 0)) missing.push('freight rate per m3');
  if (!(rate > 0)) missing.push('USD to yen rate');
  if (!(profitPct >= 0)) missing.push('profit percent');
  const auto = teamFeeFor(baseYen, i.tiers || DEFAULT_TIERS);
  const manualTeam = num(i.teamFeeYen);
  const teamYen = manualTeam >= 0 ? manualTeam : auto ? auto.fee : NaN;
  if (!(teamYen >= 0) && baseYen > 0) missing.push('team fee');
  if (missing.length) return { ok: false, missing, team: auto, teamYen: Number.isFinite(teamYen) ? teamYen : null };

  const lenM = L / 1000, widM = W / 1000, heiM = H / 1000;     // millimetres to metres
  const m3 = lenM * widM * heiM;
  const freightUsd = m3 * perM3;
  const freightYenRaw = freightUsd * rate;
  const freightYen = roundUp(freightYenRaw, num(i.freightRoundYen) || 0);
  const totalYen = baseYen + auction + teamYen + freightYen;
  const totalUsd = totalYen / rateTotal;
  const profitUsd = totalUsd * profitPct / 100;
  const cnfUsdExact = totalUsd + profitUsd;
  const cnfUsd = roundUp(cnfUsdExact, num(i.cnfRoundUsd) || 0);
  return {
    ok: true, lenM, widM, heiM, m3, freightUsd, freightYenRaw, freightYen,
    baseYen, auctionYen: auction, teamYen, team: auto, teamIsManual: manualTeam >= 0,
    totalYen, totalUsd, profitPct, profitUsd, cnfUsdExact, cnfUsd, rate, rateTotal,
    cnfYen: cnfUsd * rateTotal,
  };
}

export const fmt = (v, d = 0) => (Number.isFinite(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '-');

export function summaryText(vehicle, r) {
  const L = [];
  if (vehicle) L.push(vehicle);
  L.push(`Base price: ${fmt(r.baseYen)} yen`, `Auction fee: ${fmt(r.auctionYen)} yen`, `Team fee: ${fmt(r.teamYen)} yen`,
    `Freight: ${fmt(r.m3, 5)} m3 = ${fmt(r.freightUsd, 2)} USD = ${fmt(r.freightYen)} yen`,
    `Total: ${fmt(r.totalYen)} yen = ${fmt(r.totalUsd, 2)} USD (rate ${fmt(r.rateTotal, 2)})`,
    `Profit ${fmt(r.profitPct, 2)}%: ${fmt(r.profitUsd, 2)} USD`, `CNF: ${fmt(r.cnfUsd, 2)} USD`);
  return L.join('\n');
}

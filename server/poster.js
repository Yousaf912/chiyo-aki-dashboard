// "Car poster": prepares what the studio container needs to draw a poster (feature icons from the icon library that the
// video designs already use, cleaned texts) and suggests features + icons from a description. No price is ever added.
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ICONS, composite } = require('./design-icons4');
const smart = require('./design-smart');

const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const st = (c, w = 14) => `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const WH = '#FFFFFF';
const wrap = (body) => (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">${body(c)}</svg>`;

// a few icons that only posters need (same look: white lines, brand colour accents)
const EXTRA = {
  diamond: wrap((c) => `<path d="M110 120 H290 L350 190 L200 350 L50 190 Z" ${st(WH)}/><path d="M50 190 H350 M150 120 L200 190 L250 120 M200 190 L200 350" ${st(c.acc, 10)}/>`),
  truck: wrap((c) => `<path d="M40 250 V190 H150 L190 130 H290 L330 190 L370 205 V250 Z" ${st(WH)}/><circle cx="120" cy="262" r="30" fill="#2b2b2b" stroke="${WH}" stroke-width="14"/><circle cx="296" cy="262" r="30" fill="#2b2b2b" stroke="${WH}" stroke-width="14"/><path d="M196 138 H284 L312 184 H196 Z" fill="${c.acc}"/>`),
  mountain: wrap((c) => `<path d="M30 320 L150 130 L220 240 L270 170 L370 320 Z" fill="${WH}"/><path d="M150 130 L124 172 L150 160 L172 176 Z" fill="${c.acc}"/>`),
};
const NAMES = {
  engine: 'Engine', turbo: 'Turbo', motor: 'Electric motor', hybrid: 'Hybrid', phev: 'Plug-in hybrid', mhev: 'Mild hybrid', battery: 'Battery', charging: 'Charging', fuel: 'Fuel', road: 'Range / road',
  gauge: 'Speed', power: 'Power', torque: 'Torque', regen: 'Energy recovery', transmission: 'Gearbox', awd: '4WD / AWD', snow: 'Snow mode', modes: 'Drive modes', brake: 'Brakes', shield: 'Safety',
  airbag: 'Airbags', camera: 'Camera', lights: 'Lights', screen: 'Screen', wifi: 'Connected', wireless: 'Wireless charging', seat: 'Seats', fan: 'Climate', sun: 'Sunroof', wheel: 'Wheels',
  cargo: 'Cargo', wrench: 'Warranty / service', sound: 'Sound', key: 'Keyless', size: 'Size', aero: 'Aerodynamics', eco: 'Efficiency', adas: 'Driver assist', diamond: 'Premium design', truck: 'Rugged / pickup', mountain: 'Off-road / terrain',
};
const ICON_LIST = Object.keys(NAMES).filter((id) => ICONS[id] || EXTRA[id]).map((id) => ({ id, name: NAMES[id] }));

const EXTRA_WORDS = [
  ['truck', /\b(?:rugged|tough|durab\w*|strong|workhorse|pick-?up|double cab|utility|hauling)\b/i],
  ['diamond', /\b(?:premium|luxur\w*|design|style|styl\w+|elegan\w*|exclusive|quality|finish)\b/i],
  ['mountain', /\b(?:terrain|adventure|mountain|trail|outdoor|capab\w*)\b/i],
];
function iconFor(text, vehicleText) {
  const t = String(text || '');
  if (/\b(?:4wd|4x4|awd|all[- ]wheel|four[- ]wheel)\b/i.test(t)) return 'awd';
  for (const [id, re] of EXTRA_WORDS) if (re.test(t)) return id;
  const found = smart.analyze(t, smart.powertrain(vehicleText || t));
  return found.length ? found[0].icon : 'shield';
}
const title = (s) => String(s).toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(4wd|awd|suv|led|abs|hp|kw|\d+(?:\.\d+)?l)\b/gi, (m) => m.toUpperCase());

// Features from a description: "4WD capability, 2.3L diesel power, advanced safety" (one per piece) or free text (topics found in it).
function suggest(text, max = 4) {
  const src = String(text || '').slice(0, 3000);
  const parts = src.split(/[\n;,|]+|\.\s+/).map((x) => clean(x.replace(/^(?:[-*•]\s*|\d+[.)]\s+)/, ''), 40)).filter((x) => x.length >= 3);
  const out = []; const seen = new Set();
  const push = (label, icon) => { if (out.length < max && !seen.has(icon + label.toLowerCase())) { seen.add(icon + label.toLowerCase()); out.push({ label: clean(label, 30), icon }); } };
  const shortParts = parts.filter((p) => p.split(' ').length <= 5);
  if (shortParts.length >= 2) {
    for (const p of shortParts) push(title(p), iconFor(p, src));
  } else {
    const pt = smart.powertrain(src);
    for (const p of parts) { for (const f of smart.analyze(p, pt)) if (!out.some((o) => o.icon === f.icon)) push(title(f.label), f.icon); }
    if (!out.length) for (const p of parts) push(title(p.split(' ').slice(0, 4).join(' ')), iconFor(p, src));
  }
  return out.slice(0, max);
}

const cache = new Map();
function svgToPng(svg) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poster-'));
  const sv = path.join(dir, 'i.svg'), out = path.join(dir, 'i.png'); fs.writeFileSync(sv, svg);
  return new Promise((resolve, reject) => {
    execFile(process.env.FFMPEG_BIN || 'ffmpeg', ['-y', '-v', 'error', '-i', sv, '-frames:v', '1', out], { timeout: 30000 }, (err) => {
      try { if (err) return reject(new Error('This FFmpeg cannot draw the icons (SVG support is missing).')); resolve(fs.readFileSync(out)); }
      catch (e) { reject(e); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    });
  });
}
function iconSvg(id, accent) { const c = { acc: accent }; return EXTRA[id] ? EXTRA[id](c) : composite(ICONS[id] ? id : 'shield', c, 400); }
async function iconPng(id, accent) {
  const key = id + accent; if (cache.has(key)) return cache.get(key);
  const c = { acc: accent };
  const svg = EXTRA[id] ? EXTRA[id](c) : composite(ICONS[id] ? id : 'shield', c, 400);
  const png = await svgToPng(svg); cache.set(key, png); return png;
}
svgToPng.cache = cache;

const BACKGROUNDS = [
  { id: 'white', name: 'White studio', dark: false, swatch: '#F3F4F6' }, { id: 'grey', name: 'Soft grey', dark: false, swatch: '#DCE0E4' },
  { id: 'sky', name: 'Sky blue', dark: false, swatch: '#D3E3F3' }, { id: 'beige', name: 'Warm beige', dark: false, swatch: '#EADFCB' },
  { id: 'mint', name: 'Mint', dark: false, swatch: '#D4E8DF' }, { id: 'lavender', name: 'Lavender', dark: false, swatch: '#E0DAF0' },
  { id: 'peach', name: 'Peach', dark: false, swatch: '#F2DBC9' }, { id: 'dark', name: 'Black showroom', dark: true, swatch: '#1C1C1E' },
  { id: 'graphite', name: 'Graphite', dark: true, swatch: '#3A3D44' }, { id: 'navy', name: 'Navy', dark: true, swatch: '#1E3157' },
  { id: 'wine', name: 'Wine', dark: true, swatch: '#5A2230' }, { id: 'forest', name: 'Forest', dark: true, swatch: '#1F4A3E' },
];

function cleanSpec(b, brandAccent) {
  const x = b || {}; const lst = (a, n, m) => (Array.isArray(a) ? a : String(a || '').split(/\n/)).map((v) => clean(v, m)).filter(Boolean).slice(0, n);
  return {
    make: clean(x.make, 24), model: clean(x.model, 34), grade: clean(x.grade, 28), pill: clean(x.pill, 34), spec: clean(x.spec, 30),
    badge1: clean(x.badge1, 20), badge2: clean(x.badge2, 14), makeAccent: !!x.makeAccent,
    features: (Array.isArray(x.features) ? x.features : []).slice(0, 4).map((f) => ({ label: clean(f && f.label, 30), icon: f && ICON_LIST.some((i) => i.id === f.icon) ? f.icon : 'shield' })).filter((f) => f.label),
    company: clean(x.company, 40), tagline: clean(x.tagline, 60), phones: lst(x.phones, 3, 22), websites: lst(x.websites, 3, 40),
    design: DESIGNS.some((g) => g.id === x.design) ? x.design : 'classic',
    bg: BACKGROUNDS.some((g) => g.id === x.bg) || /^photo:[0-9a-f]{8}$/.test(String(x.bg || '')) ? x.bg : 'white', accent: brandAccent,
  };
}
const DESIGNS = [{ id: 'classic', name: 'Photo or colour scene' }, { id: 'orange', name: 'Orange diagonal' }, { id: 'minimal', name: 'Minimal white' }, { id: 'neon', name: 'Neon glass' }, { id: 'eco', name: 'Eco green' }, { id: 'blueprint', name: 'Blueprint callouts' }];
module.exports = { DESIGNS, iconSvg, ICON_LIST, BACKGROUNDS, suggest, iconFor, iconPng, cleanSpec, svgToPng };

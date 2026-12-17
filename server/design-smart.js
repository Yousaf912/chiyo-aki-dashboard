// Video design 4 "Smart": reads every line of the script, finds what it is about (engine, turbo, battery, charging, brakes, seats ...)
// and builds the scene from animated icons chosen for those topics. It also works out the kind of vehicle from the whole script
// (petrol, diesel, hybrid, plug-in hybrid, electric) and chooses icons and captions to match. Dark studio background, brand colour on the icons.
// No price is ever drawn. Pictures come from the project; the last screen is the same as in designs 2 and 3.
const infographic = require('./design-infographic');
const { ICONS } = require('./design-icons4');

// ---- 1. what is the vehicle? (from the whole script and the title)
const POWERTRAIN = [
  ['phev', /\b(plug[- ]?in|phev|dm-i|i-dm|erev|reev|extended[- ]range)\b/i, 'PLUG-IN HYBRID'],
  ['mhev', /\b(mild[- ]hybrid|mhev|48 ?v)\b/i, 'MILD HYBRID'],
  ['hev', /\b(hybrid|hev|self[- ]charging|e-power)\b/i, 'HYBRID'],
  ['bev', /\b(bev|all[- ]electric|fully electric|pure electric|electric (?:car|vehicle|suv|sedan|truck)|zero[- ]emissions?|no tailpipe|no fuel|ev)\b/i, 'ELECTRIC'],
  ['diesel', /\b(diesel|tdi|cdi|dci|crdi)\b/i, 'DIESEL'],
  ['petrol', /\b(petrol|gasoline|turbo\w*|engine|cylinders?|\d(?:\.\d)?\s?l\b|cc)\b/i, 'PETROL'],
];
function powertrain(text) {
  const t = String(text || '');
  for (const [id, re, label] of POWERTRAIN) if (re.test(t)) return { id, label };
  return { id: 'unknown', label: '' };
}

// ---- 2. topics. Earlier entries are more specific: they are matched first and their words are not used again.
// icon = name in design-icons4.js; pri: 1 core drivetrain, 2 performance and safety, 3 comfort and details.
const first = (m) => String(m[0]).toLowerCase();
const TOPICS = [
  { id: 'wireless', icon: 'wireless', pri: 3, label: 'WIRELESS CHARGING', re: /\bwireless (?:phone )?charg\w*/i },
  { id: 'regen', icon: 'regen', pri: 2, label: 'ENERGY RECOVERY', re: /\b(?:regenerat\w*|energy recovery|one[- ]pedal|recuperat\w*)\b/i },
  { id: 'phev', icon: 'phev', pri: 1, label: 'PLUG-IN HYBRID', re: /\b(?:plug[- ]?in(?: hybrid)?|phev|erev|extended[- ]range)\b/i },
  { id: 'mhev', icon: 'mhev', pri: 1, label: 'MILD HYBRID', re: /\b(?:mild[- ]hybrid|mhev|48 ?v)\b/i },
  { id: 'hybrid', icon: 'hybrid', pri: 1, label: 'HYBRID', re: /\b(?:hybrid|hev|self[- ]charging|e-power|dm-i|i-dm)\b/i },
  { id: 'motor', icon: 'motor', pri: 1, label: 'ELECTRIC MOTOR', re: /\b(?:electric motors?|e-?motors?|dual[- ]motor|twin[- ]motor|drive unit|ev mode|electric mode|all[- ]electric|electric drive|electric power)\b/i },
  { id: 'turbo', icon: 'turbo', pri: 1, label: 'TURBO', re: /\b(?:twin[- ]turbo|bi[- ]turbo|turbo(?:charg\w*|s)?|supercharg(?:ed|ing))\b/i },
  { id: 'engine', icon: 'engine', pri: 1, label: (m, t) => { const v = /\bv[468]\b/.exec(t), c = /\b(\d)[- ]?cylinders?/.exec(t); return v ? v[0].toUpperCase() + ' ENGINE' : c ? c[1] + '-CYLINDER' : /diesel/.test(t) ? 'DIESEL ENGINE' : /petrol|gasoline/.test(t) ? 'PETROL ENGINE' : 'ENGINE'; }, re: /\b(?:engines?|petrol|gasoline|diesel|cylinders?|v[468]|inline[- ]?[3-6]|naturally aspirated|\d(?:\.\d)?\s?(?:l|litres?|liters?)|\d{3,4}\s?cc)\b/i },
  { id: 'battery', icon: 'battery', pri: 1, label: 'BATTERY', re: /\b(?:batter(?:y|ies)|kwh|lithium\w*|lfp|battery pack)\b/i },
  { id: 'charging', icon: 'charging', pri: 1, label: 'CHARGING', re: /\b(?:fast[- ]?charg\w*|supercharger|charg(?:e|es|ed|ing|er)|wall ?box|10[- ]?80|dc|ac charg\w*|plug)\b/i },
  { id: 'torque', icon: 'torque', pri: 2, label: 'TORQUE', re: /\b(?:torque|newton[- ]?meters?|nm)\b/i },
  { id: 'power', icon: 'power', pri: 2, label: 'POWER', re: /\b(?:horsepower|bhp|hp|kilowatts?|kw|powerful|power|output)\b/i },
  { id: 'speed', icon: 'gauge', pri: 2, label: (m, t) => (/acceler|0[- ]?(?:to|-)?[- ]?(?:100|60)|sprint|seconds?|quick/.test(t) ? 'ACCELERATION' : /top speed|maximum|max/.test(t) ? 'TOP SPEED' : 'SPEED'), re: /\b(?:top speed|speed|km\/h|kph|mph|acceler\w*|0[- ]?(?:to|-)?[- ]?(?:100|60)|sprint|seconds?|quick(?:ly)?|fast)\b/i },
  { id: 'transmission', icon: 'transmission', pri: 2, label: (m, t) => (/cvt/.test(t) ? 'CVT GEARBOX' : /dual[- ]clutch|dct|dht/.test(t) ? 'DUAL-CLUTCH' : /manual/.test(t) ? 'MANUAL GEARBOX' : 'GEARBOX'), re: /\b(?:gearbox|transmission|e-?cvt|cvt|automatic|manual|dual[- ]clutch|dct|dht|\d+[- ]?speeds?|paddle shift\w*|shift\w*|gears?)\b/i },
  { id: 'fuel', icon: 'fuel', pri: 2, label: (m, t) => (/tank/.test(t) ? 'FUEL TANK' : 'FUEL ECONOMY'), re: /\b(?:fuel|tank|mpg|l\/100\s?km|economy|efficien\w*|consumption|mileage|km\/l)\b/i },
  { id: 'range', icon: 'road', pri: 2, label: 'RANGE', re: /\b(?:range|distance|kilomet\w*|km(?!\/)|miles?|journey|road trip|long[- ]distance|highway)\b/i },
  { id: 'awd', icon: 'awd', pri: 2, label: (m) => (/off|terrain|mud|sand/.test(first(m)) ? 'OFF-ROAD' : 'ALL-WHEEL DRIVE'), re: /\b(?:awd|4wd|4x4|all[- ]wheel|four[- ]wheel|quattro|4matic|xdrive|4motion|off[- ]?road|terrains?|mud|sand|traction|differential)\b/i },
  { id: 'snow', icon: 'snow', pri: 3, label: 'SNOW MODE', re: /\b(?:snow|ice|icy|winter|slippery)\b/i },
  { id: 'modes', icon: 'modes', pri: 3, label: 'DRIVE MODES', re: /\b(?:drive modes?|driving modes?|eco mode|sport mode|comfort mode|selectable|modes)\b/i },
  { id: 'brakes', icon: 'brake', pri: 2, label: 'BRAKES', re: /\b(?:brakes?|braking|abs|ebd|disc|stopping)\b/i },
  { id: 'airbag', icon: 'airbag', pri: 2, label: 'AIRBAGS', re: /\b(?:air ?bags?|curtain|srs)\b/i },
  { id: 'adas', icon: 'adas', pri: 2, label: (m) => (/cruise/.test(first(m)) ? 'CRUISE CONTROL' : /lane/.test(first(m)) ? 'LANE ASSIST' : 'DRIVER ASSIST'), re: /\b(?:lane|cruise|adaptive|autopilot|self[- ]driving|autonomous|acc|adas|driver assist\w*)\b/i },
  { id: 'camera', icon: 'camera', pri: 3, label: (m) => (/360|surround/.test(first(m)) ? '360 CAMERA' : /park|sensor|radar|sonar/.test(first(m)) ? 'PARKING AID' : 'CAMERA'), re: /\b(?:cameras?|360|surround view|park\w*|sensors?|radar|reverse|sonar)\b/i },
  { id: 'safety', icon: 'shield', pri: 2, label: 'SAFETY', re: /\b(?:safety|safe|ncap|collision|blind[- ]spot|stability|esc|esp|crash|protect\w*|secure|assist)\b/i },
  { id: 'lights', icon: 'lights', pri: 3, label: (m) => (/led/.test(first(m)) ? 'LED LIGHTS' : /ambient/.test(first(m)) ? 'AMBIENT LIGHT' : 'HEADLIGHTS'), re: /\b(?:led|headlights?|headlamps?|lights?|lamps?|matrix|drl|daytime|taillights?|ambient|illuminat\w*)\b/i },
  { id: 'screen', icon: 'screen', pri: 3, label: (m) => (/head[- ]up|hud/.test(first(m)) ? 'HEAD-UP DISPLAY' : /navig|gps|map/.test(first(m)) ? 'NAVIGATION' : 'DISPLAY'), re: /\b(?:touch ?screens?|screens?|displays?|infotainment|digital cluster|instrument cluster|head[- ]up|hud|navigation|navi|gps|maps?|inch(?:es)?)\b/i },
  { id: 'sound', icon: 'sound', pri: 3, label: 'SOUND SYSTEM', re: /\b(?:sound|audio|speakers?|bose|jbl|harman|sony|bang|subwoofer|stereo|dolby)\b/i },
  { id: 'connect', icon: 'wifi', pri: 3, label: (m) => (/bluetooth|carplay|android|apple|phone|usb/.test(first(m)) ? 'PHONE LINK' : 'CONNECTED'), re: /\b(?:connect\w*|bluetooth|wi-?fi|carplay|android auto|apple|apps?|smartphone|phone|online|5g|ota|voice|assistant|alexa|siri|usb)\b/i },
  { id: 'seat', icon: 'seat', pri: 3, label: (m, t) => { const w = /heated|ventilated|massage|leather|suede/.exec(t); return w ? w[0].toUpperCase() + ' SEATS' : /legroom|headroom|spacious|cabin|interior|space/.test(t) ? 'SPACIOUS CABIN' : 'SEATING'; }, re: /\b(?:seats?|seating|leather|suede|upholster\w*|massage|ventilated|heated|legroom|headroom|comfort\w*|cabin|interior|spacious|recline\w*|armrests?|third row|three[- ]row|seven[- ]seat\w*)\b/i },
  { id: 'climate', icon: 'fan', pri: 3, label: 'CLIMATE', re: /\b(?:air[- ]?con\w*|a\/c|climate|cooling|heating|ventilation|purifier|pm2\.5|defrost|ac)\b/i },
  { id: 'sunroof', icon: 'sun', pri: 3, label: 'PANORAMIC ROOF', re: /\b(?:sunroof|panoramic|moonroof|glass roof|skylight)\b/i },
  { id: 'wheels', icon: 'wheel', pri: 3, label: (m) => (/suspension|shock|damper|ride|clearance/.test(first(m)) ? 'SUSPENSION' : 'WHEELS'), re: /\b(?:wheels?|tyres?|tires?|alloys?|rims?|suspension|ground clearance|shock\w*|dampers?|ride)\b/i },
  { id: 'cargo', icon: 'cargo', pri: 3, label: 'CARGO SPACE', re: /\b(?:boot|trunk|cargo|luggage|storage|towing|tow|roof rails?|folding)\b/i },
  { id: 'warranty', icon: 'wrench', pri: 3, label: (m) => (/warrant|guarantee/.test(first(m)) ? 'WARRANTY' : 'SERVICE'), re: /\b(?:warrant(?:y|ies)|guarantee|service|maintenance|reliab\w*|after[- ]sales)\b/i },
  { id: 'key', icon: 'key', pri: 3, label: 'SMART KEY', re: /\b(?:keyless|push[- ]?start|smart key|remote start|immobili[sz]er|alarm|theft|key)\b/i },
  { id: 'size', icon: 'size', pri: 3, label: 'SIZE', re: /\b(?:dimensions?|length|wheelbase|width|height|compact|size|footprint)\b/i },
  { id: 'design', icon: 'aero', pri: 3, label: 'DESIGN', re: /\b(?:design|styling|style|stylish|grille|exterior|aerodynamic\w*|sleek|silhouette|drag|bumper|coupe)\b/i },
  { id: 'eco', icon: 'eco', pri: 3, label: (m) => (/emission|co2|carbon/.test(first(m)) ? 'LOW EMISSIONS' : 'ECO FRIENDLY'), re: /\b(?:eco|emissions?|zero[- ]emissions?|co2|green|environment\w*|sustainab\w*|clean|carbon)\b/i },
];

// Topics of one line, in the order they are mentioned (at most 3). pt = powertrain of the whole vehicle.
function analyze(line, pt = { id: 'unknown' }) {
  let text = String(line || '').replace(/\b(\d+)[- ]speed\b/gi, '$1 gear').replace(/l\/100\s?km|km\/l/gi, ' consumption '); const low = () => text.toLowerCase(); const found = [];
  for (const t of TOPICS) {
    const m = t.re.exec(text); if (!m) continue;
    const label = typeof t.label === 'function' ? t.label(m, low()) : t.label;
    found.push({ id: t.id, icon: t.icon, label, pri: t.pri, at: m.index }); text = text.slice(0, m.index) + ' '.repeat(m[0].length) + text.slice(m.index + m[0].length);
  }
  // the vehicle decides what some words mean
  const fuelless = pt.id === 'bev';
  const out = [];
  for (const f of found) {
    let x = f;
    if (fuelless && f.id === 'engine') x = { ...f, id: 'motor', icon: 'motor', label: 'ELECTRIC MOTOR' };
    else if (fuelless && f.id === 'fuel') x = { ...f, id: 'eco', icon: 'eco', label: 'EFFICIENCY' };
    else if (f.id === 'turbo' && fuelless) x = null;
    else if (f.id === 'charging' && ['petrol', 'diesel', 'hev', 'mhev'].includes(pt.id)) x = null; // nothing to plug in
    else if (pt.id === 'phev' && f.id === 'range') x = { ...f, label: 'TOTAL RANGE' };
    if (x && !out.some((o) => o.icon === x.icon)) out.push(x);
  }
  if (out.some((o) => o.id === 'phev')) for (let i = out.length - 1; i >= 0; i--) if (['hybrid', 'mhev'].includes(out[i].id)) out.splice(i, 1);
  while (out.length > 3) { // too many: keep the ones that matter most
    let worst = 0; out.forEach((o, i) => { if (o.pri > out[worst].pri || (o.pri === out[worst].pri && o.at > out[worst].at)) worst = i; }); out.splice(worst, 1);
  }
  return out.sort((a, b) => a.at - b.at);
}

module.exports = function smart(h) {
  const ig = infographic(h); const { ff, q, fonts, pal } = h; const K = ig.sr.kit; const H = ig.helpers; const { W, FPS, em, ease } = K;
  const ACC = '#' + String(pal.accent).replace('#', ''); const C = { acc: ACC };
  let vehicle = { id: 'unknown', label: '' };
  const setContext = ({ lines, title }) => { vehicle = powertrain([title, ...(lines || [])].join(' . ')); return vehicle; };
  const topicsOf = (text) => analyze(text, vehicle);

  function pick(sc) {
    if (sc.index === 0) return { kind: 'intro' };
    const topics = topicsOf(sc.text); const num = K.findNumber(sc.text);
    if (topics.length) return { kind: 'icons', topics, num };
    return { kind: 'frame' };
  }
  const minDur = (sc) => { const p = pick(sc); return p.kind === 'icons' ? 3.3 + 0.3 * (p.topics.length - 1) + (p.num ? 0.5 : 0) : p.kind === 'intro' ? 2.8 : 2.4; };

  // Headline for an icon scene: the first words of the line, unless they end in the middle of a thought ("A 197 kW"): then the topics are named.
  const WEAK = /(?:\b(?:a|an|the|with|and|of|to|in|for|at|up|from|per|over|than)|\d[\d,.]*|\b(?:km|kw|hp|nm|kwh|l|sec|seconds?|miles?|litres?|liters?))\s*$/i;
  function headline(text, topics) {
    const t = K.headText(text); const weak = t.split(' ').length < 2 || WEAK.test(t);
    if (!weak) return t; const names = topics.slice(0, 2).map((x) => x.label); const j = names.join(' & ');
    return j.length > 30 ? names[0] : j;
  }
  // shorter captions when three icons share the width
  const SHORT = { 'ELECTRIC MOTOR': 'E-MOTOR', 'ALL-WHEEL DRIVE': 'AWD', 'CRUISE CONTROL': 'CRUISE', ACCELERATION: 'SPRINT', 'PLUG-IN HYBRID': 'PLUG-IN', 'ENERGY RECOVERY': 'REGEN', 'WIRELESS CHARGING': 'WIRELESS', 'PANORAMIC ROOF': 'SUNROOF', 'SOUND SYSTEM': 'AUDIO', 'LOW EMISSIONS': 'LOW CO2', 'ECO FRIENDLY': 'ECO', 'DIESEL ENGINE': 'DIESEL', 'PETROL ENGINE': 'PETROL', 'FUEL ECONOMY': 'FUEL', 'DRIVER ASSIST': 'ASSIST', 'LANE ASSIST': 'LANE', 'HEAD-UP DISPLAY': 'HUD', 'CVT GEARBOX': 'CVT', 'MANUAL GEARBOX': 'MANUAL', 'DUAL-CLUTCH': 'DCT' };
  const shortLabel = (t) => SHORT[t] || t.replace(/ SEATS$/, '');
  // one layer of an icon, animated by FFmpeg
  async function layer(S, sc, work, id, idx, L, k, X, Y, t0) {
    const w = Math.max(2, Math.round(L.w * k)), hh = Math.max(2, Math.round(L.h * k));
    const png = await H.svgPng(work, `ic4_${id}_${idx}_${w}`, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}" viewBox="0 0 ${L.w} ${L.h}">${L.body}</svg>`);
    const i = K.addInput(S, sc, png, false); const a = L.anim || { t: 'static' }; const lx = Math.round(X + L.x * k), ly = Math.round(Y + L.y * k); const N = `l${i}`;
    let f = `[${i}:v]format=rgba`;
    if (a.t === 'fill') {
      const P = `min(1,mod(T,${a.per})/(${a.per}*0.78))`; const cond = a.dir === 'y' ? `gte(Y,H*(1-${P}))` : `lt(X,W*${P})`;
      f = `[${i}:v]format=gbrap,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*${cond}'`;
    }
    f += `,fade=t=in:st=${t0.toFixed(2)}:d=0.35:alpha=1`;
    if (a.t === 'rot') f += `,rotate=a='${a.sp}*t':c=none:ow=iw:oh=ih`;
    else if (a.t === 'swing') f += `,rotate=a='PI*(${a.base}+${a.amp}*sin(${a.sp}*t))':c=none:ow=iw:oh=ih`;
    else if (a.t === 'pulse') f += `,scale=w='iw*(1+${a.amp}*sin(${a.sp}*t))':h='ih*(1+${a.amp}*sin(${a.sp}*t))':eval=frame`;
    S.g.push(`${f}[${N}]`);
    const slide = `${(36).toFixed(0)}*${ease(t0, 0.5)}`; let ox = `${lx}`, oy = `${ly}+${slide}`;
    if (a.t === 'pulse') { ox = `${lx + Math.round(w / 2)}-w/2`; oy = `${ly + Math.round(hh / 2)}-h/2+${slide}`; }
    if (a.t === 'bob') oy = `${ly}+${slide}+${(a.ay * k).toFixed(1)}*sin(${a.sp}*t+${(a.ph || 0).toFixed(3)})`;
    const en = a.t === 'blink' ? `:enable='gte(t,${t0.toFixed(2)})*lt(mod(t-${a.at.toFixed(3)}+${a.per * 50},${a.per}),${(a.on * a.per).toFixed(3)})'` : '';
    S.g.push(`[${S.cur}][${N}]overlay=x='${ox}':y='${oy}'${en}:format=auto[c${i}]`); S.cur = `c${i}`;
  }
  async function placeIcon(S, sc, work, icon, cx, top, size, t0) {
    const k = size / 400; const X = Math.round(cx - size / 2);
    const halo = size + Math.round(size * 0.22); const hx = Math.round(cx - halo / 2), hy = Math.round(top + size / 2 - halo / 2);
    await layer(S, sc, work, 'halo', 0, { x: 0, y: 0, w: 400, h: 400, body: `<circle cx="200" cy="200" r="190" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.16)" stroke-width="4"/>`, anim: { t: 'static' } }, halo / 400, hx, hy, t0 - 0.15);
    await layer(S, sc, work, 'ring', 0, { x: 0, y: 0, w: 400, h: 400, body: `<circle cx="200" cy="200" r="196" fill="none" stroke="${ACC}" stroke-opacity="0.75" stroke-width="5" stroke-linecap="round" stroke-dasharray="10 44"/>`, anim: { t: 'rot', sp: 0.45 } }, (halo + 12) / 400, hx - 6, hy - 6, t0 - 0.1);
    const layers = (ICONS[icon] || ICONS.shield)(C);
    for (let j = 0; j < layers.length; j++) await layer(S, sc, work, icon, j, layers[j], k, X, top, t0);
  }
  // the car picture, blurred and dimmed, behind the icons
  async function backdrop(S, sc, work) {
    const out = require('node:path').join(work, 'bd_' + require('node:path').basename(sc.file).replace(/\W/g, '_') + '.png');
    if (!require('node:fs').existsSync(out)) await ff(['-i', sc.file, '-vf', 'scale=216:384:force_original_aspect_ratio=increase,crop=216:384,gblur=sigma=5,scale=1080:1920:flags=bicubic,format=rgb24,eq=brightness=-0.08:saturation=0.75,format=rgba,colorchannelmixer=aa=0.30', '-frames:v', '1', out]);
    const i = K.addInput(S, sc, out, false); S.g.push(`[${i}:v]format=rgba,fade=t=in:st=0:d=0.4:alpha=1[bd${i}]`, `[${S.cur}][bd${i}]overlay=0:0:format=auto[c${i}]`); S.cur = `c${i}`;
  }

  async function scene(sc, total, ctx) {
    const work = ctx.work; const c2 = { ...ctx, progress: false }; const S = K.base(sc, total, c2); const p = pick(sc); sc.kind = p.kind;
    if (p.kind === 'icons') await backdrop(S, sc, work);
    K.chrome(S, sc, total, c2);
    const barStyle = sc.index % 2 === 1 ? { fill: ACC, ink: '#FFFFFF' } : undefined;
    let y = await H.header(S, sc, c2, p.kind === 'icons' ? headline(sc.text, p.topics) : sc.text, barStyle); y = Math.max(y, 520);
    if (p.kind === 'icons') {
      const T1 = 0.95, T2 = 1.5; let top = y;
      if (p.num) {
        const nt = H.numText(p.num); const size = 190; const nw = Math.round(em(nt) * size); const uw = Math.round(em(H.shown(p.num.unit)) * 70); const x0 = Math.round((W - (nw + 22 + uw)) / 2);
        H.counter(S, work, p.num, x0, y + 5, size, 'white', T1, T2); H.textAt(S, work, H.shown(p.num.unit), 70, ACC, x0 + nw + 22, y + Math.round(size * 0.58), T1 + 0.1); sc.countAt = T1; top = y + 270;
      }
      const n = p.topics.length; const bot = 1450, capH = 84; const zone = bot - top - capH - 30; const colW = 960 / n;
      const size = Math.max(220, Math.min(n === 1 ? 620 : n === 2 ? 430 : 300, zone, colW - 30)); const iy = Math.round(top + Math.max(0, (zone - size) / 2)) + 10;
      for (let k = 0; k < n; k++) {
        const cx = Math.round(60 + colW * (k + 0.5)); const t0 = 0.75 + 0.3 * k; await placeIcon(S, sc, work, p.topics[k].icon, cx, iy, size, t0);
        const lb = await K.label(work, n === 3 ? shortLabel(p.topics[k].label) : p.topics[k].label, Math.round(colW - 20), n === 1 ? 52 : 44, 74, k % 2 ? { fill: ACC, ink: '#FFFFFF' } : undefined); K.overlayPng(S, sc, lb.file, Math.round(cx - lb.w / 2), iy + size + 36, t0 + 0.25, { slide: 'up', dist: 24 });
      }
    } else {
      const chip = p.kind === 'intro' && vehicle.label; const reserve = chip ? 110 : 0;
      const bottom = await H.frameScene(S, sc, c2, y, p.kind, reserve);
      if (chip) { const lb = await K.label(work, vehicle.label, 760, 46, 80, { fill: ACC, ink: '#FFFFFF' }); K.overlayPng(S, sc, lb.file, Math.round((W - lb.w) / 2), Math.round(bottom + 78), 1.5, { slide: 'up', dist: 30 }); }
    }
    H.subtitle(S, work, sc, 1500);
    return K.finish(S, sc, total, c2);
  }
  const endScene = (sc, total, ctx) => ig.endScene(sc, total, ctx);
  return { prepare: (work, logo) => ig.prepare(work, logo), scene, endScene, minDur, pick, setContext, analyze: topicsOf, vehicle: () => vehicle };
};
module.exports.analyze = analyze; module.exports.powertrain = powertrain; module.exports.TOPICS = TOPICS;

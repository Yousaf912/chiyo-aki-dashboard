// Video design 3 "Infographic": background in the opposite colour of the brand colour, typed headlines with a label bar,
// white cards with counting numbers, a gauge with a swinging needle, a ruler, battery pack, number tiles, a shield and gears,
// subtitles that appear a few words at a time, typing clicks and a bell. The last screen is the same as design 2's.
// No price is ever drawn. Pictures and facts come from the project; the scene type is chosen from what each line says.
const fs = require('node:fs');
const path = require('node:path');
const showroom = require('./design-showroom');
const icons = require('./design-icons');

const KIND_LABEL = { HP: 'POWER', KW: 'POWER', NM: 'TORQUE', SEC: 'ACCELERATION', KM: 'RANGE', MILES: 'RANGE', 'KM/H': 'TOP SPEED', 'L/100KM': 'FUEL USE', L: 'ENGINE SIZE', KWH: 'BATTERY', CC: 'ENGINE SIZE', SEATS: 'SEATS', AIRBAGS: 'AIRBAGS', GEARS: 'GEARS', SPEED: 'GEARS', DOORS: 'DOORS', CYL: 'CYLINDERS', INCH: 'SCREEN', '%': 'EFFICIENCY' };
const SHOW_UNIT = { HP: 'hp', KW: 'kW', NM: 'Nm', SEC: 'sec', KM: 'km', MILES: 'miles', 'KM/H': 'km/h', 'L/100KM': 'L/100km', L: 'L', KWH: 'kWh', INCH: 'inch', CC: 'cc', SEATS: 'seats', AIRBAGS: 'airbags' };
const shown = (u) => SHOW_UNIT[u] || String(u).toLowerCase();
const GAUGE_MAX = { HP: 420, KW: 320, NM: 650, SEC: 14 };
const GEAR_RE = /\b(gearbox|transmission|cvt|automatic|manual|dual[- ]clutch|dct|e-cvt|drivetrain)\b/i;
const SAFE_RE = /\b(airbags?|safety|ncap|collision|lane|assist|blind|brake|abs|esc|stability|cameras?|sensors?|adas|cruise)\b/i;

module.exports = function infographic(h) {
  const { ff, q, fonts, pal, pal3 } = h;
  const sr = showroom({ ...h, pal: pal3 }); const K = sr.kit; const { W, H, FPS, em, fitFont, A, ease } = K;
  const ACC = '#' + String(pal.accent).replace('#', ''); const DARK = pal3.dark; const dk = DARK.replace('#', '0x');
  const cache = new Map();
  const file = (work, n) => path.join(work, n);
  async function svgPng(work, key, svgText, scaleW) {
    if (cache.has(key)) return cache.get(key); const sv = file(work, 'ig_' + cache.size + '.svg'), out = file(work, 'ig_' + cache.size + '.png'); fs.writeFileSync(sv, svgText);
    await ff(['-i', sv, ...(scaleW ? ['-vf', `scale=${scaleW}:-1:flags=lanczos`] : []), '-frames:v', '1', out]).catch((e) => { throw new Error('This FFmpeg cannot draw the icons of design 3 (SVG support is missing). Rebuild the dashboard image. ' + e.message); });
    cache.set(key, out); return out;
  }
  // text drawn on a transparent picture (so it can be revealed like typing)
  async function textPng(work, text, size, color, font) {
    const key = `tp${text}${size}${color}`; if (cache.has(key)) return cache.get(key); const t = text.toUpperCase(); const w = K.even(Math.round(em(t) * size) + 60), hh = K.even(Math.round(size * 1.5)); const out = file(work, `ig_t${cache.size}.png`); const tf = K.save(work, t);
    await ff(['-f', 'lavfi', '-i', `color=c=black@0:s=${w}x${hh}:d=1,format=rgba`, '-vf', `drawtext=fontfile='${q(font || fonts.show)}':textfile='${q(tf)}':fontsize=${size}:fontcolor=${color}:x=(w-text_w)/2:y=(h-text_h)/2:shadowcolor=black@0.25:shadowx=0:shadowy=4,format=rgba`, '-frames:v', '1', out]);
    const r = { file: out, w, h: hh, n: t.length, tw: Math.round(em(t) * size) }; cache.set(key, r); return r;
  }
  // reveal a picture left to right (smoothly, or one letter at a time when steps is given)
  function wipe(S, sc, f, x, y, t0, dur, opts = {}) {
    const i = K.addInput(S, sc, f, false); const prog = `min(1,max(0,(T-${t0.toFixed(2)})/${dur.toFixed(2)}))`;
    const p = opts.steps ? `floor(${prog}*${opts.steps})/${opts.steps}` : prog; const pad = opts.pad || 0; const span = opts.span ? opts.span : `(W-2*${pad})`;
    S.g.push(`[${i}:v]format=gbrap,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*lt(X,${pad}+${span}*${p}+${opts.steps ? 0.5 : 2})'[w${i}]`);
    S.g.push(`[${S.cur}][w${i}]overlay=x='${x}':y='${y}':format=auto[c${i}]`); S.cur = `c${i}`;
  }
  // number that climbs from 0, drawn with FFmpeg's own counter
  function counter(S, work, num, x0, y, size, color, T1, T2) {
    const v = `${num.value}*pow(min(1,max(0,(t-${T1})/${T2})),0.8)`;
    const al = `alpha='${A(T1 - 0.1, 0.2)}'`; const base = `drawtext=fontfile='${q(fonts.show)}':fontsize=${size}:fontcolor=${color}:x=${x0}:y=${y}:${al}`;
    if (num.decimals) S.dt.push(`${base}:text='%{eif\\:trunc(${v})\\:d}.%{eif\\:trunc(mod((${v})*10,10))\\:d}'`);
    else if (num.value >= 1000) S.dt.push(`${base}:text='%{eif\\:trunc(${v}+0.5)\\:d}':enable='lt(${v}+0.5,1000)'`, `${base}:text='%{eif\\:trunc((${v}+0.5)/1000)\\:d},%{eif\\:mod(trunc(${v}+0.5),1000)\\:d\\:3}':enable='gte(${v}+0.5,1000)'`);
    else S.dt.push(`${base}:text='%{eif\\:trunc(${v}+0.5)\\:d}'`);
  }
  const numText = (num) => (num.decimals ? num.value.toFixed(1) : Math.round(num.value).toLocaleString('en-US'));
  function textAt(S, work, text, size, color, x, y, t0, extra = '') { S.dt.push(`drawtext=fontfile='${q(fonts.show)}':textfile='${q(K.save(work, text))}':fontsize=${size}:fontcolor=${color}:x=${x}:y=${y}:alpha='${A(t0, 0.3)}'${extra}`); }

  // ---- header: typed white text, then a label bar that wipes in
  async function header(S, sc, ctx, text, barStyle) {
    const work = ctx.work; const head = K.headText(text); const { top, bar } = K.splitHead(head); let y = 215;
    const tsz = Math.min(88, fitFont(top, 960, 88, 52)); const tp = await textPng(work, top, tsz, 'white'); const x = Math.round((W - tp.w) / 2);
    wipe(S, sc, tp.file, x, y, 0.1, Math.min(1.1, 0.2 + top.length * 0.045), { steps: top.length, pad: Math.round((tp.w - tp.tw) / 2), span: tp.tw });
    y += Math.round(tsz * 1.2);
    if (bar) { const lb = await K.label(work, bar, 1000, 76, 112, barStyle); wipe(S, sc, lb.file, `(W-${lb.w})/2`, y + 14, 0.55, Math.min(1.0, 0.25 + bar.length * 0.04), {}); y += 14 + lb.h; sc.barT = [0.55, Math.min(1.0, 0.25 + bar.length * 0.04)]; } else sc.barT = [0.1, 0.5];
    return y + 40;
  }
  // subtitles: a few words at a time, timed to the voice
  function subtitle(S, work, sc, y) {
    const words = sc.text.replace(/\s+/g, ' ').trim().toUpperCase().split(' '); const chunks = []; let cur = [];
    for (const w of words) { cur.push(w); if (cur.length >= 3 || /[,.;:!?]$/.test(w)) { chunks.push(cur.join(' ')); cur = []; } }
    if (cur.length) { if (chunks.length && cur.length === 1) chunks[chunks.length - 1] += ' ' + cur[0]; else chunks.push(cur.join(' ')); }
    const total = chunks.reduce((s, c) => s + c.length + 3, 0); const span = Math.max(1.2, (sc.voiceDur || sc.dur - 0.8)); let t = 0.15;
    chunks.forEach((c, k) => { const d = span * (c.length + 3) / total; const last = k === chunks.length - 1; const s0 = t, s1 = last ? sc.dur + 1 : t + d; t += d;
      S.dt.push(`drawtext=fontfile='${q(fonts.show)}':textfile='${q(K.save(work, c.replace(/[.]+$/, '')))}':fontsize=${fitFont(c, 940, 50, 30)}:fontcolor=white:x=(w-text_w)/2:y=${y}:enable='between(t,${s0.toFixed(2)},${s1.toFixed(2)})':shadowcolor=black@0.3:shadowx=0:shadowy=3`); });
  }
  const cardBox = async (S, sc, ctx, x, y, w, hh, t0) => {
    const work = ctx.work; const r = 34; const sh = await K.shadow(work, w, hh, r); const card = await K.rounded(work, 'card', w, hh, r, '#FFFFFF');
    K.overlayPng(S, sc, sh, x - 90, y - 90 + 14, t0, { slide: 'up', dist: 40 }); K.overlayPng(S, sc, card, x, y, t0, { slide: 'up', dist: 40 });
  };

  // ---- scene types
  const gaugeScene = async (S, sc, ctx, y, num) => {
    const work = ctx.work; const cw = 470, ch = 340, gap = 36, x1 = Math.round((W - 2 * cw - gap) / 2), x2 = x1 + cw + gap; const T1 = 0.95, T2 = 1.5;
    await cardBox(S, sc, ctx, x1, y, cw, ch, 0.8); await cardBox(S, sc, ctx, x2, y, cw, ch, 0.95);
    const label = KIND_LABEL[num.unit] || 'VALUE'; const nt = numText(num); const size = 124;
    textAt(S, work, label, 30, dk, x1 + 40, y + 40, 0.9, `:borderw=0`);
    S.dt.push(`drawbox=x=${x1 + 40}:y=${y + 84}:w=70:h=6:color=0x${ACC.slice(1)}@1:t=fill:enable='gte(t,0.9)'`);
    counter(S, work, num, x1 + 40, y + 120, size, dk, T1, T2); textAt(S, work, shown(num.unit), 44, dk, x1 + 40 + Math.round(em(nt) * size) + 16, y + 186, T1 + 0.1);
    const g = await svgPng(work, 'gauge', icons.gauge(cw, ch, { ...pal3, accent: ACC }));
    K.overlayPng(S, sc, g, x2, y, 1.0, {}); const nd = await svgPng(work, 'needle', icons.needle(330, pal3));
    const f = num.unit === 'SEC' ? Math.max(0.3, Math.min(0.95, 1 - num.value / GAUGE_MAX.SEC)) : Math.max(0.35, Math.min(0.95, num.value / (GAUGE_MAX[num.unit] || 400)));
    const i = K.addInput(S, sc, nd, false); S.g.push(`[${i}:v]format=rgba,fade=t=in:st=1.0:d=0.3:alpha=1,rotate=a='PI*${f.toFixed(3)}*pow(min(1,max(0,(t-${T1})/${T2})),0.7)+0.04*sin(t*9)*max(0,1-(t-${T1 + T2}))*gt(t,${T1 + T2})':c=none:ow=iw:oh=ih[nd]`);
    S.g.push(`[${S.cur}][nd]overlay=x=${x2 + cw / 2 - 165}:y=${y + ch - 34 - 165}:format=auto[c${i}]`); S.cur = `c${i}`;
    textAt(S, work, 'E', 28, dk, x2 + 36, y + ch - 30, 1.0); textAt(S, work, 'F', 28, dk, x2 + cw - 56, y + ch - 30, 1.0);
    sc.countAt = T1; return y + ch;
  };
  const singleCard = async (S, sc, ctx, y, num) => {
    const work = ctx.work; const cw = 760, ch = 340, x1 = Math.round((W - cw) / 2); await cardBox(S, sc, ctx, x1, y, cw, ch, 0.8);
    const nt = numText(num); const size = 150; const nw = Math.round(em(nt) * size); const uw = Math.round(em(shown(num.unit)) * 54); const x0 = Math.round((W - (nw + 20 + uw)) / 2);
    textAt(S, work, KIND_LABEL[num.unit] || 'VALUE', 32, dk, x1 + 44, y + 42, 0.9);
    S.dt.push(`drawbox=x=${x1 + 44}:y=${y + 90}:w=80:h=6:color=0x${ACC.slice(1)}@1:t=fill:enable='gte(t,0.9)'`);
    counter(S, work, num, x0, y + 132, size, dk, 0.95, 1.5); textAt(S, work, shown(num.unit), 54, dk, x0 + nw + 20, y + 214, 1.05); sc.countAt = 0.95; return y + ch;
  };
  const rulerScene = async (S, sc, ctx, y, num, pic) => {
    const work = ctx.work; const nt = numText(num); const size = 230; const nw = Math.round(em(nt) * size); const uw = Math.round(em(shown(num.unit)) * 76); const x0 = Math.round((W - (nw + 22 + uw)) / 2); const T1 = 0.95, T2 = 1.5;
    counter(S, work, num, x0, y, size, 'white', T1, T2); textAt(S, work, shown(num.unit), 76, 'white', x0 + nw + 22, y + Math.round(size * 0.58), T1 + 0.1);
    const tw = 330, th = Math.min(250, Math.round(tw / (pic.w / pic.h))); const fr = await K.framed(work, K.even(tw), K.even(th)); const ry = y + 330 + th + 40;
    const iPic = K.addInput(S, sc, pic.file, true), iOut = K.addInput(S, sc, fr.outer, false), iIn = K.addInput(S, sc, fr.inner, false), iSh = K.addInput(S, sc, fr.shadow, false); const N = Math.round(sc.dur * FPS);
    S.g.push(`[${iPic}:v]scale=${fr.cw * 2}:${fr.ch * 2}:force_original_aspect_ratio=increase,crop=${fr.cw * 2}:${fr.ch * 2},zoompan=z='1.05':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${N}:s=${fr.cw}x${fr.ch}:fps=${FPS},setsar=1,format=gbrp[pz]`, `[pz][${iIn}:v]alphamerge[pr]`, `[${iSh}:v]format=rgba[shc]`, `[shc][${iOut}:v]overlay=${fr.pad}:${fr.pad}:format=auto[g1]`, `[g1][pr]overlay=${fr.pad + fr.b}:${fr.pad + fr.b}:format=auto,fade=t=in:st=0.8:d=0.35:alpha=1[grp]`);
    S.g.push(`[${S.cur}][grp]overlay=x='${60 - fr.pad}+(${W - 120 - fr.fw})*pow(min(1,max(0,(t-${T1})/${T2})),0.8)':y=${y + 300 - fr.pad}:format=auto[cg]`); S.cur = 'cg';
    const rl = await svgPng(work, 'ruler', icons.ruler(920, pal3)), rf = await svgPng(work, 'rulerfill', icons.rulerFill(920));
    K.overlayPng(S, sc, rl, 80, ry, 0.9, {}); wipe(S, sc, rf, 80, ry, T1, T2, {});
    const bt = await svgPng(work, 'battery', icons.battery(170, 84, pal3)), bf = await svgPng(work, 'batfill', icons.batteryFill(170, 84));
    K.overlayPng(S, sc, bt, 80, ry + 100, 1.1, { slide: 'up', dist: 30 }); wipe(S, sc, bf, 80, ry + 100, T1, T2, {});
    sc.countAt = T1; return ry + 200;
  };
  const batteryScene = async (S, sc, ctx, y, num) => {
    const work = ctx.work; const nt = numText(num); const size = 230; const nw = Math.round(em(nt) * size); const uw = Math.round(em(shown(num.unit)) * 76); const x0 = Math.round((W - (nw + 22 + uw)) / 2); const T1 = 0.95, T2 = 1.5;
    counter(S, work, num, x0, y, size, 'white', T1, T2); textAt(S, work, shown(num.unit), 76, 'white', x0 + nw + 22, y + Math.round(size * 0.58), T1 + 0.1);
    const pw = 880; const base = await svgPng(work, 'pack0', icons.pack(900, 400, 6, 4, false, pal3), pw), fill = await svgPng(work, 'pack1', icons.pack(900, 400, 6, 4, true, pal3), pw); const px = Math.round((W - pw) / 2), py = y + 340;
    K.overlayPng(S, sc, base, px, py, 0.9, { slide: 'up', dist: 40 }); wipe(S, sc, fill, px, py, T1, T2, {}); sc.countAt = T1; return py + 380;
  };
  const tilesScene = async (S, sc, ctx, y, num) => {
    const work = ctx.work; const n = Math.round(num.value); const per = n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : 3; const size = 160, gap = 30; const rows = Math.ceil(n / per);
    const gw = per * size + (per - 1) * gap; const withShield = num.unit === 'AIRBAGS'; const shw = 280; const total = withShield ? gw + 70 + shw : gw; const gx = Math.round((W - total) / 2); const tp = await svgPng(work, 'tile', icons.tile(size));
    for (let k = 0; k < n; k++) { const r = Math.floor(k / per), c = k % per; const tx = gx + c * (size + gap), ty = y + r * (size + gap); const t0 = 0.9 + k * 0.14;
      K.overlayPng(S, sc, tp, tx, ty, t0, { slide: 'up', dist: 30, d: 0.25 }); textAt(S, work, String(k + 1), 84, dk, `${tx + size / 2}-text_w/2`, ty + size / 2 - 46, t0 + 0.05); }
    const gh = rows * size + (rows - 1) * gap;
    if (withShield) { const sh = await svgPng(work, 'shield', icons.shield(shw, Math.round(shw * 1.2), pal3)); K.overlayPng(S, sc, sh, gx + gw + 70, y + Math.round((gh - shw * 1.2) / 2), 0.9 + n * 0.14, { slide: 'up', dist: 40 }); }
    textAt(S, work, `${n} ${KIND_LABEL[num.unit] || ''}`.trim(), 40, 'white', '(w-text_w)/2', y + gh + 40, 1.0); sc.countAt = 0; sc.tick = 0.9; return y + gh + 100;
  };
  const shieldScene = async (S, sc, ctx, y) => {
    const work = ctx.work; const w = 360, hh = 430; const sh = await svgPng(work, 'shield2', icons.shield(w, hh, pal3)); K.overlayPng(S, sc, sh, Math.round((W - w) / 2), y + 40, 0.9, { slide: 'up', dist: 60, d: 0.45 });
    const word = (SAFE_RE.exec(sc.text) || ['SAFETY'])[0].toUpperCase(); textAt(S, work, word === 'AIRBAG' || word === 'AIRBAGS' ? 'AIRBAGS' : 'SAFETY', 44, 'white', '(w-text_w)/2', y + 40 + hh + 40, 1.2); return y + hh + 110;
  };
  const gearsScene = async (S, sc, ctx, y) => {
    const work = ctx.work; const specs = [[330, 14, 380, y + 60, 1], [210, 10, 640, y + 20, -1.4], [180, 9, 600, y + 290, 1.5]];
    for (const [size, teeth, cx, cy, sp] of specs) { const g = await svgPng(work, `gear${size}`, icons.gear(size, teeth, size === 210 ? icons.hexA(ACC, 0.92) : icons.hexA('#ffffff', 0.8), pal3.base)); const i = K.addInput(S, sc, g, false);
      S.g.push(`[${i}:v]format=rgba,fade=t=in:st=0.85:d=0.35:alpha=1,rotate=a='${sp}*t*0.9':c=none:ow=iw:oh=ih[gr${i}]`, `[${S.cur}][gr${i}]overlay=x=${cx - size / 2}:y=${cy}:format=auto[c${i}]`); S.cur = `c${i}`; }
    for (const [t, bx, by] of [['ENGINE', 110, y - 10], ['MOTOR', 800, y - 20], ['WHEELS', 780, y + 500]]) { const lb = await K.label(work, t, 260, 30, 56); K.overlayPng(S, sc, lb.file, bx, by, 0.95, {}); }
    return y + 560;
  };
  const frameScene = async (S, sc, ctx, y, kind, reserve = 0) => {
    const work = ctx.work; const capY = 1500 - reserve; const maxH = Math.max(380, capY - 120 - y - 40); let cw = 960, ch = Math.round(cw / (sc.w / sc.h)); if (ch > maxH) { ch = maxH; cw = Math.round(ch * sc.w / sc.h); } cw = K.even(Math.max(520, Math.min(960, cw))); ch = K.even(ch);
    const fr = await K.framed(work, cw, ch); const cy = Math.round(y + Math.max(0, (capY - 120 - y - ch) / 2)); const gx = Math.round((W - fr.fw) / 2) - fr.pad; const i = sc.index; const N = Math.round(sc.dur * FPS); const mode = i % 3;
    const z = mode === 0 ? `1.0+0.14*on/${N}` : mode === 2 ? `1.14-0.14*on/${N}` : '1.08'; const px = mode === 1 ? `(iw-iw/zoom)*${i % 2 ? '(1-on/' + N + ')' : 'on/' + N}` : 'iw/2-(iw/zoom/2)';
    const iPic = K.addInput(S, sc, sc.file, true), iOut = K.addInput(S, sc, fr.outer, false), iIn = K.addInput(S, sc, fr.inner, false), iSh = K.addInput(S, sc, fr.shadow, false);
    S.g.push(`[${iPic}:v]scale=${cw * 2}:${ch * 2}:force_original_aspect_ratio=increase,crop=${cw * 2}:${ch * 2},zoompan=z='${z}':x='${px}':y='ih/2-(ih/zoom/2)':d=${N}:s=${cw}x${ch}:fps=${FPS},setsar=1,format=gbrp[pz]`, `[pz][${iIn}:v]alphamerge[pr]`, `[${iSh}:v]format=rgba[shc]`, `[shc][${iOut}:v]overlay=${fr.pad}:${fr.pad}:format=auto[g1]`, `[g1][pr]overlay=${fr.pad + fr.b}:${fr.pad + fr.b}:format=auto,fade=t=in:st=0.85:d=0.35:alpha=1[grp]`);
    const slide = kind === 'intro' ? `+(${W})*pow(1-min(1,max(0,(t-0.7)/0.6)),3)` : `+70*${ease(0.85, 0.45)}`;
    S.g.push(`[${S.cur}][grp]overlay=x='${gx}${slide}':y='${cy - fr.pad}':format=auto[cg]`); S.cur = 'cg';
    if (kind === 'intro') { S.g.push(`color=c=white@0.55:s=260x5:r=${FPS}:d=${sc.dur.toFixed(3)},format=rgba,split=4${[0, 1, 2, 3].map((k) => `[sk${k}]`).join('')}`);
      for (let k = 0; k < 4; k++) { const yy = cy + 40 + k * Math.round(ch / 4.5); S.g.push(`[${S.cur}][sk${k}]overlay=x='${W}-mod(t*3200+${k * 331},2400)+300':y=${yy}:enable='between(t,0.65,1.3)':format=auto[sp${k}]`); S.cur = `sp${k}`; } }
    const dyy = cy + fr.fh + 44; const k2 = K.addInput(S, sc, ctx.assets.dash, false); S.g.push(`[${k2}:v]format=rgba,fade=t=in:st=0.9:d=0.4:alpha=1[ds]`, `[${S.cur}][ds]overlay=x='-mod(t*460,300)':y=${dyy}:format=auto[cd]`); S.cur = 'cd';
    return cy + fr.fh;
  };

  // choose the scene type from the line
  function pick(sc) {
    const num = K.findNumber(sc.text);
    if (sc.index === 0) return { kind: 'intro' };
    if (num) {
      if (['HP', 'KW', 'NM', 'SEC'].includes(num.unit)) return { kind: 'gauge', num };
      if (['KM', 'MILES', 'KM/H', 'L/100KM'].includes(num.unit) && num.value >= 5) return { kind: 'ruler', num };
      if (num.unit === 'KWH') return { kind: 'battery', num };
      if (['SEATS', 'AIRBAGS', 'GEARS', 'SPEED', 'DOORS', 'CYL'].includes(num.unit) && !num.decimals && num.value >= 2 && num.value <= 9) return { kind: 'tiles', num };
      return { kind: 'card', num };
    }
    if (GEAR_RE.test(sc.text)) return { kind: 'gears' };
    if (SAFE_RE.test(sc.text)) return { kind: 'shield' };
    return { kind: 'frame' };
  }
  const minDur = (sc) => { const k = pick(sc).kind; return ['gauge', 'ruler', 'battery', 'card'].includes(k) ? 3.6 : k === 'tiles' ? 3.4 : ['gears', 'shield'].includes(k) ? 3.0 : k === 'intro' ? 2.6 : 2.4; };

  async function scene(sc, total, ctx) {
    const c2 = { ...ctx, progress: false }; const S = K.base(sc, total, c2); K.chrome(S, sc, total, c2);
    const p = pick(sc); sc.kind = p.kind; const barStyle = ['frame', 'gears', 'shield'].includes(p.kind) && sc.index % 2 === 1 ? { fill: ACC, ink: '#FFFFFF' } : undefined;
    let y = await header(S, sc, c2, sc.text, barStyle); y = Math.max(y, 520);
    if (p.kind === 'gauge') await gaugeScene(S, sc, c2, y + 250, p.num);
    else if (p.kind === 'card') await singleCard(S, sc, c2, y + 250, p.num);
    else if (p.kind === 'ruler') await rulerScene(S, sc, c2, y + 20, p.num, { file: sc.file, w: sc.w, h: sc.h });
    else if (p.kind === 'battery') await batteryScene(S, sc, c2, y + 40, p.num);
    else if (p.kind === 'tiles') await tilesScene(S, sc, c2, y + 200, p.num);
    else if (p.kind === 'shield') await shieldScene(S, sc, c2, y + 120);
    else if (p.kind === 'gears') await gearsScene(S, sc, c2, y + 170);
    else await frameScene(S, sc, c2, y, p.kind);
    subtitle(S, ctx.work, sc, 1500);
    return K.finish(S, sc, total, c2);
  }
  async function endScene(sc, total, ctx) { return sr.endScene(sc, total, { ...ctx, progress: false }); }
  return { prepare: (work, logo) => sr.prepare(work, logo), scene, endScene, minDur, pick, sr, helpers: { svgPng, textPng, wipe, counter, textAt, header, subtitle, frameScene, numText, shown, KIND_LABEL } };
};

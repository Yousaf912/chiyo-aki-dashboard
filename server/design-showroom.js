// Video design 2 "Showroom": brand-colour background, white headline with a white label bar, picture in a white frame,
// road dashes, bottom subtitle, numbers that count up, and a last screen with logo, vehicle name and contact bars.
// Colours come from the logo (see palette.js). Nothing about prices is ever drawn.
const fs = require('node:fs');
const path = require('node:path');

const W = 1080, H = 1920, FPS = 30;
// Advance widths (em fractions) of the capital letters in Poppins Bold; other fonts are close enough for fitting.
const EM = { A: 0.737, B: 0.659, C: 0.762, D: 0.727, E: 0.541, F: 0.547, G: 0.762, H: 0.731, I: 0.295, J: 0.578, K: 0.697, L: 0.477, M: 0.918, N: 0.752, O: 0.786, P: 0.624, Q: 0.788, R: 0.652, S: 0.615, T: 0.591, U: 0.705, V: 0.73, W: 1.052, X: 0.715, Y: 0.671, Z: 0.596, 0: 0.652, 1: 0.376, 2: 0.571, 3: 0.605, 4: 0.677, 5: 0.65, 6: 0.637, 7: 0.535, 8: 0.648, 9: 0.615, ' ': 0.212, '.': 0.282, ',': 0.287, '!': 0.392, '?': 0.538, "'": 0.221, '"': 0.411, '-': 0.58, '+': 0.628, ':': 0.284, '/': 0.453, '&': 0.798, '(': 0.477, ')': 0.477, '%': 0.87, '\u00b7': 0.299, '*': 0.534, '#': 0.904, '@': 1.08, ';': 0.347, '|': 0.291 };
const em = (t) => 1.04 * String(t).toUpperCase().split('').reduce((s, c) => s + (EM[c] || 0.68), 0); // +4%: Poppins ExtraBold is a little wider than Bold
const fitFont = (t, avail, max, min) => Math.max(min, Math.min(max, Math.floor(avail / Math.max(0.5, em(t)))));
const A = (t0, d = 0.3) => `min(1,max(0,(t-${t0.toFixed(2)})/${d}))`;
const ease = (t0, d = 0.4) => `pow(1-min(1,max(0,(t-${t0.toFixed(2)})/${d})),2)`;
const hex0x = (h) => '0x' + String(h).replace('#', '');
const rgbOf = (h) => { const n = parseInt(String(h).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

// The first number with a unit in a line, e.g. "225 horsepower", "2.5 L", "0 to 100 in 7 seconds" (gives 7 seconds).
const UNITS = /(\d[\d,]*(?:\.\d)?)[\s-]?(horsepower|hp|bhp|kilowatts?|kw|newton meters?|nm|km\/h|kph|kilometers?|km|miles?|liters?|litres?|l\/100\s?km|l|seconds?|sec|s|seats?|inch(?:es)?|"|kwh|cc|cylinders?|airbags?|gears?|speeds?|doors?|%)(?![a-z])/i;
function findNumber(text) {
  const m = UNITS.exec(String(text)); if (!m) return null;
  const raw = m[1].replace(/,/g, ''); const val = Number(raw); if (!Number.isFinite(val) || val <= 0 || val > 99999) return null;
  const u = m[2].toLowerCase(); const label = { horsepower: 'HP', hp: 'HP', bhp: 'HP', kilowatt: 'KW', kilowatts: 'KW', kw: 'KW', 'newton meter': 'NM', 'newton meters': 'NM', nm: 'NM', 'km/h': 'KM/H', kph: 'KM/H', kilometer: 'KM', kilometers: 'KM', km: 'KM', mile: 'MILES', miles: 'MILES', liter: 'L', liters: 'L', litre: 'L', litres: 'L', l: 'L', seconds: 'SEC', second: 'SEC', sec: 'SEC', s: 'SEC', seat: 'SEATS', seats: 'SEATS', inch: 'INCH', inches: 'INCH', '"': 'INCH', kwh: 'KWH', cc: 'CC', cylinder: 'CYL', cylinders: 'CYL', airbag: 'AIRBAGS', airbags: 'AIRBAGS', gear: 'GEARS', gears: 'GEARS', speed: 'SPEED', speeds: 'SPEED', door: 'DOORS', doors: 'DOORS', '%': '%' }[u] || (u.startsWith('l/100') ? 'L/100KM' : u.toUpperCase());
  if (/^(19|20)\d\d$/.test(raw) && !/^(cc|km|miles?)$/i.test(u)) return null;
  return { value: val, decimals: raw.includes('.') ? 1 : 0, unit: label };
}
// Short headline for the top: the first clause of the line (up to 6 words).
function headText(line) {
  const t = String(line).replace(/\s+/g, ' ').trim(); const words = t.split(' ');
  if (words.length <= 6) return t.replace(/[.]+$/, '');
  const cut = t.search(/[,;:\u2014?!.]\s/); const first = cut > 8 ? t.slice(0, cut) : '';
  const w = (first || t).split(' ').slice(0, 5).join(' ');
  return trimTail(w);
}
const trimTail = (t) => { let w = t.replace(/[,;:.\u2014]+$/, '').split(' '); while (w.length > 2 && /^(a|an|the|for|of|and|to|in|with|on|at|by|or|your|our|its|up|than|is|are|has|it)$/i.test(w[w.length - 1])) w.pop(); return w.join(' '); };
const UNITS_WORD = /^(horsepower|hp|bhp|kilowatts?|kw|nm|km\/h|kph|km|kilometers?|miles?|liters?|litres?|l|seconds?|sec|seats?|inch|inches|kwh|cc|cylinders?|airbags?|gears?)\b/i;
const splitHead = (t) => { const w = t.split(' '); if (w.length <= 2) return { top: t, bar: '' }; let k = Math.max(1, Math.floor(w.length * 0.45)); if (/\d/.test(w[k - 1]) && k < w.length - 1 && UNITS_WORD.test(w[k])) k++; return { top: w.slice(0, k).join(' '), bar: w.slice(k).join(' ') }; };

module.exports = function showroom(h) {
  const { ff, q, fonts, pal, FPSx = FPS } = h;
  const ACC = hex0x(pal.accent), DARK = pal.dark, LIGHT = pal.light, EDGE = pal.edge;
  const cache = new Map(); let seq = 0;
  const file = (work, name) => path.join(work, name);
  const save = (work, t) => { const f = path.join(work, 'sr' + (seq++) + '.txt'); fs.writeFileSync(f, t, 'utf8'); return f; };

  async function background(work) {
    const out = file(work, 'sr_bg.png'); const [lr, lg, lb] = rgbOf(LIGHT), [er, eg, eb] = rgbOf(EDGE);
    const k = 'exp(-1.7*pow(hypot((X-540)/820,(Y-760)/980),2))';
    await ff(['-f', 'lavfi', '-i', `color=c=black:s=${W}x${H}:d=1`, '-vf', `format=rgb24,geq=r='lerp(${er},${lr},${k})':g='lerp(${eg},${lg},${k})':b='lerp(${eb},${lb},${k})'`, '-frames:v', '1', out]);
    return out;
  }
  const rr = (r, w, hh) => `clip(${r + 0.5}-hypot(max(max(${r}-X,X-(W-${r})),0),max(max(${r}-Y,Y-(H-${r})),0)),0,1)`;
  // white (or coloured) rounded rectangle with alpha
  async function rounded(work, name, w, hh, r, color) {
    const key = `rr${name}${w}x${hh}x${r}${color}`; if (cache.has(key)) return cache.get(key); const out = file(work, `sr_${cache.size}_${name}.png`); const [a, b, c] = rgbOf(color);
    await ff(['-f', 'lavfi', '-i', `color=c=black:s=${w}x${hh}:d=1`, '-vf', `format=gbrap,geq=r=${a}:g=${b}:b=${c}:a='255*${rr(r, w, hh)}'`, '-frames:v', '1', out]); cache.set(key, out); return out;
  }
  async function grayMask(work, w, hh, r) {
    const key = `gm${w}x${hh}x${r}`; if (cache.has(key)) return cache.get(key); const out = file(work, `sr_${cache.size}_gm.png`);
    await ff(['-f', 'lavfi', '-i', `color=c=black:s=${w}x${hh}:d=1`, '-vf', `format=gray,geq=lum='255*${rr(r, w, hh)}'`, '-frames:v', '1', out]); cache.set(key, out); return out;
  }
  async function shadow(work, w, hh, r) {
    const key = `sh${w}x${hh}`; if (cache.has(key)) return cache.get(key); const out = file(work, `sr_${cache.size}_sh.png`); const P = 90;
    await ff(['-f', 'lavfi', '-i', `color=c=black:s=${w + 2 * P}x${hh + 2 * P}:d=1`, '-vf', `format=gbrap,geq=r=0:g=0:b=0:a='140*clip(${r + 0.5}-hypot(max(max(${r}+${P}-X,X-(W-${r}-${P})),0),max(max(${r}+${P}-Y,Y-(H-${r}-${P})),0)),0,1)',gblur=sigma=26`, '-frames:v', '1', out]); cache.set(key, out); return out;
  }
  // Slanted white label bar with dark bold text.
  async function label(work, text, maxW, maxSize, hh, style) {
    const fill = (style && style.fill) || '#FFFFFF'; const ink = (style && style.ink) || DARK;
    const t = text.toUpperCase(); const size = fitFont(t, maxW - 100, maxSize, 24); const w = Math.min(maxW, Math.round(em(t) * size + 100)); const sl = Math.round(hh * 0.28);
    const key = `lb${t}${size}${w}${hh}${fill}${ink}`; if (cache.has(key)) return cache.get(key); const out = file(work, `sr_${cache.size}_lb.png`); const tf = save(work, t);
    const [dr, dg, db] = rgbOf(DARK);
    await ff(['-f', 'lavfi', '-i', `color=c=black:s=${w}x${hh}:d=1`, '-vf', `format=gbrap,geq=r=${rgbOf(fill)[0]}:g=${rgbOf(fill)[1]}:b=${rgbOf(fill)[2]}:a='255*clip(X-${sl}*(1-Y/H)+0.5,0,1)*clip((W-${sl}*Y/H)-X+0.5,0,1)',drawtext=fontfile='${q(fonts.show)}':textfile='${q(tf)}':fontsize=${size}:fontcolor=0x${ink.replace('#', '')}:x=(w-text_w)/2:y=(h-text_h)/2+${Math.round(size * 0.04)}`, '-frames:v', '1', out]);
    const r = { file: out, w, h: hh }; cache.set(key, r); return r;
  }
  async function dashes(work) {
    const out = file(work, 'sr_dash.png');
    await ff(['-f', 'lavfi', '-i', `color=c=white:s=${W + 300}x10:d=1`, '-vf', `format=gbrap,geq=r=255:g=255:b=255:a='235*lt(mod(X,300),170)'`, '-frames:v', '1', out]); return out;
  }
  async function framed(work, cw, ch) {
    const b = 9, r = 30; const fw = cw + 2 * b, fh = ch + 2 * b;
    return { cw, ch, fw, fh, outer: await rounded(work, 'outer', fw, fh, r, '#FFFFFF'), inner: await grayMask(work, cw, ch, r - b + 2), shadow: await shadow(work, fw, fh, r), pad: 90, b };
  }

  // The logo sits on a dark rounded plate, so its own colours stay readable on a background of the same colour.
  async function plate(work, logo, hh, name) {
    const out = file(work, 'sr_' + name + '.png'); const ph = hh + 36; const [r, g, b] = rgbOf(DARK);
    const ow = 640; // wide enough for any logo; the plate is cut to the logo width afterwards
    const lw = await h.logoWidth(logo, hh); const pw = even(Math.min(900, lw + 80));
    await ff(['-f', 'lavfi', '-i', `color=c=black:s=${pw}x${ph}:d=1`, '-i', logo, '-filter_complex', `[0:v]format=gbrap,geq=r=${r}:g=${g}:b=${b}:a='235*clip(${ph / 2 + 0.5}-hypot(max(max(${ph / 2}-X,X-(W-${ph / 2})),0),Y-H/2),0,1)'[pl];[1:v]scale=-2:${hh}:force_original_aspect_ratio=decrease,format=rgba[lg];[pl][lg]overlay=(W-w)/2:(H-h)/2:format=auto[o]`, '-map', '[o]', '-frames:v', '1', out]);
    return { file: out, w: pw, h: ph };
  }
  async function prepare(work, logo) { return { bg: await background(work), dash: await dashes(work), plateBig: logo ? await plate(work, logo, 130, 'plb') : null, plateSmall: logo ? await plate(work, logo, 56, 'pls') : null }; }

  // ---- common top: bg, progress bar, vehicle name, logo (when there is no banner)
  function base(sc, total, ctx) {
    const inputs = ['-loop', '1', '-framerate', String(FPS), '-t', sc.dur.toFixed(3), '-i', ctx.assets.bg];
    return { inputs, g: [], cur: '0:v', n: 1, dt: [] };
  }
  function addInput(S, sc, f, still) { S.inputs.push(...(still ? ['-framerate', '1'] : ['-loop', '1', '-framerate', String(FPS), '-t', sc.dur.toFixed(3)]), '-i', f); return S.n++; }
  function overlayPng(S, sc, f, x, y, t0, opts = {}) {
    const i = addInput(S, sc, f, false); const L = `s${i}`; const d = opts.d || 0.35;
    S.g.push(`[${i}:v]format=rgba,fade=t=in:st=${t0.toFixed(2)}:d=${d}:alpha=1[${L}]`);
    const dx = opts.slide === 'left' ? `-${opts.dist || 70}*${ease(t0, 0.45)}` : ''; const dy = opts.slide === 'up' ? `+${opts.dist || 40}*${ease(t0, 0.45)}` : '';
    S.g.push(`[${S.cur}][${L}]overlay=x='${x}${dx}':y='${y}${dy}':format=auto[c${i}]`); S.cur = `c${i}`;
  }
  function chrome(S, sc, total, ctx) {
    if (ctx.progress !== false) {
    // progress bar: a thin track and a bar that grows with the video time
    S.dt.push(`drawbox=x=0:y=0:w=iw:h=12:color=white@0.25:t=fill`);
    const i = S.n++; S.inputs.push('-f', 'lavfi', '-i', `color=c=white:s=${W}x12:r=${FPS}:d=${sc.dur.toFixed(3)}`);
    S.pb = `[${i}:v]format=rgba[pbar]`; S.pbIdx = i;
    }
    if (sc.vehicle && ctx.progress !== false) S.dt.push(`drawtext=fontfile='${q(fonts.show)}':textfile='${q(save(ctx.work, sc.vehicle.toUpperCase()))}':fontsize=${fitFont(sc.vehicle, 520, 34, 22)}:fontcolor=white@0.92:x=56:y=84:alpha='${A(0.05)}'`);
  }
  function finish(S, sc, total, ctx) {
    // flush text, then the progress bar overlay, banner/logo
    const drawn = S.dt.length ? `[${S.cur}]${S.dt.join(',')}[dt]` : `[${S.cur}]null[dt]`; S.g.push(drawn); S.cur = 'dt';
    if (S.pb) { S.g.push(S.pb); S.g.push(`[${S.cur}][pbar]overlay=x='-${W}+${W}*(${sc.start.toFixed(3)}+t)/${total.toFixed(3)}':y=0:format=auto[pb]`); S.cur = 'pb'; }
    if (sc.banner) overlayPng(S, sc, ctx.bannerPng, '(W-w)/2', 1700, 0.25, { slide: 'up', dist: 30 });
    else if (ctx.assets.plateSmall) { const pl = ctx.assets.plateSmall; const i = addInput(S, sc, pl.file, false); S.g.push(`[${i}:v]format=rgba,fade=t=in:st=0.1:d=0.3:alpha=1[lg]`); S.g.push(`[${S.cur}][lg]overlay=W-w-44:50:format=auto[cl]`); S.cur = 'cl'; }
    S.g.push(`[${S.cur}]${sc.last ? `fade=t=out:st=${(sc.dur - 0.5).toFixed(2)}:d=0.5,` : ''}format=yuv420p[v]`);
    return { inputs: S.inputs, filter: S.g.join(';') };
  }

  // ---- a content scene
  async function scene(sc, total, ctx) {
    const work = ctx.work; const S = base(sc, total, ctx); chrome(S, sc, total, ctx);
    const head = headText(sc.text); const { top, bar } = splitHead(head); const num = findNumber(sc.text);
    let y = 215;
    // headline: white text (1-2 lines) + white label bar with the rest
    const topLines = []; { const s = fitFont(top, 960, 88, 52); const lines = em(top) * s > 960 ? wrapEm(top, 960, 70) : [top]; const size = Math.min(s, 88); const sz = lines.length > 1 ? 70 : size; lines.forEach((l, k) => topLines.push({ l, sz, y: y + k * Math.round(sz * 1.2) })); y += lines.length * Math.round(sz * 1.2); }
    topLines.forEach((t, k) => S.dt.push(`drawtext=fontfile='${q(fonts.show)}':textfile='${q(save(work, t.l.toUpperCase()))}':fontsize=${t.sz}:fontcolor=white:x=(w-text_w)/2:y='${t.y}+36*${ease(0.05 + k * 0.06, 0.4)}':alpha='${A(0.05 + k * 0.06, 0.3)}':shadowcolor=black@0.28:shadowx=0:shadowy=4`));
    if (bar) { const lb = await label(work, bar, 1000, 76, 112); overlayPng(S, sc, lb.file, `(W-${lb.w})/2`, y + 14, 0.22, { slide: 'left', dist: 90 }); y += 14 + lb.h; }
    y += 50;
    // number that counts up
    if (num) {
      const numTxt = num.decimals ? num.value.toFixed(1) : String(Math.round(num.value)); const size = 230; const unitSize = 76;
      const nw = em(numTxt) * size; const uw = em(num.unit) * unitSize; const gapW = 22; const x0 = Math.round((W - (nw + gapW + uw)) / 2);
      const T1 = 0.45, T2 = 1.5; const v = `${num.value}*pow(min(1,max(0,(t-${T1})/${T2})),0.8)`;
      const shown = num.decimals ? `%{eif\\:trunc(${v})\\:d}.%{eif\\:trunc(mod((${v})*10,10))\\:d}` : `%{eif\\:trunc(${v}+0.5)\\:d}`;
      S.dt.push(`drawtext=fontfile='${q(fonts.show)}':text='${shown}':fontsize=${size}:fontcolor=white:x=${x0}:y=${y}:alpha='${A(T1 - 0.1, 0.2)}':shadowcolor=black@0.28:shadowx=0:shadowy=6`);
      S.dt.push(`drawtext=fontfile='${q(fonts.show)}':textfile='${q(save(work, num.unit))}':fontsize=${unitSize}:fontcolor=white:x=${x0 + Math.round(nw + gapW)}:y=${y + Math.round(size * 0.56)}:alpha='${A(T1 + 0.1, 0.3)}'`);
      y += Math.round(size * 1.38) + 20;
    }
    // picture card
    const capY = 1500; const top0 = y; const maxH = Math.max(380, capY - 120 - top0 - 40);
    let cw = 960, ch = Math.round(cw / (sc.w / sc.h)); if (ch > maxH) { ch = maxH; cw = Math.round(ch * sc.w / sc.h); } cw = even(Math.max(520, Math.min(960, cw))); ch = even(ch);
    const fr = await framed(work, cw, ch); const cy = Math.round(top0 + Math.max(0, (capY - 120 - top0 - ch) / 2)); const gx = Math.round((W - fr.fw) / 2) - fr.pad;
    const i = sc.index; const mode = i % 3; const N = Math.round(sc.dur * FPS);
    const z = mode === 0 ? `1.0+0.14*on/${N}` : mode === 2 ? `1.14-0.14*on/${N}` : '1.08'; const px = mode === 1 ? `(iw-iw/zoom)*${i % 2 ? '(1-on/' + N + ')' : 'on/' + N}` : 'iw/2-(iw/zoom/2)';
    const iPic = addInput(S, sc, sc.file, true), iOut = addInput(S, sc, fr.outer, false), iIn = addInput(S, sc, fr.inner, false), iSh = addInput(S, sc, fr.shadow, false);
    S.g.push(`[${iPic}:v]scale=${cw * 2}:${ch * 2}:force_original_aspect_ratio=increase,crop=${cw * 2}:${ch * 2},zoompan=z='${z}':x='${px}':y='ih/2-(ih/zoom/2)':d=${N}:s=${cw}x${ch}:fps=${FPS},setsar=1,format=gbrp[pz]`);
    S.g.push(`[pz][${iIn}:v]alphamerge[pr]`);
    S.g.push(`[${iSh}:v]format=rgba[shc]`, `[shc][${iOut}:v]overlay=${fr.pad}:${fr.pad}:format=auto[g1]`, `[g1][pr]overlay=${fr.pad + fr.b}:${fr.pad + fr.b}:format=auto,fade=t=in:st=0.12:d=0.35:alpha=1[grp]`);
    S.g.push(`[${S.cur}][grp]overlay=x=${gx}:y='${cy - fr.pad}+70*${ease(0.12, 0.45)}':format=auto[cg]`); S.cur = 'cg';
    // moving road dashes under the card
    const dy = cy + fr.fh + 44;
    { const k = addInput(S, sc, ctx.assets.dash, false); S.g.push(`[${k}:v]format=rgba,fade=t=in:st=0.3:d=0.4:alpha=1[ds]`); S.g.push(`[${S.cur}][ds]overlay=x='-mod(t*460,300)':y=${dy}:format=auto[cd]`); S.cur = 'cd'; }
    // subtitle at the bottom (only when the headline did not already show the whole line)
    if (head.toLowerCase() !== sc.text.replace(/[.]+$/, '').toLowerCase()) {
      const lines = wrapEm(sc.text.replace(/\s+/g, ' ').trim(), 920, 52).slice(0, 3);
      lines.forEach((l, k) => S.dt.push(`drawtext=fontfile='${q(fonts.show)}':textfile='${q(save(work, l.toUpperCase()))}':fontsize=${fitFont(l, 940, 50, 30)}:fontcolor=white:x=(w-text_w)/2:y=${capY + k * 66}:alpha='${A(0.45 + k * 0.1, 0.3)}':shadowcolor=black@0.3:shadowx=0:shadowy=3`));
    }
    return finish(S, sc, total, ctx);
  }

  // ---- the last screen
  async function endScene(sc, total, ctx) {
    const work = ctx.work; const b = ctx.brand; const S = base(sc, total, ctx); chrome(S, sc, total, ctx);
    let y = 150; const t0 = (v) => Math.min(v, Math.max(0.1, sc.dur - 0.6));
    if (ctx.assets.plateBig) { const pl = ctx.assets.plateBig; const i = addInput(S, sc, pl.file, false); S.g.push(`[${i}:v]format=rgba,fade=t=in:st=0.1:d=0.35:alpha=1[lg]`); S.g.push(`[${S.cur}][lg]overlay=(W-w)/2:'${y}+40*${ease(0.1)}':format=auto[cl]`); S.cur = 'cl'; y += pl.h + 40; }
    else if (b.companyName) { const s = fitFont(b.companyName, 940, 96, 44); S.dt.push(`drawtext=fontfile='${q(fonts.show)}':textfile='${q(save(work, b.companyName.toUpperCase()))}':fontsize=${s}:fontcolor=white:x=(w-text_w)/2:y=${y}:alpha='${A(0.1)}'`); y += s + 50; }
    // vehicle name, big
    const nm = String(sc.vehicle || '').toUpperCase(); const nl = em(nm) * 84 > 960 ? wrapEm(nm, 960, 72) : [nm]; const nsz = nl.length > 1 ? 72 : Math.min(84, fitFont(nm, 960, 84, 44));
    nl.slice(0, 2).forEach((l, k) => S.dt.push(`drawtext=fontfile='${q(fonts.show)}':textfile='${q(save(work, l))}':fontsize=${nsz}:fontcolor=white:x=(w-text_w)/2:y='${y + k * Math.round(nsz * 1.2)}+30*${ease(0.3, 0.4)}':alpha='${A(0.3, 0.3)}':shadowcolor=black@0.28:shadowx=0:shadowy=4`)); y += Math.min(2, nl.length) * Math.round(nsz * 1.2) + 26;
    // two label bars: headline question and the comment word
    const bars = [String(b.ctaHeadline || 'WANT ONE?'), `COMMENT "${sc.cta.word}"`];
    let k = 0; for (const tx of bars) { const lb = await label(work, tx, 1000, 64, 100); overlayPng(S, sc, lb.file, `(W-${lb.w})/2`, y, t0(0.45 + k * 0.2), { slide: 'left', dist: 90 }); y += lb.h + 20; k++; }
    y += 18;
    // picture
    const ph = (sc.cta.phone ? 1380 : 1440) - y - 20; const maxH = Math.max(360, ph); let cw = 900, ch = Math.round(cw / (sc.w / sc.h)); if (ch > maxH) { ch = maxH; cw = Math.round(ch * sc.w / sc.h); } cw = even(Math.max(480, Math.min(900, cw))); ch = even(ch);
    const fr = await framed(work, cw, ch); const gx = Math.round((W - fr.fw) / 2) - fr.pad; const cy = y;
    const iPic = addInput(S, sc, sc.file, true), iOut = addInput(S, sc, fr.outer, false), iIn = addInput(S, sc, fr.inner, false), iSh = addInput(S, sc, fr.shadow, false); const N = Math.round(sc.dur * FPS);
    S.g.push(`[${iPic}:v]scale=${cw * 2}:${ch * 2}:force_original_aspect_ratio=increase,crop=${cw * 2}:${ch * 2},zoompan=z='1.0+0.1*on/${N}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${N}:s=${cw}x${ch}:fps=${FPS},setsar=1,format=gbrp[pz]`);
    S.g.push(`[pz][${iIn}:v]alphamerge[pr]`, `[${iSh}:v]format=rgba[shc]`, `[shc][${iOut}:v]overlay=${fr.pad}:${fr.pad}:format=auto[g1]`, `[g1][pr]overlay=${fr.pad + fr.b}:${fr.pad + fr.b}:format=auto,fade=t=in:st=${t0(1.0).toFixed(2)}:d=0.4:alpha=1[grp]`);
    S.g.push(`[${S.cur}][grp]overlay=x=${gx}:y='${cy - fr.pad}+60*${ease(t0(1.0), 0.5)}':format=auto[cg]`); S.cur = 'cg'; y += fr.fh + 40;
    if (sc.cta.phone) { const lb = await label(work, `WhatsApp ${sc.cta.phone}`, 1000, 60, 100); overlayPng(S, sc, lb.file, `(W-${lb.w})/2`, y, t0(1.5), { slide: 'left', dist: 90 }); y += lb.h + 26; }
    const small = b.tagline || (sc.trust || []).slice(0, 2).join('  \u00b7  '); // never a price
    if (small) S.dt.push(`drawtext=fontfile='${q(fonts.show)}':textfile='${q(save(work, String(small).slice(0, 70)))}':fontsize=${fitFont(String(small).slice(0, 70), 940, 36, 22)}:fontcolor=white@0.92:x=(w-text_w)/2:y=${Math.min(y, 1620)}:alpha='${A(t0(1.8))}'`);
    return finish(S, sc, total, ctx);
  }
  return { prepare, scene, endScene, kit: { W, H, FPS, em, fitFont, A, ease, wrapEm, even, rgbOf, rounded, grayMask, shadow, label, dashes, framed, plate, base, addInput, overlayPng, chrome, finish, save, findNumber, headText, splitHead, background } };
};

function wrapEm(text, avail, size) {
  const words = String(text).toUpperCase().split(/\s+/).filter(Boolean); const lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (cur && em(t) * size > avail) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
function even(n) { return Math.max(2, Math.round(n / 2) * 2); }
module.exports.findNumber = findNumber; module.exports.headText = headText;

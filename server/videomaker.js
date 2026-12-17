// Builds a vertical (1080x1920) car video with FFmpeg: Ken Burns zoom/pan on each picture over a blurred copy of itself,
// the vehicle name and detail lines fading in, smooth transitions, an end card, and an English voiceover made locally
// with Piper (free). Nothing is sent to any online service.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { makePalette, makeComplementPalette, makeDarkPalette } = require('./palette');

const W = 1080, H = 1920, FPS = 30, XF = 0.5;
const HEAD_FONTS = [process.env.HEADLINE_FONT, '/opt/fonts/Anton-Regular.ttf', '/usr/share/fonts/truetype/google-fonts/ofl/anton/Anton-Regular.ttf', '/usr/share/fonts/truetype/anton/Anton-Regular.ttf'].filter(Boolean);
const FONTS = [process.env.FONT_FILE, '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf'].filter(Boolean);
const findHeadFont = () => HEAD_FONTS.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || '';
const SHOW_FONTS = [process.env.SHOWROOM_FONT, '/opt/fonts/Poppins-ExtraBold.ttf', '/opt/fonts/Poppins-Bold.ttf', '/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf', '/usr/share/fonts/truetype/poppins/Poppins-Bold.ttf'].filter(Boolean);
const findShowFont = () => SHOW_FONTS.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || '';
// The video designs the screen offers. To add one later: add it here and render it in buildVideo (see design-showroom.js).
const DESIGNS = [
  { id: 'classic', name: 'Design 1: Bold headlines', note: 'Dark background, big condensed headlines, your colour as the accent.' },
  { id: 'showroom', name: 'Design 2: Showroom', note: 'Background in your logo colour, white label bars, framed pictures, counting numbers.' },
  { id: 'infographic', name: 'Design 3: Infographic', note: 'Background in the opposite colour of your logo, typed headlines, cards with counting numbers, gauge, ruler, battery, tiles, shield and gears.' },
  { id: 'smart', name: 'Design 4: Smart', note: 'Reads every line of the script and picks animated icons for what it says (engine, turbo, battery, charging, brakes, safety, seats ...). Works for petrol, diesel, hybrid, plug-in hybrid and electric. Dark background with your logo colour.' },
];
const findFont = () => FONTS.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || '';

function run(bin, args, { input, timeoutMs = 600000, cwd } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(bin, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { return reject(e); }
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Object.assign(new Error(`${path.basename(bin)} took too long and was stopped`), { code: 'ETIMEDOUT' })); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; if (out.length > 200000) out = out.slice(-100000); });
    child.stderr.on('data', (d) => { err += d; if (err.length > 200000) err = err.slice(-100000); });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err }); });
    child.stdin.on('error', () => {});
    if (input !== undefined) child.stdin.end(input); else child.stdin.end();
  });
}
const FF = process.env.FFMPEG_BIN || 'ffmpeg';
const FP = process.env.FFPROBE_BIN || 'ffprobe';
async function ff(args, opts) {
  if (process.env.VM_DEBUG) { try { fs.writeFileSync(process.env.VM_DEBUG, JSON.stringify(args)); } catch { /* debug only */ } }
  const r = await run(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...args], opts).catch((e) => { if (e.code === 'ENOENT') throw new Error('FFmpeg is not installed on the computer that runs the dashboard.'); throw e; });
  if (r.code !== 0) throw new Error('FFmpeg stopped: ' + r.err.trim().split('\n').slice(-3).join(' ').slice(0, 400));
}
async function probe(file, entries, stream) {
  const args = ['-v', 'error', ...(stream ? ['-select_streams', stream] : []), '-show_entries', entries, '-of', 'csv=p=0', file];
  const r = await run(FP, args, { timeoutMs: 60000 }).catch((e) => { if (e.code === 'ENOENT') throw new Error('FFmpeg (ffprobe) is not installed on the computer that runs the dashboard.'); throw e; });
  return r.out.trim();
}
const probeSize = async (file) => { const [w, h] = (await probe(file, 'stream=width,height', 'v:0')).split(',').map(Number); if (!w || !h) throw new Error('One picture could not be read: ' + path.basename(file)); return { w, h }; };
const probeDuration = async (file) => Number(await probe(file, 'format=duration')) || 0;

// ---- voice (Piper)
function voiceConfig() {
  const model = process.env.PIPER_MODEL || '/opt/piper/voices/en_US-ryan-high.onnx';
  const tpl = process.env.TTS_COMMAND;
  if (tpl) { const parts = tpl.split(/\s+/).filter(Boolean); return { bin: parts[0], args: parts.slice(1), model, custom: true }; }
  return { bin: process.env.PIPER_BIN || '/opt/piper/piper', args: ['--model', '{model}', '--output_file', '{out}', '--length_scale', process.env.PIPER_SPEED || '0.88', '--noise_scale', '0.7', '--noise_w', '0.85', '--sentence_silence', '0.08'], model, custom: false };
}
const exists = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
function onPath(bin) { if (bin.includes('/') || bin.includes('\\')) return exists(bin); return (process.env.PATH || '').split(path.delimiter).some((d) => exists(path.join(d, bin)) || exists(path.join(d, bin + '.exe'))); }
async function synthVoice(text, outFile) {
  const c = voiceConfig();
  const run1 = (list) => run(c.bin, list.map((a) => a.replace('{model}', c.model).replace('{out}', outFile)), { input: text.trim() + '\n', timeoutMs: 180000, cwd: path.dirname(outFile) }).catch((e) => {
    if (e.code === 'ENOENT') throw new Error('The English voice (Piper) is not installed. Switch the voiceover off, or rebuild the dashboard image (README, "Video tools").');
    throw e;
  });
  let r = await run1(c.args);
  if ((r.code !== 0 || !exists(outFile)) && !c.custom) r = await run1(['--model', '{model}', '--output_file', '{out}']); // older Piper without the speed options
  if (r.code !== 0 || !exists(outFile)) {
    if (!c.custom && !exists(c.model)) throw new Error('The English voice file is missing (' + c.model + '). See README, "Video tools".');
    throw new Error('The voice engine failed: ' + (r.err || '').trim().split('\n').slice(-2).join(' ').slice(0, 300));
  }
  const d = await probeDuration(outFile);
  if (d < 0.5) throw new Error('The voice engine produced no sound.');
  return d;
}
async function toolsStatus() {
  const items = [];
  const f = await run(FF, ['-version'], { timeoutMs: 15000 }).then((r) => (r.code === 0 ? /ffmpeg version (\S+)/.exec(r.out)[1] : '')).catch(() => '');
  items.push({ label: 'FFmpeg (builds the video)', ok: !!f, detail: f ? 'Version ' + f : 'Not installed. Rebuild the dashboard image (README, "Video tools").' });
  const font = findFont();
  items.push({ label: 'Font for the text on the video', ok: !!font, detail: font ? path.basename(findHeadFont() || font) + (findHeadFont() ? '' : ' (the bold headline font Anton is not installed; a plain bold font is used)') : 'No font found. Rebuild the dashboard image (README, "Video tools").' });
  const svgOk = await (async () => { const d = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'svgchk-')); try { fs.writeFileSync(path.join(d, 'a.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#fff"/></svg>'); const r = await run(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(d, 'a.svg'), '-frames:v', '1', path.join(d, 'a.png')], { timeoutMs: 20000 }); return r.code === 0 && exists(path.join(d, 'a.png')); } catch { return false; } finally { fs.rmSync(d, { recursive: true, force: true }); } })();
  items.push({ label: 'Icons for video design 3 (SVG in FFmpeg)', ok: svgOk, detail: svgOk ? 'Available' : 'This FFmpeg cannot draw SVG pictures. Designs 1 and 2 still work. Rebuild the dashboard image to get design 3.' });
  const c = voiceConfig();
  const bin = onPath(c.bin), model = c.custom || exists(c.model);
  items.push({ label: 'English voice (Piper)', ok: bin && model, detail: bin && model ? (c.custom ? 'Custom voice command' : path.basename(c.model)) : !bin ? 'Not installed. You can still make videos without voiceover.' : 'Voice file missing: ' + c.model });
  return items;
}

// ---- text helpers
// Numbers and units are written out so the voice reads them naturally.
function speakable(t) {
  return String(t)
    .replace(/(\d)\s?L\/100\s?km/gi, '$1 liters per 100 kilometers').replace(/\bkm\/h\b/gi, 'kilometers per hour').replace(/\bkph\b/gi, 'kilometers per hour').replace(/\bmph\b/gi, 'miles per hour').replace(/\bmpg\b/gi, 'miles per gallon')
    .replace(/(\d)\s?hp\b/gi, '$1 horsepower').replace(/(\d)\s?kWh\b/g, '$1 kilowatt hours').replace(/(\d)\s?kW\b/g, '$1 kilowatts').replace(/(\d)\s?Nm\b/g, '$1 newton meters').replace(/(\d)\s?mm\b/g, '$1 millimeters').replace(/(\d)\s?km\b/g, '$1 kilometers')
    .replace(/(\d)\s?L\b/g, '$1 liter').replace(/\b0-100\b/g, '0 to 100').replace(/\be-CVT\b/gi, 'E C V T').replace(/\bCVT\b/g, 'C V T').replace(/\bAWD\b/g, 'all wheel drive').replace(/\bWLTP\b/g, 'W L T P').replace(/\bSUV\b/g, 'S U V')
    .replace(/(\d)-speed/gi, '$1 speed').replace(/(\d)-inch/gi, '$1 inch').replace(/(\d)-seat/gi, '$1 seat').replace(/\bWhatsApp\b/g, 'WhatsApp').replace(/\s+/g, ' ').trim();
}
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
function wrap(text, max) {
  const words = String(text).split(/\s+/).filter(Boolean); const lines = []; let cur = '';
  for (const w of words) { if (cur && (cur + ' ' + w).length > max) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }
  if (cur) lines.push(cur); return lines;
}
const q = (s) => String(s).replace(/[\\':]/g, (c) => '\\' + c);
// Big uppercase headline: the biggest size that fits in 3 lines. The last line gets the accent colour.
function headline(text, narrow, keepQ) {
  const t = String(text).toUpperCase().replace(keepQ ? /[.!]+$/ : /[.!?]+$/, '').replace(/\s+/g, ' ').trim();
  const cw = narrow ? 0.47 : 0.68;
  for (const size of [150, 132, 116, 102, 90, 80, 70]) {
    const max = Math.floor(940 / (size * cw)); const lines = wrap(t, max);
    if (lines.length <= 3 && lines.every((l) => l.length <= max)) {
      let L = lines; const w = t.split(' ');
      if (L.length === 1 && w.length >= 3) { const k = Math.ceil(w.length * 0.55); L = [w.slice(0, k).join(' '), w.slice(k).join(' ')]; }
      return { lines: L, size };
    }
  }
  return { lines: wrap(t, 20).slice(0, 4), size: 64 };
}


// ---- banner pieces drawn once per video with FFmpeg (rounded shapes, round photo, logo, text)
const CHECK_FONTS = ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf'];
const findCheckFont = () => CHECK_FONTS.find(exists) || '';
const rgb = (hex) => { const n = parseInt(String(hex).replace(/^0x|#/g, ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const trim = (t, n) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1).trim() + '\u2026' : x; };
const circleMask = (r) => `a='255*clip(${r + 0.5}-hypot(X-${r},Y-${r}),0,1)'`;
function fitSize(text, avail, max, min, cw) { return Math.max(min, Math.min(max, Math.floor(avail / (Math.max(1, text.length) * cw)))); }

// The banner shown at the bottom of every scene: round photo, name, role and contact line, logo on the right.
async function makeBanner(work, b, fonts) {
  const W0 = 1000, H0 = 136; const out = path.join(work, 'banner.png');
  const line1 = [b.personName, b.companyName].filter(Boolean).join(' \u00b7 '); const line2 = [b.role, b.email].filter(Boolean).join(' \u00b7 ');
  if (!line1 && !line2) return '';
  const hasPhoto = !!b.photo, hasLogo = !!b.logo; const tx = hasPhoto ? 146 : 46; const avail = W0 - tx - (hasLogo ? 250 : 40);
  const s1 = fitSize(trim(line1, 60), avail, 36, 20, 0.58), s2 = fitSize(trim(line2, 70), avail, 26, 16, 0.53);
  const f1 = path.join(work, 'bn1.txt'), f2 = path.join(work, 'bn2.txt'); fs.writeFileSync(f1, trim(line1, 60)); fs.writeFileSync(f2, trim(line2, 70));
  const inputs = ['-f', 'lavfi', '-i', `color=c=black:s=${W0}x${H0}:d=1`]; const g = [];
  g.push(`[0:v]format=gbrap,geq=r=20:g=22:b=26:a='205*clip(${H0 / 2 + 0.5}-hypot(max(max(${H0 / 2}-X,X-(W-${H0 / 2})),0),Y-H/2),0,1)'[pill]`);
  let cur = 'pill'; let idx = 1;
  if (hasPhoto) { inputs.push('-i', b.photo); g.push(`[${idx}:v]scale=104:104:force_original_aspect_ratio=increase,crop=104:104,format=gbrap,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':${circleMask(52)}[av]`); g.push(`[${cur}][av]overlay=16:16:format=auto[o${idx}]`); cur = 'o' + idx; idx++; }
  if (hasLogo) { inputs.push('-i', b.logo); g.push(`[${idx}:v]scale=-2:72:force_original_aspect_ratio=decrease,format=rgba[lg]`); g.push(`[${cur}][lg]overlay=W-w-34:(H-h)/2:format=auto[o${idx}]`); cur = 'o' + idx; idx++; }
  const t = [];
  if (line1) t.push(`drawtext=fontfile='${q(fonts.body)}':textfile='${q(f1)}':fontsize=${s1}:fontcolor=white:x=${tx}:y=${line2 ? 26 : 50}`);
  if (line2) t.push(`drawtext=fontfile='${q(fonts.body)}':textfile='${q(f2)}':fontsize=${s2}:fontcolor=white@0.8:x=${tx}:y=${line1 ? 78 : 50}`);
  g.push(`[${cur}]${t.join(',')},format=rgba[out]`);
  await ff([...inputs, '-filter_complex', g.join(';'), '-map', '[out]', '-frames:v', '1', out]);
  return out;
}
// A rounded button: coloured pill with centred text (optionally a green tick on the left).
async function makePill(work, name, o) {
  const out = path.join(work, name + '.png'); const [r, g, b] = rgb(o.color); const H0 = o.h; const R = H0 / 2;
  const tf = path.join(work, name + '.txt'); fs.writeFileSync(tf, o.text);
  const dt = []; const font = o.font;
  if (o.tick) { const cf = path.join(work, name + '_c.txt'); fs.writeFileSync(cf, '\u2714'); dt.push(`drawtext=fontfile='${q(o.tickFont)}':textfile='${q(cf)}':fontsize=${Math.round(o.size * 0.95)}:fontcolor=0x2ECC71:x=34:y=(h-text_h)/2`); dt.push(`drawtext=fontfile='${q(font)}':textfile='${q(tf)}':fontsize=${o.size}:fontcolor=white:x=${34 + Math.round(o.size * 1.5)}:y=(h-text_h)/2`); }
  else dt.push(`drawtext=fontfile='${q(font)}':textfile='${q(tf)}':fontsize=${o.size}:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2`);
  await ff(['-f', 'lavfi', '-i', `color=c=black:s=${o.w}x${H0}:d=1`, '-vf', `format=gbrap,geq=r=${r}:g=${g}:b=${b}:a='${Math.round(255 * (o.alpha == null ? 1 : o.alpha))}*clip(${R + 0.5}-hypot(max(max(${R}-X,X-(W-${R})),0),Y-H/2),0,1)',${dt.join(',')},format=rgba`, '-frames:v', '1', out]);
  return { file: out, w: o.w, h: H0 };
}
// The person's photo + name + role, without a background (for the last screen).
async function makeProfile(work, b, fonts) {
  const out = path.join(work, 'profile.png'); const name = b.personName || b.companyName; if (!name) return null;
  const line2 = b.personName ? [b.companyName, b.role].filter(Boolean).join(' \u00b7 ') : b.role || ''; const hasPhoto = !!b.photo; const tx = hasPhoto ? 150 : 10;
  const f1 = path.join(work, 'pf1.txt'), f2 = path.join(work, 'pf2.txt'); fs.writeFileSync(f1, trim(name, 34)); fs.writeFileSync(f2, trim(line2, 48));
  const inputs = ['-f', 'lavfi', '-i', 'color=c=black@0:s=940x130:d=1,format=rgba']; const g = []; let cur = '0:v'; let idx = 1;
  if (hasPhoto) { inputs.push('-i', b.photo); g.push(`[${idx}:v]scale=116:116:force_original_aspect_ratio=increase,crop=116:116,format=gbrap,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':${circleMask(58)}[av]`); g.push(`[${cur}][av]overlay=0:7:format=auto[o1]`); cur = 'o1'; }
  const t = [`drawtext=fontfile='${q(fonts.body)}':textfile='${q(f1)}':fontsize=${fitSize(trim(name, 34), 780, 50, 28, 0.58)}:fontcolor=white:x=${tx}:y=${line2 ? 22 : 40}`];
  if (line2) t.push(`drawtext=fontfile='${q(fonts.body)}':textfile='${q(f2)}':fontsize=${fitSize(trim(line2, 48), 780, 32, 20, 0.53)}:fontcolor=white@0.78:x=${tx}:y=82`);
  g.push(`[${cur}]${t.join(',')},format=rgba[out]`);
  await ff([...inputs, '-filter_complex', g.join(';'), '-map', '[out]', '-frames:v', '1', out]);
  return { file: out, w: 940, h: 130 };
}
// Last screen (like the sample): logo, profile, tick points, big question, COMMENT and WhatsApp buttons.
async function makeEndAssets(work, sc, b, fonts) {
  const A2 = { logo: null, profile: null, pills: [], comment: null, whatsapp: null };
  if (b.logo) A2.logo = b.logo;
  A2.profile = await makeProfile(work, b, fonts);
  const tickFont = findCheckFont();
  for (let k = 0; k < Math.min(3, sc.trust.length); k++) { const text = trim(sc.trust[k], 40); const size = 38; A2.pills.push(await makePill(work, 'trust' + k, { text, size, h: 92, w: even(Math.min(980, 150 + text.length * size * 0.58)), color: '0x16181c', alpha: 0.62, font: fonts.body, tick: !!tickFont, tickFont: tickFont || fonts.body })); }
  const ct = 'COMMENT "' + sc.cta.word + '"'; A2.comment = await makePill(work, 'comment', { text: ct, size: 56, h: 120, w: even(Math.min(980, 120 + ct.length * 56 * 0.64)), color: fonts.accent, font: fonts.body });
  if (sc.cta.phone) { const wt = 'WhatsApp  ' + sc.cta.phone; A2.whatsapp = await makePill(work, 'whatsapp', { text: wt, size: 52, h: 112, w: even(Math.min(980, 120 + wt.length * 52 * 0.6)), color: '0x25D366', font: fonts.body }); }
  return A2;
}

// Thin bar at the top that grows over the whole video (a colour source, so it can move with time).
const progress = (sc, total, fonts, from, to) => `color=c=${fonts.accent}:s=${W}x12:r=${FPS}:d=${sc.dur.toFixed(3)}[pbar${to}];[${from}][pbar${to}]overlay=x='-${W}+${W}*(${sc.start.toFixed(3)}+t)/${total.toFixed(3)}':y=0:format=auto[${to}]`;
const A = (t0, d = 0.3) => `min(1,max(0,(t-${t0.toFixed(2)})/${d}))`;
// One scene: blurred picture behind, headline sliding in, picture card, vehicle name, brand chip, progress bar.
function sceneFilter(sc, total, fonts, txt) {
  const N = Math.round(sc.dur * FPS); const i = sc.index;
  const mode = i % 3; const z = mode === 0 ? `1.0+0.16*on/${N}` : mode === 2 ? `1.16-0.16*on/${N}` : '1.1';
  const x = mode === 1 ? `(iw-iw/zoom)*${i % 2 ? '(1-on/' + N + ')' : 'on/' + N}` : 'iw/2-(iw/zoom/2)';
  const hl = headline(sc.headline, fonts.narrow); const lh = Math.round(hl.size * 1.1);
  const topY = 190; const hb = topY + hl.lines.length * lh;
  const maxH = Math.min(1040, 1620 - hb - 60);
  let cw = 1020, ch = Math.round(cw / (sc.w / sc.h)); if (ch > maxH) { ch = maxH; cw = Math.round(ch * sc.w / sc.h); } cw = even(Math.min(cw, 1020)); ch = even(ch);
  const region = 1660 - (hb + 60); const cy = Math.round(hb + 60 + Math.max(0, (region - ch) / 2)); const cx = Math.round((W - cw - 10) / 2);
  const dt = []; const draw = (file, size, color, y, t0, font, extra = '') => dt.push(`drawtext=fontfile='${q(font)}':textfile='${q(file)}':fontsize=${size}:fontcolor=${color}:x=(w-text_w)/2:y='${y}':alpha='${A(t0)}'${extra}`);
  const save = (name, t) => { const f = path.join(txt, name); fs.writeFileSync(f, t, 'utf8'); return f; };
  const sh = ':shadowcolor=black@0.7:shadowx=3:shadowy=5';
  // vehicle name on top
  if (sc.vehicle) { draw(save(`veh${i}.txt`, sc.vehicle.toUpperCase()), 40, 'white@0.9', 96, 0.05, fonts.body, sh); dt.push(`drawbox=x=${(W - 110) / 2}:y=150:w=110:h=6:color=${fonts.accent}@1:t=fill`); }
  hl.lines.forEach((l, k) => {
    const last = k === hl.lines.length - 1 && hl.lines.length > 1 || (hl.lines.length === 1 && sc.index === 0);
    const y = `${topY + k * lh}+${Math.round(hl.size * 0.5)}*(1-${A(0.05 + k * 0.07, 0.28)})`;
    draw(save(`h${i}_${k}.txt`, l), hl.size, last ? fonts.accent : 'white', y, 0.05 + k * 0.07, fonts.head, sh);
  });
  dt.push(`drawbox=x=0:y=0:w=iw:h=12:color=white@0.18:t=fill`);
  const parts = [
    `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=38,eq=brightness=-0.3:saturation=1.15,vignette=PI/4,setsar=1[bg]`,
    `[1:v]scale=${cw * 2}:${ch * 2}:force_original_aspect_ratio=increase,crop=${cw * 2}:${ch * 2},zoompan=z='${z}':x='${x}':y='ih/2-(ih/zoom/2)':d=${N}:s=${cw}x${ch}:fps=${FPS},setsar=1,pad=${cw + 10}:${ch + 10}:5:5:color=${fonts.accent}[card]`,
    `[bg][card]overlay=${cx}:'${cy}+70*pow(1-min(1,t/0.4),2)':eof_action=pass[m0]`,
    ...(sc.banner ? [`[2:v]format=rgba,fade=t=in:st=0.25:d=0.35:alpha=1[ban]`, `[m0][ban]overlay=(W-w)/2:'1700+30*pow(1-min(1,max(0,(t-0.25)/0.35)),2)':format=auto[m]`] : [`[m0]null[m]`]),
    `[m]${dt.join(',')}[mt]`, progress(sc, total, fonts, 'mt', 'mp'),
    `[mp]${sc.last ? `fade=t=out:st=${(sc.dur - 0.5).toFixed(2)}:d=0.5,` : ''}format=yuv420p[v]`,
  ];
  return parts.join(';');
}


// The last screen. Every piece is a small picture made earlier; here they are placed and faded in one after another.
function endScene(sc, total, fonts, txt, A2, b) {
  const items = []; let y = 0; const gap = (n) => { y += n; };
  const hl = headline(b.ctaHeadline || 'WANT ONE?', fonts.narrow, true); const lh = Math.round(hl.size * 1.1);
  const companyText = !A2.logo && b.companyName;
  if (A2.logo) { items.push({ kind: 'logo', y, h: 150, t0: 0.1 }); gap(150 + 50); } else if (companyText) { items.push({ kind: 'name', y, h: 100, t0: 0.1 }); gap(100 + 50); }
  if (A2.profile) { items.push({ kind: 'png', f: A2.profile.file, y, t0: 0.3 }); gap(130 + 60); }
  A2.pills.forEach((pl, k) => { items.push({ kind: 'png', f: pl.file, y, t0: 0.5 + k * 0.18 }); gap(92 + 32); }); if (A2.pills.length) gap(38);
  items.push({ kind: 'head', y, t0: 1.0 }); gap(hl.lines.length * lh + 50);
  items.push({ kind: 'png', f: A2.comment.file, y, t0: 1.3 }); gap(120 + 34);
  if (A2.whatsapp) { items.push({ kind: 'png', f: A2.whatsapp.file, y, t0: 1.55 }); gap(112 + 46); }
  if (b.tagline) { items.push({ kind: 'tag', y, t0: 1.8 }); gap(50); }
  const off = Math.max(80, Math.round((1920 - y) / 2) - 30);
  const inputs = ['-loop', '1', '-framerate', String(FPS), '-t', sc.dur.toFixed(3), '-i', sc.file]; const g = [`[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=40,eq=brightness=-0.4:saturation=1.1,vignette=PI/4,setsar=1[bg]`];
  let cur = 'bg'; let n = 1; const dt = [];
  const t0 = (v) => Math.min(v, Math.max(0.1, sc.dur - 0.6));
  const save = (name, t) => { const f = path.join(txt, name); fs.writeFileSync(f, t, 'utf8'); return f; };
  for (const it of items) {
    const Y = it.y + off; const T0 = t0(it.t0 || 0);
    if (it.kind === 'logo' || it.kind === 'png') {
      inputs.push('-loop', '1', '-framerate', String(FPS), '-t', sc.dur.toFixed(3), '-i', it.kind === 'logo' ? A2.logo : it.f);
      g.push(`[${n}:v]${it.kind === 'logo' ? 'scale=-2:150:force_original_aspect_ratio=decrease,' : ''}format=rgba,fade=t=in:st=${T0.toFixed(2)}:d=0.3:alpha=1[e${n}]`);
      g.push(`[${cur}][e${n}]overlay=(W-w)/2:'${Y}+40*pow(1-min(1,max(0,(t-${T0.toFixed(2)})/0.35)),2)':format=auto[c${n}]`); cur = 'c' + n; n++;
    } else if (it.kind === 'name') dt.push(`drawtext=fontfile='${q(fonts.head)}':textfile='${q(save('co.txt', b.companyName.toUpperCase()))}':fontsize=90:fontcolor=white:x=(w-text_w)/2:y=${Y}:alpha='${A(T0)}'`);
    else if (it.kind === 'head') hl.lines.forEach((l, k) => dt.push(`drawtext=fontfile='${q(fonts.head)}':textfile='${q(save('eh' + k + '.txt', l))}':fontsize=${hl.size}:fontcolor=${k === hl.lines.length - 1 && hl.lines.length > 1 ? fonts.accent : 'white'}:x=(w-text_w)/2:y='${Y + k * lh}+${Math.round(hl.size * 0.4)}*(1-${A(T0 + k * 0.06, 0.28)})':alpha='${A(T0 + k * 0.06, 0.28)}':shadowcolor=black@0.7:shadowx=3:shadowy=5`));
    else if (it.kind === 'tag') dt.push(`drawtext=fontfile='${q(fonts.body)}':textfile='${q(save('tag.txt', trim(b.tagline, 60)))}':fontsize=${fitSize(trim(b.tagline, 60), 940, 38, 22, 0.55)}:fontcolor=white@0.88:x=(w-text_w)/2:y=${Y}:alpha='${A(T0)}'`);
  }
  dt.push(`drawbox=x=0:y=0:w=iw:h=12:color=white@0.18:t=fill`);
  g.push(`[${cur}]${dt.join(',')}[et]`, progress(sc, total, fonts, 'et', 'ep'), `[ep]fade=t=out:st=${(sc.dur - 0.5).toFixed(2)}:d=0.5,format=yuv420p[v]`);
  return { inputs, filter: g.join(';') };
}

async function buildVideo(o) {
  const say = (text) => { try { o.onProgress && o.onProgress(text); } catch { /* ignore */ } };
  const body = findFont(); if (!body) throw new Error('No font was found for the text on the video. Rebuild the dashboard image (README, "Video tools").');
  const headF = findHeadFont(); const pal = makePalette(o.palette && o.palette.accent); const design = DESIGNS.some((d) => d.id === o.design) ? o.design : 'classic';
  const fonts = { body, head: headF || body, narrow: !!headF, accent: '0x' + pal.accent.slice(1), show: findShowFont() || body };
  const pics = (o.pictures || []).filter((p) => exists(p)); if (!pics.length) throw new Error('Choose at least one picture.');
  const lines = String(o.script || '').split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 12);
  if (!lines.length) throw new Error('The script is empty. Write at least one line.');
  const work = path.join(o.dir, 'build'); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
  try {
    say('Preparing the pictures');
    const sizes = []; for (const p of pics) sizes.push(await probeSize(p));
    const brand = o.brand || {}; const bannerOn = o.banner !== false && !!(brand.companyName || brand.personName);
    const bannerPng = bannerOn ? await makeBanner(work, brand, fonts) : '';
    const srMod = design === 'showroom' ? require('./design-showroom') : null;
    const pal3 = makeComplementPalette(pal.accent); const logoW = async (f, hh) => { const sz = await probeSize(f).catch(() => null); return sz ? Math.round(sz.w * hh / sz.h) : 320; };
    const pal4 = makeDarkPalette(pal.accent); const sr = design === 'smart' ? require('./design-smart')({ ff, q, fonts, pal, pal3: pal4, logoWidth: logoW }) : design === 'infographic' ? require('./design-infographic')({ ff, q, fonts, pal, pal3, logoWidth: logoW }) : design === 'showroom' ? Object.assign(srMod({ ff, q, fonts, pal, logoWidth: async (f, hh) => { const sz = await probeSize(f).catch(() => null); return sz ? Math.round(sz.w * hh / sz.h) : 320; } }), { findNumber: srMod.findNumber }) : null; const srLogo = brand.logo && exists(brand.logo) ? brand.logo : ''; const srAssets = sr ? await sr.prepare(work, srLogo) : null;
    const srCtx = { work, assets: srAssets, bannerPng, brand, logo: brand.logo && exists(brand.logo) ? brand.logo : '' };
    if (sr && sr.setContext) sr.setContext({ lines, title: o.title });
    // 1. voice, one clip per line, so the text on screen is always in step with the voice
    const voices = [];
    if (o.voice !== false) for (let k = 0; k < lines.length; k++) { say(`Recording the voiceover (${k + 1} of ${lines.length})`); const f = path.join(work, `voice${k}.wav`); const d = await synthVoice(speakable(lines[k]), f); voices.push({ file: f, dur: d }); }
    // 2. plan the scenes
    const scenes = []; let start = 0;
    lines.forEach((text, k) => {
      const isEnd = k === lines.length - 1 && lines.length > 1 && /\bcomment\s+"?[A-Za-z0-9-]{2,14}"?/i.test(text); let dur = voices.length ? Math.max(isEnd ? 4.2 : 1.7, voices[k].dur + (isEnd ? 1.6 : 0.7)) : Math.min(5, Math.max(1.9, text.split(/\s+/).length * 0.42 + 0.9));
      if ((design === 'infographic' || design === 'smart') && !isEnd && k > 0) dur = Math.max(dur, sr.minDur({ index: k, text }));
      const pi = k % pics.length; const m = /\bcomment\s+"?([A-Za-z0-9-]{2,14})"?/i.exec(text);
      const cta = k === lines.length - 1 && lines.length > 1 && m ? { word: m[1].toUpperCase(), phone: brand.phone || '' } : null;
      const hText = cta ? (text.split(/[?]/)[0] + '?').replace(/^(.*)$/, (x) => (x.length > 40 ? 'Want the full details?' : x)) : text;
      scenes.push({ index: k, counts: design === 'showroom' && !(k === lines.length - 1 && m && lines.length > 1) && !!sr.findNumber(text), file: pics[pi], ...sizes[pi], headline: hText, text, voiceDur: voices.length ? voices[k].dur : 0, vehicle: o.title, cta, dur, start, last: k === lines.length - 1, banner: !!bannerPng, trust: (brand.trust || []).map((x) => String(x || '').trim()).filter(Boolean).concat(brand.trust && brand.trust.some((x) => String(x || '').trim()) ? [] : (o.trustFallback || [])).slice(0, 3) });
      start += dur;
    });
    const T = start; if (T > 88) throw new Error('The script is ' + Math.round(T) + ' seconds long. Reels can be at most 90 seconds. Remove some lines.');
    // 3. render the scenes
    const segs = [];
    let endAssets = null;
    for (const sc of scenes) {
      say(`Making scene ${sc.index + 1} of ${scenes.length}`);
      const out = path.join(work, `scene${sc.index}.mp4`); let args;
      if (sr) { const es = sc.cta ? await sr.endScene(sc, T, srCtx) : await sr.scene(sc, T, srCtx); args = [...es.inputs, '-filter_complex', es.filter]; }
      else if (sc.cta) {
        if (!endAssets) endAssets = await makeEndAssets(work, sc, brand, fonts);
        const es = endScene(sc, T, fonts, work, endAssets, brand);
        args = [...es.inputs, '-filter_complex', es.filter];
      } else {
        args = ['-loop', '1', '-framerate', String(FPS), '-t', sc.dur.toFixed(3), '-i', sc.file, '-framerate', '1', '-i', sc.file, ...(sc.banner ? ['-loop', '1', '-framerate', String(FPS), '-t', sc.dur.toFixed(3), '-i', bannerPng] : []), '-filter_complex', sceneFilter(sc, T, fonts, work)];
      }
      await ff([...args, '-map', '[v]', '-t', sc.dur.toFixed(3), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-g', '30', '-pix_fmt', 'yuv420p', out], { cwd: work });
      segs.push(out);
    }
    // 4. sound: voice clips placed on the scenes, a soft whoosh at every cut, optional music
    say('Mixing the sound');
    const whoosh = path.join(work, 'whoosh.wav');
    await ff(['-f', 'lavfi', '-i', 'anoisesrc=d=0.55:c=pink:r=44100:a=0.8', '-af', 'highpass=f=450,lowpass=f=6500,afade=t=in:st=0:d=0.22,afade=t=out:st=0.22:d=0.33,volume=0.6', '-ar', '44100', whoosh]);
    const inputs = []; const fa = []; let ai = 0; const mixIn = [];
    voices.forEach((v, k) => { inputs.push('-i', v.file); const ms = Math.round((scenes[k].start + 0.15) * 1000); fa.push(`[${ai}:a]aformat=sample_rates=44100:channel_layouts=mono,adelay=${ms}|${ms}[v${k}]`); mixIn.push(`[v${k}]`); ai++; });
    let voiceLabel = '';
    if (voices.length) { fa.push(`${mixIn.join('')}amix=inputs=${voices.length}:duration=longest:normalize=0,highpass=f=70,equalizer=f=140:t=q:w=1:g=2,equalizer=f=3500:t=q:w=1.2:g=2.5,acompressor=threshold=0.1:ratio=3:attack=5:release=60:makeup=2[voice]`); voiceLabel = '[voice]'; }
    const cuts = scenes.slice(1); const wl = [];
    if (cuts.length) { inputs.push('-i', whoosh); fa.push(`[${ai}:a]asplit=${cuts.length}${cuts.map((_, k) => `[ws${k}]`).join('')}`); cuts.forEach((sc, k) => { const ms = Math.max(0, Math.round((sc.start - 0.12) * 1000)); fa.push(`[ws${k}]volume=${voices.length ? 0.22 : 0.5},adelay=${ms}|${ms}[w${k}]`); wl.push(`[w${k}]`); }); ai++; }
    // counting numbers: a rising run of ticks while the number climbs (1.5 s, starting 0.45 s into the scene), then a soft ding
    const counters = scenes.filter((sc) => sc.counts || sc.countAt > 0);
    if (counters.length) {
      const ticks = path.join(work, 'ticks.wav'), ding = path.join(work, 'ding.wav');
      await ff(['-f', 'lavfi', '-i', "aevalsrc='(0.55*sin(2*PI*(520*t+420*t*t))+0.25*sin(2*PI*(1040*t+840*t*t)))*pow(abs(sin(PI*(16+9*t)*t)),3)':d=1.5:s=44100", '-af', 'afade=t=in:st=0:d=0.15,afade=t=out:st=1.35:d=0.15,volume=0.8', ticks]);
      await ff(['-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*1568*t)*exp(-5*t)+0.25*sin(2*PI*2349*t)*exp(-7*t)':d=0.7:s=44100", ding]);
      inputs.push('-i', ticks); const ti = ai++; inputs.push('-i', ding); const di = ai++;
      fa.push(`[${ti}:a]asplit=${counters.length}${counters.map((_, k) => `[ts${k}]`).join('')}`, `[${di}:a]asplit=${counters.length}${counters.map((_, k) => `[ds${k}]`).join('')}`);
      counters.forEach((sc, k) => { const c0 = sc.countAt > 0 ? sc.countAt : 0.45; const m1 = Math.round((sc.start + c0) * 1000), m2 = Math.round((sc.start + c0 + 1.5) * 1000); const vol = voices.length ? 0.32 : 0.6; fa.push(`[ts${k}]volume=${vol},adelay=${m1}|${m1}[tk${k}]`, `[ds${k}]volume=${voices.length ? 0.4 : 0.7},adelay=${m2}|${m2}[dg${k}]`); wl.push(`[tk${k}]`, `[dg${k}]`); });
    }
    if (design === 'infographic' || design === 'smart') {
      const typers = scenes.filter((sc) => !sc.cta);
      if (typers.length) {
        const click = path.join(work, 'typing.wav');
        await ff(['-f', 'lavfi', '-i', "aevalsrc='0.7*sin(2*PI*2984*t)*exp(-110*mod(t,0.0417))+0.25*sin(2*PI*1500*t)*exp(-140*mod(t,0.0417))':d=0.55:s=44100", '-af', 'afade=t=out:st=0.4:d=0.15', click]);
        inputs.push('-i', click); const ci = ai++; fa.push(`[${ci}:a]asplit=${typers.length}${typers.map((_, k) => `[ty${k}]`).join('')}`);
        typers.forEach((sc, k) => { const ms = Math.round((sc.start + 0.12) * 1000); fa.push(`[ty${k}]volume=${voices.length ? 0.16 : 0.3},adelay=${ms}|${ms}[tc${k}]`); wl.push(`[tc${k}]`); });
      }
    }
    const music = o.musicFile && exists(o.musicFile) ? o.musicFile : '';
    let musicLabel = '';
    if (music) { inputs.push('-stream_loop', '-1', '-i', music); fa.push(`[${ai}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${voices.length ? 0.1 : 0.45},afade=t=in:st=0:d=1.2[music]`); musicLabel = '[music]'; ai++; }
    const parts = [voiceLabel, ...wl, musicLabel].filter(Boolean);
    inputs.push('-f', 'lavfi', '-t', T.toFixed(2), '-i', 'anullsrc=r=44100:cl=stereo'); parts.push(`[${ai}:a]`);
    fa.push(`${parts.join('')}amix=inputs=${parts.length}:duration=first:normalize=0,aformat=channel_layouts=stereo,${parts.length > 1 ? 'loudnorm=I=-14:TP=-1.5:LRA=9,' : ''}afade=t=out:st=${Math.max(0, T - 0.6).toFixed(2)}:d=0.6[aout]`);
    const audio = path.join(work, 'audio.m4a');
    await ff([...inputs, '-filter_complex', fa.join(';'), '-map', '[aout]', '-t', T.toFixed(3), '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', audio], { cwd: work });
    // 5. join
    say('Joining the scenes');
    fs.writeFileSync(path.join(work, 'list.txt'), segs.map((f) => `file '${path.basename(f)}'`).join('\n'));
    const final = path.join(o.dir, 'video.mp4');
    await ff(['-f', 'concat', '-safe', '0', '-i', path.join(work, 'list.txt'), '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', final], { cwd: work, timeoutMs: 300000 });
    const duration = await probeDuration(final);
    return { file: 'video.mp4', duration, size: fs.statSync(final).size, scenes: scenes.length, hasVoice: voices.length > 0 };
  } finally { if (!process.env.VM_KEEP) fs.rmSync(work, { recursive: true, force: true }); }
}

module.exports = { DESIGNS, buildVideo, toolsStatus, synthVoice, probeDuration, findFont, speakable };

// Small vector pictures for video design 3 (written as SVG, drawn to PNG by FFmpeg). No text inside: letters are added by FFmpeg.
const hexA = (h, a) => { const n = parseInt(String(h).replace('#', ''), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const f1 = (n) => n.toFixed(1);

// Gauge dial (half circle, red start zone, light track). The needle is a separate picture that FFmpeg turns.
function gauge(w, h, c) {
  const cx = w / 2, cy = h - 34, r = Math.min(w / 2 - 36, h - 70); const pt = (deg, rad) => [cx + rad * Math.cos(Math.PI * deg / 180), cy - rad * Math.sin(Math.PI * deg / 180)];
  const arc = (a0, a1, rad, color, sw) => { const [x0, y0] = pt(a0, rad), [x1, y1] = pt(a1, rad); return `<path d="M${f1(x0)} ${f1(y0)} A${rad} ${rad} 0 0 1 ${f1(x1)} ${f1(y1)}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/>`; };
  let ticks = ''; for (let a = 180; a >= 0; a -= 30) { const [x0, y0] = pt(a, r + 22), [x1, y1] = pt(a, r + 34); ticks += `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" stroke="${hexA(c.dark, 0.35)}" stroke-width="4" stroke-linecap="round"/>`; }
  return svg(w, h, `${arc(180, 0, r, hexA(c.dark, 0.14), 26)}${arc(180, 150, r, '#E2453C', 26)}${arc(60, 0, r, hexA(c.accent, 0.9), 26)}${ticks}`);
}
function needle(size, c) { const m = size / 2, len = size / 2 - 30; return svg(size, size, `<polygon points="${m - len},${m} ${m},${m - 7} ${m},${m + 7}" fill="${c.dark}"/><circle cx="${m}" cy="${m}" r="15" fill="${c.dark}"/><circle cx="${m}" cy="${m}" r="6" fill="#fff"/>`); }
// Battery outline + a separate filled body (revealed left to right by FFmpeg).
function battery(w, h, c) { const sw = 8; return svg(w, h, `<rect x="${sw / 2}" y="${sw / 2}" width="${w - 22 - sw}" height="${h - sw}" rx="14" fill="none" stroke="#fff" stroke-width="${sw}"/><rect x="${w - 18}" y="${h * 0.3}" width="14" height="${h * 0.4}" rx="5" fill="#fff"/>`); }
function batteryFill(w, h) { const pad = 16; return svg(w, h, `<rect x="${pad}" y="${pad}" width="${w - 22 - 2 * pad}" height="${h - 2 * pad}" rx="7" fill="#fff"/>`); }
// Battery pack seen from the side: a grid of cells, outline and filled version.
function pack(w, h, cols, rows, filled, c) {
  const cw = 108, ch = 70, gx = 12, gy = 12; let s = '';
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) s += `<rect x="${k * (cw + gx)}" y="${r * (ch + gy)}" width="${cw}" height="${ch}" rx="7" fill="${filled ? '#fff' : hexA('#ffffff', 0.18)}" ${filled ? '' : `stroke="${hexA('#ffffff', 0.55)}" stroke-width="3"`}/>`;
  return svg(w, h, `<g transform="matrix(1,0,-0.52,0.62,${f1(0.52 * (rows * (ch + gy)) + 24)},16)">${s}</g>`);
}
function shield(w, h, c) { return svg(w, h, `<path d="M${w / 2} 12 L${w - 18} ${h * 0.2} V${h * 0.5} C${w - 18} ${h * 0.78} ${w * 0.78} ${h * 0.9} ${w / 2} ${h - 12} C${w * 0.22} ${h * 0.9} 18 ${h * 0.78} 18 ${h * 0.5} V${h * 0.2} Z" fill="#fff" stroke="${hexA('#ffffff', 0.5)}" stroke-width="8"/><polyline points="${w * 0.28},${h * 0.5} ${w * 0.45},${h * 0.66} ${w * 0.74},${h * 0.34}" fill="none" stroke="${c.dark}" stroke-width="${w * 0.1}" stroke-linecap="round" stroke-linejoin="round"/>`); }
function gearPath(cx, cy, r, teeth) {
  const pts = []; const step = (2 * Math.PI) / teeth; const th = r * 0.2;
  for (let i = 0; i < teeth; i++) { const a = i * step; const q = [[-0.28, r - th * 0.1], [-0.18, r + th], [0.18, r + th], [0.28, r - th * 0.1]]; for (const [da, rr] of q) pts.push([cx + rr * Math.cos(a + da * step * 1.6), cy + rr * Math.sin(a + da * step * 1.6)]); }
  return pts.map((p, i) => `${i ? 'L' : 'M'}${f1(p[0])} ${f1(p[1])}`).join(' ') + ' Z';
}
function gear(size, teeth, fill, hole) { const m = size / 2, r = size / 2 - 26; return svg(size, size, `<path d="${gearPath(m, m, r, teeth)}" fill="${fill}" fill-rule="evenodd"/><circle cx="${m}" cy="${m}" r="${r * 0.38}" fill="${hole}"/><circle cx="${m}" cy="${m}" r="${r * 0.14}" fill="${fill}"/>`); }
function tile(size) { return svg(size, size, `<rect x="6" y="6" width="${size - 12}" height="${size - 12}" rx="${size * 0.18}" fill="#fff"/>`); }
function ruler(w, c) { let t = ''; for (let x = 0, k = 0; x <= w - 8; x += 48, k++) t += `<line x1="${x + 4}" y1="38" x2="${x + 4}" y2="${k % 5 === 0 ? 8 : 20}" stroke="${hexA('#ffffff', 0.85)}" stroke-width="4" stroke-linecap="round"/>`; return svg(w, 52, `${t}<line x1="4" y1="40" x2="${w - 4}" y2="40" stroke="${hexA('#ffffff', 0.85)}" stroke-width="5" stroke-linecap="round"/>`); }
function rulerFill(w) { return svg(w, 52, `<line x1="4" y1="40" x2="${w - 4}" y2="40" stroke="#fff" stroke-width="12" stroke-linecap="round"/>`); }
// Small flat icons: a fuel pump, a snowflake and a bolt, used as decoration on cards.
function bolt(size, color) { return svg(size, size, `<polygon points="${size * 0.58},4 ${size * 0.18},${size * 0.56} ${size * 0.46},${size * 0.56} ${size * 0.4},${size - 4} ${size * 0.82},${size * 0.4} ${size * 0.54},${size * 0.4}" fill="${color}"/>`); }
module.exports = { gearPath, gauge, needle, battery, batteryFill, pack, shield, gear, tile, ruler, rulerFill, bolt, hexA };

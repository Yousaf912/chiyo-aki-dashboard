// Picks the brand colour from the uploaded logo and builds the colour set that the video designs use.
const { execFileSync } = require('node:child_process');

const DEFAULT_ACCENT = '#F26A21';
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
const unhex = (h) => { const n = parseInt(String(h).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
function toHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  return [h, s, l];
}
function fromHsl(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360; const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  if (s === 0) return [l * 255, l * 255, l * 255]; const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
}
// Most common strong colour of the logo (ignores white, grey, black and transparent parts). Returns '#RRGGBB' or ''.
function accentFromLogo(file) {
  try {
    const buf = execFileSync(process.env.FFMPEG_BIN || 'ffmpeg', ['-v', 'error', '-i', file, '-vf', 'scale=64:64:force_original_aspect_ratio=decrease,format=rgba', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 20, timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] });
    const B = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
    for (let i = 0; i + 3 < buf.length; i += 4) {
      const a = buf[i + 3]; if (a < 140) continue; const [h, s, l] = toHsl(buf[i], buf[i + 1], buf[i + 2]);
      if (s < 0.4 || l < 0.2 || l > 0.82) continue; const w = s * (1 - Math.abs(l - 0.5)); const k = B[Math.floor(h / 15) % 24]; k.w += w; k.r += buf[i] * w; k.g += buf[i + 1] * w; k.b += buf[i + 2] * w;
    }
    const best = B.reduce((m, k) => (k.w > m.w ? k : m), B[0]); if (best.w < 4) return '';
    return hex(best.r / best.w, best.g / best.w, best.b / best.w);
  } catch { return ''; }
}
// Colour set: accent (as in the logo), base/light/edge for the background, dark for text on white labels.
function makePalette(accent) {
  const a = /^#[0-9a-f]{6}$/i.test(accent || '') ? accent.toUpperCase() : DEFAULT_ACCENT;
  let [h, s, l] = toHsl(...unhex(a)); s = Math.max(0.55, Math.min(0.9, s));
  const bl = Math.min(0.46, Math.max(0.34, l)); // white text must stay readable
  return { accent: a, base: hex(...fromHsl(h, s, bl)), light: hex(...fromHsl(h, Math.min(1, s), Math.min(0.62, bl + 0.14))), edge: hex(...fromHsl(h, s, Math.max(0.16, bl - 0.17))), dark: hex(...fromHsl(h, Math.min(0.75, s), 0.17)) };
}
// Colours for a background in the opposite hue of the brand colour (design 3). The brand colour itself is kept for the accent bars.
function makeComplementPalette(accent) {
  const a = /^#[0-9a-f]{6}$/i.test(accent || '') ? accent.toUpperCase() : DEFAULT_ACCENT; const [h, s0] = toHsl(...unhex(a)); const s = Math.max(0.5, Math.min(0.8, s0)); const hh = h + 180;
  return { accent: a, base: hex(...fromHsl(hh, s, 0.36)), light: hex(...fromHsl(hh, s, 0.5)), edge: hex(...fromHsl(hh, Math.min(0.85, s + 0.05), 0.2)), dark: hex(...fromHsl(hh, 0.6, 0.15)) };
}
// Dark studio colours (design 4): near-black with a hint of the brand hue, so white icons and the brand colour glow.
function makeDarkPalette(accent) {
  const a = /^#[0-9a-f]{6}$/i.test(accent || '') ? accent.toUpperCase() : DEFAULT_ACCENT; const [h] = toHsl(...unhex(a));
  return { accent: a, base: hex(...fromHsl(h, 0.3, 0.12)), light: hex(...fromHsl(h, 0.3, 0.22)), edge: hex(...fromHsl(h, 0.3, 0.06)), dark: hex(...fromHsl(h, 0.35, 0.09)) };
}
module.exports = { accentFromLogo, makePalette, makeComplementPalette, makeDarkPalette, DEFAULT_ACCENT };

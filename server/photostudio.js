// "Photo studio" client: sends one of YOUR pictures to the free studio service (Docker container "photo-studio") and
// gets back a professional version: light and colour fixed, your logo on the number plate, and optionally the car
// on a studio background. If the container is not running, a basic light/colour fix is done with FFmpeg instead.
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const config = require('./config');

const SCENES = ['grey', 'sky', 'beige', 'mint', 'lavender', 'peach', 'graphite', 'navy', 'wine', 'forest'];
const STYLES = ['auto', 'clean', 'white', 'dark', 'brand', ...SCENES];
const RATIOS = ['keep', '4:5', '16:9', '1:1'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 0));

// Checks what the person asked for and returns safe options
function cleanOptions(b) {
  const o = {
    style: STYLES.includes(b && b.style) ? b.style : 'auto',
    ratio: RATIOS.includes(b && b.ratio) ? b.ratio : '4:5',
    plate: b && b.plate === 'none' ? 'none' : 'auto',
    watermark: !!(b && b.watermark),
    glass: !(b && b.glass === false),
  };
  if (o.style === 'clean' && !(b && RATIOS.includes(b.ratio))) o.ratio = 'keep';
  const x = b && b.box;
  if (x && typeof x === 'object' && o.plate !== 'none') {
    o.box = { cx: clamp(x.cx, 0.01, 0.99), cy: clamp(x.cy, 0.01, 0.99), w: clamp(x.w, 0.02, 0.7), h: clamp(x.h, 0.01, 0.4), angle: clamp(x.angle, -45, 45) };
  }
  return o;
}

class PhotoStudio {
  constructor(url) { this.url = String(url || config.studioUrl).replace(/\/+$/, ''); }

  async health() {
    try {
      const r = await fetch(this.url + '/health', { signal: AbortSignal.timeout(4000) });
      const d = await r.json();
      return { running: r.ok && d.ok === true, rembg: d.rembg === true };
    } catch { return { running: false, rembg: false }; }
  }

  // image / logo: Buffers. Returns { buffer, info }
  async process(image, logo, options) {
    let r;
    try {
      r = await fetch(this.url + '/process', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image: image.toString('base64'), logo: logo ? logo.toString('base64') : undefined, options }),
        signal: AbortSignal.timeout(180000),
      });
    } catch (e) {
      const err = new Error(e.name === 'TimeoutError' ? 'The photo studio took too long. The first picture can take a minute while it starts; try again.' : 'The photo studio is not running.');
      err.unreachable = e.name !== 'TimeoutError'; throw err;
    }
    let d = null; try { d = await r.json(); } catch { /* not json */ }
    if (!r.ok || !d || d.ok !== true) throw new Error((d && d.error) || 'The photo studio answered HTTP ' + r.status + '.');
    return { buffer: Buffer.from(d.image, 'base64'), info: d.info || {} };
  }

  // Poster: the studio picture of the car + texts, drawn by the studio container. spec / icons were checked by poster.js
  async poster(image, logo, options, spec, icons, background, design) {
    let r;
    try {
      r = await fetch(this.url + '/poster', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image: image.toString('base64'), logo: logo ? logo.toString('base64') : undefined, options, spec, icons: icons.map((b) => (b ? b.toString('base64') : '')), background: background ? background.toString('base64') : undefined, design: design || undefined }),
        signal: AbortSignal.timeout(180000),
      });
    } catch (e) {
      const err = new Error(e.name === 'TimeoutError' ? 'The photo studio took too long. Try again.' : 'The photo studio is not running. Start it with "docker compose up -d --build" and try again.');
      err.unreachable = e.name !== 'TimeoutError'; throw err;
    }
    let d = null; try { d = await r.json(); } catch { /* not json */ }
    if (r.status === 404) throw new Error('The photo studio is an older version. Rebuild it with "docker compose up -d --build".');
    if (!r.ok || !d || d.ok !== true) throw new Error((d && d.error) || 'The photo studio answered HTTP ' + r.status + '.');
    return { buffer: Buffer.from(d.image, 'base64'), info: d.info || {} };
  }

  // Without the studio container: brightness, colour and sharpness fix with FFmpeg (no cut-out, no plate logo)
  basic(file, out, ratio) {
    const shape = { '4:5': [1600, 2000], '16:9': [1920, 1080], '1:1': [1600, 1600] }[ratio];
    const fit = shape ? `,scale=${shape[0]}:${shape[1]}:force_original_aspect_ratio=increase,crop=${shape[0]}:${shape[1]}` : '';
    const vf = `normalize=smoothing=20:strength=0.6,eq=contrast=1.05:saturation=1.12,unsharp=5:5:0.8:5:5:0.0${fit}`;
    return new Promise((resolve, reject) => {
      execFile(process.env.FFMPEG_BIN || 'ffmpeg', ['-y', '-v', 'error', '-i', file, '-vf', vf, '-q:v', '2', '-frames:v', '1', out], { timeout: 60000 }, (err) => {
        if (err) return reject(new Error('The basic picture fix failed. ' + String(err.message).slice(0, 120)));
        try { resolve(fs.readFileSync(out)); } catch (e) { reject(e); }
      });
    });
  }
}

module.exports = { PhotoStudio, cleanOptions, STYLES, RATIOS, SCENES };

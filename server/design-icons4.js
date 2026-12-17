// The animated icon library of video design 4. Every icon is a small stack of layers drawn in a 400 x 400 box.
// A layer is a picture with a move: turning, swinging, bobbing, pulsing, filling or blinking (blinking layers make frame-by-frame loops).
// FFmpeg draws each layer to PNG (SVG) and animates it (see design-smart.js). No letters inside the icons.
const { gearPath } = require('./design-icons');

const WH = '#FFFFFF', DIM = 'rgba(255,255,255,0.42)', FAINT = 'rgba(255,255,255,0.13)';
const f1 = (n) => n.toFixed(1);
const st = (c, w = 14) => `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const L = (x, y, w, h, body, anim) => ({ x, y, w, h, body, anim: anim || { t: 'static' } });
const full = (body, anim) => L(0, 0, 400, 400, body, anim);
const pt = (cx, cy, r, deg) => [cx + r * Math.cos(Math.PI * deg / 180), cy + r * Math.sin(Math.PI * deg / 180)];
const arc = (cx, cy, r, a0, a1, color, w = 14) => { const [x0, y0] = pt(cx, cy, r, a0), [x1, y1] = pt(cx, cy, r, a1); return `<path d="M${f1(x0)} ${f1(y0)} A${r} ${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} 1 ${f1(x1)} ${f1(y1)}" ${st(color, w)}/>`; };
const bolt = (x, y, s, color) => `<polygon points="${x + s * 0.58},${y} ${x + s * 0.12},${y + s * 0.62} ${x + s * 0.44},${y + s * 0.62} ${x + s * 0.36},${y + s * 1.1} ${x + s * 0.9},${y + s * 0.4} ${x + s * 0.56},${y + s * 0.4}" fill="${color}" stroke="${color}" stroke-width="6" stroke-linejoin="round"/>`;
// n frames that take turns (each is shown for 1/n of the loop)
const cycle = (frames, per = 1.2) => frames.map((f, i) => ({ ...f, anim: { t: 'blink', per, on: 1 / frames.length, at: i * per / frames.length } }));
const gearBody = (size, teeth, fill, hole) => { const m = size / 2, r = size * 0.4; return `<path d="${gearPath(m, m, r, teeth)}" fill="${fill}"/><circle cx="${m}" cy="${m}" r="${r * 0.4}" fill="${hole}"/><circle cx="${m}" cy="${m}" r="${r * 0.14}" fill="${fill}"/>`; };
const carBody = (acc, dy = 0) => `<g transform="translate(0 ${dy})"><path d="M26 250 L34 196 Q50 168 112 158 L160 112 Q180 96 226 96 L292 100 Q336 110 358 170 L376 200 L380 250 Z" fill="${FAINT}" ${st(WH, 13).replace('fill="none" ', '')}/><path d="M176 118 L222 114 L222 160 L134 160 Z M240 114 L290 118 L322 160 L240 160 Z" fill="${DIM}"/><circle cx="116" cy="258" r="42" fill="#0e1218" stroke="${WH}" stroke-width="13"/><circle cx="116" cy="258" r="14" fill="${acc}"/><circle cx="302" cy="258" r="42" fill="#0e1218" stroke="${WH}" stroke-width="13"/><circle cx="302" cy="258" r="14" fill="${acc}"/></g>`;
const waveLine = (x, y0, y1, ph, color, w = 9) => { let d = ''; for (let y = y0; y <= y1; y += 6) d += `${y === y0 ? 'M' : 'L'}${f1(x + 11 * Math.sin((y + ph) / 13))} ${y} `; return `<path d="${d}" ${st(color, w)}/>`; };

const ICONS = {
  engine: (c) => [
    full(`<rect x="60" y="64" width="280" height="38" rx="13" fill="${WH}"/><rect x="48" y="114" width="304" height="244" rx="30" ${st(WH)}/><rect x="80" y="142" width="112" height="130" rx="14" ${st(DIM, 8)}/><rect x="208" y="142" width="112" height="130" rx="14" ${st(DIM, 8)}/><circle cx="200" cy="322" r="24" fill="${WH}"/><circle cx="200" cy="322" r="9" fill="${c.acc}"/>`),
    L(88, 150, 96, 110, `<rect x="2" y="0" width="92" height="44" rx="10" fill="${c.acc}"/><rect x="41" y="44" width="14" height="66" rx="5" fill="${WH}"/>`, { t: 'bob', ay: 30, sp: 8, ph: 0 }),
    L(216, 150, 96, 110, `<rect x="2" y="0" width="92" height="44" rx="10" fill="${c.acc}"/><rect x="41" y="44" width="14" height="66" rx="5" fill="${WH}"/>`, { t: 'bob', ay: 30, sp: 8, ph: Math.PI }),
  ],
  turbo: (c) => [
    full(`<circle cx="200" cy="200" r="160" ${st(WH)}/><circle cx="200" cy="200" r="122" ${st(DIM, 6)}/><rect x="338" y="150" width="54" height="100" rx="14" ${st(WH, 12)}/>`),
    L(80, 80, 240, 240, Array.from({ length: 8 }, (_, k) => `<path transform="rotate(${k * 45} 120 120)" d="M120 120 L120 22 Q166 34 150 104 Z" fill="${WH}"/>`).join('') + `<circle cx="120" cy="120" r="20" fill="${c.acc}"/>`, { t: 'rot', sp: 10 }),
  ],
  motor: (c) => [
    full(`<circle cx="200" cy="200" r="160" ${st(WH)}/>` + Array.from({ length: 8 }, (_, k) => `<rect transform="rotate(${k * 45} 200 200)" x="184" y="50" width="32" height="46" rx="9" fill="${c.acc}"/>`).join('')),
    L(100, 100, 200, 200, `<circle cx="100" cy="100" r="86" ${st(WH, 12)}/>` + [0, 1, 2].map((k) => `<line transform="rotate(${k * 120} 100 100)" x1="100" y1="100" x2="100" y2="26" ${st(DIM, 10)}/>`).join(''), { t: 'rot', sp: 5 }),
    L(150, 135, 100, 140, bolt(8, 4, 120, WH), { t: 'pulse', amp: 0.12, sp: 6 }),
  ],
  hybrid: (c) => [
    L(6, 105, 200, 200, gearBody(200, 12, WH, '#0e1218'), { t: 'rot', sp: 2 }),
    full(`<line x1="226" y1="200" x2="262" y2="200" ${st(DIM, 12)}/><line x1="244" y1="182" x2="244" y2="218" ${st(DIM, 12)}/>`),
    L(278, 120, 100, 160, bolt(10, 10, 110, c.acc), { t: 'pulse', amp: 0.14, sp: 6 }),
  ],
  phev: (c) => [
    L(0, 120, 150, 150, gearBody(150, 12, WH, '#0e1218'), { t: 'rot', sp: 2 }),
    L(160, 125, 90, 150, bolt(4, 6, 110, c.acc), { t: 'pulse', amp: 0.14, sp: 6 }),
    L(262, 90, 130, 240, `<rect x="22" y="64" width="86" height="74" rx="16" fill="${WH}"/><rect x="40" y="22" width="14" height="46" rx="5" fill="${WH}"/><rect x="76" y="22" width="14" height="46" rx="5" fill="${WH}"/><path d="M65 138 V200 Q65 226 90 226 H120" ${st(WH, 14)}/>`),
  ],
  battery: (c) => [
    full(`<rect x="36" y="116" width="304" height="168" rx="28" ${st(WH)}/><rect x="346" y="170" width="26" height="60" rx="9" fill="${WH}"/>`),
    L(58, 138, 260, 124, `<rect x="0" y="0" width="260" height="124" rx="12" fill="${c.acc}"/>`, { t: 'fill', dir: 'x', per: 2.4 }),
    L(150, 140, 100, 120, bolt(10, 4, 100, WH), { t: 'pulse', amp: 0.1, sp: 6 }),
  ],
  charging: (c) => [
    full(`<rect x="146" y="40" width="108" height="96" rx="18" fill="${WH}"/><rect x="170" y="4" width="16" height="42" rx="5" fill="${WH}"/><rect x="214" y="4" width="16" height="42" rx="5" fill="${WH}"/><path d="M200 136 V206" ${st(WH, 16)}/><rect x="96" y="226" width="214" height="124" rx="22" ${st(WH, 13)}/><rect x="316" y="266" width="20" height="44" rx="7" fill="${WH}"/>`),
    L(112, 242, 182, 92, `<rect width="182" height="92" rx="8" fill="${c.acc}"/>`, { t: 'fill', dir: 'x', per: 2.2 }),
    ...cycle([L(30, 90, 70, 110, bolt(6, 4, 90, c.acc)), L(300, 90, 70, 110, bolt(6, 4, 90, c.acc))], 1.0),
  ],
  fuel: (c) => [
    full(`<rect x="66" y="46" width="176" height="292" rx="24" ${st(WH)}/><rect x="94" y="78" width="120" height="96" rx="10" ${st(DIM, 8)}/><rect x="46" y="338" width="216" height="26" rx="11" fill="${WH}"/><path d="M242 130 H286 Q322 130 322 166 V250" ${st(WH)}/><rect x="300" y="250" width="44" height="50" rx="9" fill="${WH}"/>`),
    L(100, 84, 108, 84, `<rect width="108" height="84" rx="6" fill="${c.acc}"/>`, { t: 'fill', dir: 'y', per: 2.6 }),
    L(302, 296, 40, 64, `<path d="M20 0 C36 24 40 36 40 44 A20 20 0 1 1 0 44 C0 36 4 24 20 0Z" fill="${c.acc}"/>`, { t: 'bob', ay: 22, sp: 5, ph: 0, y1: 1 }),
  ],
  road: (c) => [
    full(`<path d="M165 40 H235 L384 372 H16 Z" fill="${FAINT}" ${st(WH, 12).replace('fill="none" ', '')}/>`),
    ...cycle([0, 1 / 3, 2 / 3].map((ph) => full(Array.from({ length: 5 }, (_, k) => { const u = (k + ph) / 5; const y = 70 + 290 * Math.pow(u, 1.5), w = 4 + 16 * u, len = 8 + 60 * u; return `<rect x="${f1(200 - w / 2)}" y="${f1(y)}" width="${f1(w)}" height="${f1(len)}" rx="2" fill="${WH}"/>`; }).join(''))), 0.75),
    L(164, 2, 72, 92, `<path d="M36 0 C60 0 72 18 72 36 C72 62 36 92 36 92 C36 92 0 62 0 36 C0 18 12 0 36 0Z" fill="${c.acc}"/><circle cx="36" cy="34" r="12" fill="#fff"/>`, { t: 'bob', ay: 8, sp: 4, ph: 0 }),
  ],
  gauge: (c) => [
    full(`${arc(200, 262, 150, 180, 360, DIM, 22)}${arc(200, 262, 150, 180, 292, c.acc, 22)}` + [180, 210, 240, 270, 300, 330, 360].map((a) => { const [x0, y0] = pt(200, 262, 176, a), [x1, y1] = pt(200, 262, 190, a); return `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" ${st(DIM, 6)}/>`; }).join('') + `<rect x="104" y="316" width="192" height="30" rx="14" ${st(DIM, 6)}/>`),
    L(70, 132, 260, 260, `<polygon points="130,130 28,121 28,139" fill="${WH}" stroke="${WH}" stroke-width="8" stroke-linejoin="round"/><circle cx="130" cy="130" r="20" fill="${WH}"/><circle cx="130" cy="130" r="8" fill="${c.acc}"/>`, { t: 'swing', base: 0.62, amp: 0.3, sp: 2.3 }),
  ],
  power: (c) => [...ICONS.gauge(c), L(170, 296, 60, 80, bolt(4, 2, 70, c.acc), { t: 'pulse', amp: 0.14, sp: 6 })],
  torque: (c) => [
    L(20, 20, 360, 360, [[24, 150], [204, 330]].map(([a0, a1]) => { const [ex, ey] = pt(180, 180, 160, a1); const tx = -Math.sin(Math.PI * a1 / 180), ty = Math.cos(Math.PI * a1 / 180), nx = Math.cos(Math.PI * a1 / 180), ny = Math.sin(Math.PI * a1 / 180); return `${arc(180, 180, 160, a0, a1, c.acc, 16)}<polygon points="${f1(ex + tx * 34)},${f1(ey + ty * 34)} ${f1(ex + nx * 24)},${f1(ey + ny * 24)} ${f1(ex - nx * 24)},${f1(ey - ny * 24)}" fill="${c.acc}"/>`; }).join(''), { t: 'rot', sp: -1.6 }),
    L(105, 105, 190, 190, gearBody(190, 10, WH, '#0e1218'), { t: 'rot', sp: 1.4 }),
  ],
  regen: (c) => [...ICONS.torque(c).slice(0, 1), L(150, 140, 100, 130, bolt(8, 4, 110, WH), { t: 'pulse', amp: 0.14, sp: 6 })],
  transmission: (c) => [
    L(10, 100, 230, 230, gearBody(230, 14, WH, '#0e1218'), { t: 'rot', sp: 1.2 }),
    L(190, 60, 170, 170, gearBody(170, 10, c.acc, '#0e1218'), { t: 'rot', sp: -1.68 }),
  ],
  awd: (c) => cycle([0, 14].map((off) => full(`<rect x="130" y="40" width="140" height="320" rx="62" fill="${FAINT}" ${st(WH, 12).replace('fill="none" ', '')}/><path d="M152 120 H248 L238 170 H162 Z" fill="${DIM}"/>` + [[84, 64], [276, 64], [84, 252], [276, 252]].map(([x, y]) => `<rect x="${x}" y="${y}" width="40" height="84" rx="12" fill="${WH}"/>${[0, 1, 2, 3].map((k) => `<line x1="${x}" y1="${y + 8 + ((k * 21 + off) % 84)}" x2="${x + 40}" y2="${y + 8 + ((k * 21 + off) % 84)}" stroke="#555" stroke-width="5"/>`).join('')}`).join('') + [[104, 106], [296, 106], [104, 294], [296, 294]].map(([x, y]) => `<line x1="200" y1="200" x2="${(200 + x) / 2}" y2="${(200 + y) / 2}" ${st(c.acc, 9)}/>`).join(''))), 0.5),
  snow: (c) => [full(Array.from({ length: 6 }, (_, k) => `<g transform="rotate(${k * 60} 200 200)"><line x1="200" y1="200" x2="200" y2="40" ${st(WH, 12)}/><line x1="200" y1="96" x2="168" y2="62" ${st(WH, 12)}/><line x1="200" y1="96" x2="232" y2="62" ${st(WH, 12)}/><line x1="200" y1="150" x2="176" y2="126" ${st(WH, 12)}/><line x1="200" y1="150" x2="224" y2="126" ${st(WH, 12)}/></g>`).join('') + `<circle cx="200" cy="200" r="22" fill="${c.acc}"/>`, { t: 'rot', sp: 0.7 })],
  modes: (c) => cycle([0, 1, 2].map((a) => full([[190, 240], [250, 290], [300, 350]].map(([a0, a1], k) => arc(200, 230, 146, a0, a1, k === a ? c.acc : DIM, 26)).join('') + `<circle cx="200" cy="230" r="38" fill="${WH}"/><line x1="200" y1="230" x2="${f1(pt(200, 230, 100, [215, 270, 325][a])[0])}" y2="${f1(pt(200, 230, 100, [215, 270, 325][a])[1])}" ${st(WH, 12)}/>`)), 1.5),
  brake: (c) => [
    L(20, 20, 360, 360, `<circle cx="180" cy="180" r="160" fill="${FAINT}" ${st(WH, 12).replace('fill="none" ', '')}/>` + Array.from({ length: 10 }, (_, k) => { const [x, y] = pt(180, 180, 112, k * 36); return `<circle cx="${f1(x)}" cy="${f1(y)}" r="11" fill="${WH}"/>`; }).join('') + `<circle cx="180" cy="180" r="52" ${st(WH, 10)}/><circle cx="180" cy="180" r="14" fill="${WH}"/>`, { t: 'rot', sp: 6 }),
    full(arc(200, 200, 176, -40, 40, c.acc, 46)),
  ],
  shield: (c) => [full(`<path d="M200 22 L352 80 V200 C352 292 282 342 200 382 C118 342 48 292 48 200 V80 Z" fill="${FAINT}" ${st(WH, 14).replace('fill="none" ', '')}/><polyline points="128,206 184,264 276,148" ${st(c.acc, 28)}/>`, { t: 'pulse', amp: 0.05, sp: 5 })],
  airbag: (c) => [
    L(100, 48, 200, 200, `<circle cx="100" cy="100" r="100" fill="${c.acc}" fill-opacity="0.88"/>`, { t: 'pulse', amp: 0.2, sp: 5 }),
    full(`<circle cx="200" cy="276" r="112" ${st(WH, 16)}/><circle cx="200" cy="276" r="34" fill="${WH}"/><line x1="92" y1="276" x2="166" y2="276" ${st(WH, 16)}/><line x1="234" y1="276" x2="308" y2="276" ${st(WH, 16)}/><line x1="200" y1="310" x2="200" y2="386" ${st(WH, 16)}/>`),
  ],
  camera: (c) => [
    full(`<rect x="32" y="130" width="196" height="144" rx="30" ${st(WH)}/><rect x="70" y="104" width="64" height="32" rx="9" fill="${WH}"/><circle cx="130" cy="202" r="46" ${st(WH, 12)}/><circle cx="130" cy="202" r="18" fill="${c.acc}"/>`),
    ...cycle([[], [90], [90, 140], [90, 140, 190]].map((rs) => full(rs.map((r) => arc(250, 202, r * 0.9, -48, 48, c.acc, 14)).join(''))), 1.2),
  ],
  lights: (c) => [
    full(`<path d="M64 108 H156 C206 108 222 150 222 200 C222 250 206 292 156 292 H64 Q32 292 32 262 V138 Q32 108 64 108Z" fill="${FAINT}" ${st(WH, 14).replace('fill="none" ', '')}/><circle cx="112" cy="200" r="42" fill="${c.acc}"/>`),
    ...cycle([70, 120].map((len) => full([-34, -17, 0, 17, 34].map((a) => { const [x0, y0] = pt(250, 200, 8, a), [x1, y1] = pt(250, 200, len + 40, a); return `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" ${st(c.acc, 13)}/>`; }).join(''))), 0.7),
  ],
  screen: (c) => [
    full(`<rect x="30" y="64" width="340" height="226" rx="26" ${st(WH)}/><path d="M150 290 L134 344 H266 L250 290" ${st(WH)}/>`),
    L(62, 100, 200, 100, `<rect x="0" y="0" width="180" height="22" rx="9" fill="${WH}"/><rect x="0" y="38" width="200" height="22" rx="9" fill="${DIM}"/><rect x="0" y="76" width="130" height="22" rx="9" fill="${WH}"/>`, { t: 'fill', dir: 'x', per: 2.6 }),
    L(262, 196, 72, 72, `<circle cx="36" cy="36" r="26" fill="${c.acc}"/>`, { t: 'pulse', amp: 0.18, sp: 5 }),
  ],
  wifi: (c) => [
    full(`<circle cx="200" cy="318" r="22" fill="${c.acc}"/>`),
    ...cycle([[], [86], [86, 150], [86, 150, 214]].map((rs) => full(rs.map((r) => arc(200, 318, r, 228, 312, WH, 18)).join(''))), 1.3),
  ],
  wireless: (c) => [
    full(`<rect x="128" y="40" width="144" height="250" rx="30" ${st(WH, 13)}/><rect x="86" y="326" width="228" height="30" rx="14" fill="${WH}"/>`),
    L(150, 100, 100, 130, bolt(8, 2, 112, c.acc), { t: 'pulse', amp: 0.14, sp: 6 }),
    ...cycle([[0], [0, 1]].map((n) => full(n.map((k) => `<path d="M${130 - k * 34} ${314} Q200 ${294 - k * 12} ${270 + k * 34} 314" ${st(c.acc, 9)}/>`).join(''))), 1.0),
  ],
  seat: (c) => [
    full(`<circle cx="128" cy="62" r="34" fill="${WH}"/><line x1="146" y1="124" x2="190" y2="262" ${st(WH, 44)}/><line x1="190" y1="268" x2="312" y2="268" ${st(WH, 44)}/><line x1="312" y1="268" x2="312" y2="346" ${st(WH, 22)}/><line x1="150" y1="346" x2="350" y2="346" ${st(DIM, 12)}/>`),
    ...cycle([0, 4, 8, 12].map((ph) => full([238, 278, 318].map((x) => waveLine(x, 96, 226, ph + x, c.acc, 9)).join(''))), 1.0),
  ],
  fan: (c) => [
    full(`<circle cx="200" cy="200" r="160" ${st(WH)}/>`),
    L(40, 40, 320, 320, [0, 120, 240].map((a) => `<ellipse transform="rotate(${a} 160 160)" cx="160" cy="88" rx="40" ry="72" fill="${WH}"/>`).join('') + `<circle cx="160" cy="160" r="26" fill="${c.acc}"/>`, { t: 'rot', sp: 7 }),
  ],
  sun: (c) => [
    full(`<circle cx="200" cy="160" r="58" fill="${c.acc}"/><path d="M36 300 Q200 220 364 300 V350 Q200 270 36 350Z" fill="${FAINT}" ${st(WH, 12).replace('fill="none" ', '')}/>`),
    L(40, 0, 320, 320, Array.from({ length: 12 }, (_, k) => { const [x0, y0] = pt(160, 160, 92, k * 30), [x1, y1] = pt(160, 160, 132, k * 30); return `<line x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x1)}" y2="${f1(y1)}" ${st(WH, 12)}/>`; }).join(''), { t: 'rot', sp: 0.8 }),
  ],
  wheel: (c) => [
    full(`<circle cx="200" cy="200" r="158" fill="${FAINT}" ${st(WH, 28).replace('fill="none" ', '')}/><circle cx="200" cy="200" r="104" ${st(DIM, 6)}/>`),
    L(90, 90, 220, 220, Array.from({ length: 5 }, (_, k) => `<line transform="rotate(${k * 72} 110 110)" x1="110" y1="110" x2="110" y2="22" ${st(WH, 22)}/>`).join('') + `<circle cx="110" cy="110" r="26" fill="${c.acc}"/>`, { t: 'rot', sp: 8 }),
  ],
  cargo: (c) => [
    full(`<rect x="50" y="130" width="300" height="212" rx="32" fill="${FAINT}" ${st(WH, 14).replace('fill="none" ', '')}/><path d="M150 130 V92 Q150 68 174 68 H226 Q250 68 250 92 V130" ${st(WH)}/><line x1="50" y1="206" x2="350" y2="206" ${st(DIM, 8)}/><line x1="136" y1="130" x2="136" y2="342" ${st(c.acc, 12)}/><line x1="264" y1="130" x2="264" y2="342" ${st(c.acc, 12)}/>`, { t: 'bob', ay: 9, sp: 4, ph: 0 }),
  ],
  wrench: (c) => [full(`<line x1="104" y1="312" x2="238" y2="178" ${st(WH, 46)}/><circle cx="276" cy="140" r="66" fill="${WH}"/><circle cx="298" cy="118" r="26" fill="${c.acc}"/>`, { t: 'swing', base: 0, amp: 0.1, sp: 3 })],
  sound: (c) => [
    full(`<polygon points="70,150 134,150 220,80 220,320 134,250 70,250" fill="${WH}" stroke="${WH}" stroke-width="14" stroke-linejoin="round"/>`),
    ...cycle([[], [60], [60, 110], [60, 110, 160]].map((rs) => full(rs.map((r) => arc(238, 200, r, -46, 46, c.acc, 15)).join(''))), 1.2),
  ],
  key: (c) => [
    full(`<rect x="136" y="96" width="128" height="260" rx="54" fill="${FAINT}" ${st(WH, 14).replace('fill="none" ', '')}/><circle cx="200" cy="176" r="20" fill="${c.acc}"/><circle cx="200" cy="254" r="20" fill="${WH}"/><circle cx="200" cy="130" r="9" fill="${DIM}"/>`),
    ...cycle([[], [64], [64, 112], [64, 112, 160]].map((rs) => full(rs.map((r) => arc(200, 100, r, 230, 310, c.acc, 12)).join(''))), 1.2),
  ],
  size: (c) => [
    full(carBody(c.acc, -20)),
    full(`<line x1="36" y1="346" x2="364" y2="346" ${st(c.acc, 9)}/><polyline points="62,324 36,346 62,368" ${st(c.acc, 9)}/><polyline points="338,324 364,346 338,368" ${st(c.acc, 9)}/>`, { t: 'pulse', amp: 0.04, sp: 4 }),
  ],
  aero: (c) => [
    full(carBody(c.acc, 40)),
    ...cycle([0, 33, 66].map((off) => full([46, 80, 114].map((y, k) => `<line x1="30" y1="${y}" x2="372" y2="${y}" ${st(k === 1 ? c.acc : WH, 9)} stroke-dasharray="64 36" stroke-dashoffset="${-off - k * 20}"/>`).join(''))), 0.45),
  ],
  eco: (c) => [full(`<path d="M200 44 C332 56 352 214 200 356 C58 222 76 70 200 44Z" fill="${FAINT}" ${st(WH, 14).replace('fill="none" ', '')}/><line x1="200" y1="356" x2="200" y2="130" ${st(c.acc, 11)}/><line x1="200" y1="240" x2="150" y2="190" ${st(c.acc, 9)}/><line x1="200" y1="200" x2="252" y2="152" ${st(c.acc, 9)}/>`, { t: 'pulse', amp: 0.05, sp: 4 })],
};
ICONS.adas = ICONS.road; ICONS.mhev = ICONS.hybrid;

// Draws all layers of an icon at rest into one SVG (used for the test gallery).
function composite(id, c, size = 400) {
  const layers = (ICONS[id] || ICONS.shield)(c);
  const inner = layers.filter((l) => !(l.anim && l.anim.t === 'blink' && l.anim.at > 0)).map((l) => `<svg x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" viewBox="0 0 ${l.w} ${l.h}" overflow="visible">${l.body}</svg>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 400 400">${inner}</svg>`;
}
module.exports = { ICONS, composite };

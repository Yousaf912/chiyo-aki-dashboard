"""The five finished poster designs (Orange diagonal, Minimal white, Neon glass, Eco green, Blueprint callouts).
Each design has its own backdrop (drawn first, the studio puts the car on it) and a foreground (all the typed texts, badge, feature
icons and footer). Everything shown comes from what the person typed; the designs only decide where it goes and how it looks.
Design size 1080 x 1350, drawn at 1.5x like the classic poster."""
import io
import math

import cv2
import numpy as np
from PIL import Image, ImageChops, ImageDraw

import poster as P

S = P.S


def hexc(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def grad(c1, c2, w, h):
    a, b = np.array(hexc(c1), np.float32), np.array(hexc(c2), np.float32)
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    arr = np.broadcast_to(a + (b - a) * t, (h, w, 3))
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def glow(img, cx, cy, r, color, alpha=0.5):
    s = 4
    sw, sh = img.width // s, img.height // s
    yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    d = np.sqrt(((xx * s - S(cx)) / S(r)) ** 2 + ((yy * s - S(cy)) / S(r)) ** 2)
    m = cv2.resize(np.clip(1 - d, 0, 1) ** 2 * alpha, (img.width, img.height), interpolation=cv2.INTER_CUBIC)
    a = np.asarray(img).astype(np.float32)
    c = np.array(hexc(color), np.float32)
    img.paste(Image.fromarray(np.clip(a * (1 - m[..., None]) + c * m[..., None], 0, 255).astype(np.uint8)))


def T(img, x, y, text, kind, size, fill, anchor='l', track=0, stroke=0):
    return P.draw_text(img, (S(x), S(y)), text, P.font(kind, S(size)), fill, track=track, anchor=anchor, stroke=stroke) / P.SC


def tw(text, kind, size, track=0):
    return P.twidth(text, P.font(kind, S(size)), track * P.SC) / P.SC


def ghost(img, x, y, text, kind, size, color, alpha):
    f = P.font(kind, S(size))
    m = Image.new('L', img.size, 0)
    ImageDraw.Draw(m).text((S(x) - f.getlength(text) / 2, S(y)), text, font=f, fill=255)
    m = m.point(lambda v: int(v * alpha))
    img.paste(Image.new('RGB', img.size, color), (0, 0), m)


def lines_fit(text, kind, maxw, maxs, mins, maxlines=2):
    """The text as one line if it fits at a good size, else two balanced lines. Returns (lines, size)."""
    one = P.fit_font(kind, text, maxw, maxs, mins)
    if tw(text, kind, one) <= maxw + 1 or ' ' not in text or maxlines < 2:
        return [text], one
    words = text.split()
    best = None
    for i in range(1, len(words)):
        a, b = ' '.join(words[:i]), ' '.join(words[i:])
        w = max(tw(a, kind, 100), tw(b, kind, 100))
        if best is None or w < best[0]:
            best = (w, [a, b])
    two = best[1]
    s2 = P.fit_font(kind, max(two, key=len), maxw, maxs * 0.8, mins * 0.7)
    return (two, s2) if s2 > one * 0.78 else ([text], one)


def title(img, x, y, text, kind, maxw, maxs, mins, fill, anchor='l', lh=1.12):
    """Draws a title (one or two lines); returns the y below it."""
    lines, sz = lines_fit(text, kind, maxw, maxs, mins)
    for i, ln in enumerate(lines):
        T(img, x, y + i * sz * lh, ln, kind, sz, fill, anchor=anchor, stroke=P.faux(kind) if kind == 'xbi' else 0)
    return y + len(lines) * sz * lh


def small(img, x, y, text, kind, maxw, size, mins, fill, anchor='l', track=0, lh=1.25, maxlines=2):
    lines, sz = lines_fit(text, kind, maxw, size, mins, maxlines)
    for i, ln in enumerate(lines):
        T(img, x, y + i * sz * lh, ln, kind, sz, fill, anchor=anchor, track=track)
    return y + len(lines) * sz * lh


def label(img, cx, y, text, kind, size, fill, w, anchor='m', lh=1.2):
    f = P.font(kind, S(size))
    lines = P.wrap2(text, f, S(w))
    while max(P.twidth(l, f) for l in lines) > S(w) and size > 13:
        size -= 1
        f = P.font(kind, S(size))
    for i, l in enumerate(lines):
        T(img, cx, y + i * size * lh, l, kind, size, fill, anchor=anchor)


def info_line(spec):
    return '  |  '.join(v for v in (spec.get('grade'), spec.get('pill'), spec.get('spec')) if v)


def logo_img(logo_bytes, maxw, maxh):
    if not logo_bytes:
        return None
    try:
        lg = Image.open(io.BytesIO(logo_bytes)).convert('RGBA')
        bb = lg.getbbox()
        if bb:
            lg = lg.crop(bb)
        k = min(S(maxw) / lg.width, S(maxh) / lg.height)
        return lg.resize((max(1, int(lg.width * k)), max(1, int(lg.height * k))), Image.LANCZOS)
    except Exception:  # noqa
        return None


def logo_at(img, logo_bytes, cx, y, maxw, maxh, on_dark, anchor='m'):
    lg = logo_img(logo_bytes, maxw, maxh)
    if lg is None:
        return
    px = [(r + g + b) / 3 for r, g, b, a in lg.resize((40, 20)).getdata() if a > 128]
    lum = sum(px) / len(px) if px else 128
    if (not on_dark and lum > 175) or (on_dark and lum < 70):   # it would vanish on this colour: a small chip behind it
        chip = (38, 38, 38) if not on_dark else (245, 245, 245)
        left = cx - lg.width / P.SC / 2 if anchor == 'm' else cx
        P.rrect(img, left - 18, y - 8, lg.width / P.SC + 36, lg.height / P.SC + 16, 16, chip)
    x = S(cx) - lg.width // 2 if anchor == 'm' else S(cx)
    img.paste(lg, (x, S(y)), lg)


def icon(img, png, cx, cy, size, ink, acc=None):
    """The feature icon (white strokes + brand accent) re-coloured: ink for the strokes, acc for the accent parts."""
    if not png:
        return
    try:
        im = Image.open(io.BytesIO(png)).convert('RGBA').resize((S(size), S(size)), Image.LANCZOS)
    except Exception:  # noqa
        return
    a = np.asarray(im).astype(np.float32)
    rgb, al = a[..., :3], a[..., 3:]
    sat = (rgb.max(2) - rgb.min(2)) / np.maximum(rgb.max(2), 1)
    accent = (sat > 0.35)[..., None]
    out = np.where(accent, np.array(acc, np.float32) if acc else rgb, np.array(ink, np.float32))
    res = Image.fromarray(np.concatenate([out, al], axis=2).astype(np.uint8), 'RGBA')
    img.paste(res, (S(cx) - res.width // 2, S(cy) - res.height // 2), res)


def contact_line(img, y, fg, acc, spec, cx=540, size=22, gap=34):
    items = [('p', p) for p in (spec.get('phones') or [])[:2]] + [('w', w) for w in (spec.get('websites') or [])[:1]]
    if not items:
        return
    widths = [tw(t, 'b', size) + 34 for _, t in items]
    x = cx - (sum(widths) + gap * (len(items) - 1)) / 2
    for (k, t), w in zip(items, widths):
        if k == 'p':
            P.phone_icon(img, x + 8, y + size * 0.62, 22, acc)
        else:
            P.globe(img, x + 10, y + size * 0.62, 11, acc)
        T(img, x + 28, y, t, 'b', size, fg)
        x += w + gap


def footer_bar(img, y, bg, acc, fg, sub, spec, name_case=True):
    P.poly(img, [(0, y), (1080, y), (1080, 1350), (0, 1350)], bg)
    co = (spec.get('company') or '').strip()
    tag = (spec.get('tagline') or '').strip()
    if co:
        small(img, 40, y + 12, co.upper() if name_case else co, 'b', 560, 28, 18, acc, maxlines=1)
    if tag:
        small(img, 40, y + 48, tag, 'r', 560, 17, 12, sub, maxlines=1)
    phones = (spec.get('phones') or [])[:3]
    for i, p in enumerate(phones):
        P.phone_icon(img, 650, y + 24 + i * 25, 18, acc)
        T(img, 668, y + 13 + i * 25, p, 'b', 19, fg)
    webs = (spec.get('websites') or [])[:2]
    if webs:
        P.globe(img, 850, y + 36, 12, acc)
        for i, w in enumerate(webs):
            small(img, 870, y + 24 + i * 28, w, 'b', 190, 17, 11, fg, maxlines=1)


def feats(spec, icons):
    out = []
    for i, f in enumerate((spec.get('features') or [])[:4]):
        if (f.get('label') or '').strip():
            out.append((f['label'].strip().upper(), icons[i] if icons and i < len(icons) else None))
    return out


def first_word(spec):
    m = (spec.get('model') or '').strip().upper()
    return m.split()[0] if m else (spec.get('make') or '').strip().upper()


# ---------------------------------------------------------------------------------------------------------- 1. Orange diagonal
def orange_bg(w, h):
    im = grad('#FF7A2F', '#E8561A', w, h)
    d = ImageDraw.Draw(im, 'RGBA')
    d.polygon([(0, S(830)), (S(1080), S(560)), (S(1080), S(1350)), (0, S(1350))], fill=(244, 244, 244, 255))
    d.polygon([(0, S(790)), (S(1080), S(520)), (S(1080), S(552)), (0, S(822))], fill=(30, 30, 30, 255))
    return im


def orange_fg(im, spec, logo, icons):
    A = (242, 106, 33)
    ghost(im, 540, 250, first_word(spec), 'xbi', 330, (255, 255, 255), .16)
    logo_at(im, logo, 540, 30, 280, 78, False)
    if spec.get('make'):
        T(im, 56, 150, spec['make'].upper(), 'b', 34, (255, 255, 255), track=10)
    y = 186
    if spec.get('model'):
        y = title(im, 52, 186, spec['model'].upper(), 'xbi', 640, 118, 56, (255, 255, 255))
    line = info_line(spec).upper()
    if line:
        sz = P.fit_font('bi', line, 470, 34, 17)
        w = min(640, tw(line, 'bi', sz) + 70)
        P.para(im, 56, y + 12, w, 58, 18, (30, 30, 30))
        T(im, 56 + w / 2, y + 12 + 29 - sz * 0.62, line, 'bi', sz, (255, 255, 255), anchor='m')
    b1, b2 = (spec.get('badge1') or '').upper(), (spec.get('badge2') or '').upper()
    if b1:
        P.para(im, 720, 120, 330, 78, 24, (30, 30, 30))
        small(im, 885, 136, b1, 'xbi', 270, 30, 16, (255, 255, 255), anchor='m', maxlines=1)
    if b2:
        P.para(im, 740, 206, 320, 94, 24, (255, 255, 255))
        small(im, 900, 216, b2, 'xbi', 270, 76, 28, A, anchor='m', maxlines=1)
    for i, (t, png) in enumerate(feats(spec, icons)):
        x = 30 + (i % 2) * 520
        yy = 1040 + (i // 2) * 104
        P.rrect(im, x, yy, 490, 88, 14, (255, 255, 255))
        P.rrect(im, x, yy, 10, 88, 5, A)
        P.disc(im, x + 58, yy + 44, 32, (35, 35, 35))
        icon(im, png, x + 58, yy + 44, 40, (255, 255, 255), A)
        small(im, x + 108, yy + 28, t, 'b', 360, 29, 16, (35, 35, 35), maxlines=1)
    footer_bar(im, 1262, (35, 35, 35), A, (255, 255, 255), (255, 255, 255), spec)


# ---------------------------------------------------------------------------------------------------------- 2. Minimal white
def minimal_bg(w, h):
    im = grad('#FFFFFF', '#E9EBEE', w, h)
    glow(im, 540, 900, 520, '#FFFFFF', .8)
    return im


def minimal_fg(im, spec, logo, icons):
    A = (242, 106, 33)
    ink, soft = (20, 20, 20), (95, 100, 108)
    ghost(im, 540, 380, first_word(spec), 'xbi', 380, (201, 206, 214), .45)
    if spec.get('make'):
        T(im, 60, 56, spec['make'].upper(), 'b', 28, ink, track=12)
    logo_at(im, logo, 790, 40, 190, 70, False, anchor='l')
    y = 100
    if spec.get('model'):
        y = title(im, 60, 100, spec['model'].title() if spec['model'].isupper() else spec['model'], 'b', 640, 96, 52, ink)
    line = info_line(spec)
    if line:
        y = small(im, 62, y + 6, line, 'r', 760, 26, 16, soft)
    b = ' '.join(v for v in (spec.get('badge1'), spec.get('badge2')) if v).upper()
    if b:
        sz = P.fit_font('b', b, 380, 20, 13, 1)
        w = tw(b, 'b', sz, 1) + 64
        P.rrect(im, 60, y + 22, w, 46, 23, ink)
        T(im, 60 + w / 2, y + 22 + 23 - sz * 0.62, b, 'b', sz, (255, 255, 255), anchor='m', track=1)
    fs = feats(spec, icons)
    for i, (t, png) in enumerate(fs):
        x = 60 + i * 242
        icon(im, png, x + 30, 1086, 84, ink, A)
        label(im, x, 1126, t.capitalize(), 'b', 22, ink, 200, anchor='l')
        if i:
            P.line(im, x - 16, 1060, x - 16, 1180, 1.5, (190, 194, 200))
    P.line(im, 60, 1226, 1020, 1226, 1.5, ink)
    if spec.get('company'):
        small(im, 60, 1250, spec['company'].title() if spec['company'].isupper() else spec['company'], 'b', 440, 24, 15, ink, maxlines=1)
    if spec.get('tagline'):
        small(im, 60, 1284, spec['tagline'], 'r', 440, 17, 11, soft, maxlines=1)
    ph = '  '.join((spec.get('phones') or [])[:2])
    wb = '   '.join((spec.get('websites') or [])[:2])
    if ph:
        small(im, 1020, 1244, ph, 'b', 500, 20, 12, ink, anchor='r', maxlines=1)
    if wb:
        small(im, 1020, 1280, wb, 'r', 500, 18, 11, soft, anchor='r', maxlines=1)


# ---------------------------------------------------------------------------------------------------------- 3. Neon glass
def neon_bg(w, h):
    im = grad('#0F0C29', '#24243E', w, h)
    glow(im, 200, 300, 520, '#7C3AED', .55)
    glow(im, 900, 760, 560, '#06B6D4', .45)
    glow(im, 540, 1000, 600, '#C026D3', .22)
    return im


def neon_fg(im, spec, logo, icons):
    C = (34, 211, 238)
    if spec.get('make'):
        T(im, 540, 40, spec['make'].upper(), 'r', 26, (190, 200, 255), anchor='m', track=12)
    y = 78
    if spec.get('model'):
        s = P.fit_font('xbi', spec['model'].upper(), 940, 104, 56)
        T(im, 540, 78, spec['model'].upper(), 'xbi', s, (255, 255, 255), anchor='m', stroke=P.faux('xbi'))
        y = 78 + s * 1.2 + 6
    line = info_line(spec).upper()
    if line:
        sz = P.fit_font('b', line, 700, 20, 12, 2)
        w = min(900, tw(line, 'b', sz, 2) + 60)
        P.rrect(im, 540 - w / 2, y, w, 46, 23, (255, 255, 255, 30))
        P.rrect(im, 540 - w / 2, y, w, 46, 23, C, ring=2)
        T(im, 540, y + 23 - sz * 0.62, line, 'b', sz, (255, 255, 255), anchor='m', track=2)
    b = ' '.join(v for v in (spec.get('badge1'), spec.get('badge2')) if v).upper()
    if b:
        sz = P.fit_font('xbi', b, 250, 30, 14)
        w = tw(b, 'xbi', sz) + 50
        P.rrect(im, 1044 - w, 330, w, 56, 28, C)
        T(im, 1044 - w / 2, 330 + 28 - sz * 0.62, b, 'xbi', sz, (15, 12, 41), anchor='m')
    logo_at(im, logo, 540, 1232, 220, 60, True)
    P.rrect(im, 36, 1010, 1008, 200, 34, (255, 255, 255, 28))
    P.rrect(im, 36, 1010, 1008, 200, 34, (255, 255, 255, 80), ring=2)
    for i, (t, png) in enumerate(feats(spec, icons)):
        cx = 36 + 126 + i * 252
        P.disc(im, cx, 1080, 44, (255, 255, 255, 30))
        P.disc(im, cx, 1080, 44, C, ring=2.5)
        icon(im, png, cx, 1080, 52, (255, 255, 255), C)
        label(im, cx, 1142, t, 'b', 21, (255, 255, 255), 220)
    contact_line(im, 1306, (225, 230, 255), C, spec, size=19)


# ---------------------------------------------------------------------------------------------------------- 4. Eco green
def eco_bg(w, h):
    im = grad('#F1FAF3', '#CDEBD6', w, h)
    for cx, cy, r, a in ((200, 260, 300, 70), (900, 520, 360, 60), (260, 900, 260, 50), (980, 1000, 220, 60)):
        P.disc(im, cx, cy, r, (255, 255, 255, a))
    P.disc(im, 540, 640, 330, (46, 158, 91, 40))
    P.disc(im, 540, 640, 250, (255, 255, 255, 80))
    return im


def eco_fg(im, spec, logo, icons):
    Gd, Gm = (20, 83, 45), (46, 158, 91)
    logo_at(im, logo, 540, 28, 250, 70, False)
    if spec.get('make'):
        T(im, 56, 140, spec['make'].upper(), 'b', 30, Gm, track=10)
    y = 176
    if spec.get('model'):
        y = title(im, 52, 176, spec['model'].upper(), 'xbi', 640, 112, 54, Gd)
    line = info_line(spec)
    if line:
        small(im, 58, y + 4, line, 'bi', 640, 26, 15, (60, 90, 70))
    b1, b2 = (spec.get('badge1') or '').upper(), (spec.get('badge2') or '').upper()
    if b1 or b2:
        P.disc(im, 944, 210, 96, Gm)
        P.disc(im, 944, 210, 84, (255, 255, 255), ring=3)
        if b1 and b2:
            small(im, 944, 160, b1, 'xbi', 130, 24, 11, (255, 255, 255), anchor='m', maxlines=1)
            small(im, 944, 192, b2, 'xbi', 140, 36, 14, (255, 255, 255), anchor='m', maxlines=1)
        else:
            small(im, 944, 182, b1 or b2, 'xbi', 140, 36, 14, (255, 255, 255), anchor='m', maxlines=1)
    for i, (t, png) in enumerate(feats(spec, icons)):
        x = 30 + i * 258
        P.rrect(im, x, 1030, 240, 176, 26, (255, 255, 255))
        P.disc(im, x + 120, 1082, 40, Gm)
        icon(im, png, x + 120, 1082, 46, (255, 255, 255), (255, 255, 255))
        label(im, x + 120, 1134, t, 'b', 21, Gd, 210)
    footer_bar(im, 1250, Gd, (140, 230, 170), (255, 255, 255), (190, 230, 200), spec)


# ---------------------------------------------------------------------------------------------------------- 5. Blueprint callouts
def blue_bg(w, h):
    im = grad('#0E3A82', '#061A44', w, h)
    d = ImageDraw.Draw(im, 'RGBA')
    for k in range(0, 1081, 40):
        d.line([(S(k), 0), (S(k), im.height)], fill=(255, 255, 255, 18), width=1)
    for k in range(0, 1351, 40):
        d.line([(0, S(k)), (im.width, S(k))], fill=(255, 255, 255, 18), width=1)
    for r in (260, 400, 540):
        d.ellipse([S(540 - r), S(690 - r), S(540 + r), S(690 + r)], outline=(120, 190, 255, 60), width=2)
    return im


def blue_fg(im, spec, logo, icons):
    L = (150, 215, 255)
    logo_at(im, logo, 540, 30, 260, 70, True)
    if spec.get('make'):
        T(im, 56, 124, spec['make'].upper(), 'b', 28, (120, 200, 255), track=12)
    y = 156
    if spec.get('model'):
        y = title(im, 52, 156, spec['model'].upper(), 'xbi', 700, 104, 52, (255, 255, 255))
    line = info_line(spec).upper()
    if line:
        sz = P.fit_font('b', line, 700, 19, 12, 2)
        w = min(900, tw(line, 'b', sz, 2) + 56)
        P.rrect(im, 56, y + 6, w, 40, 20, (120, 200, 255, 50))
        T(im, 56 + w / 2, y + 6 + 20 - sz * 0.62, line, 'b', sz, (200, 230, 255), anchor='m', track=2)
    fs = feats(spec, icons)
    # callouts: a dot on the car, a line, and the feature name with its icon
    CO = [((330, 600), [(330, 600), (330, 540), (60, 540)], 'l'), ((480, 905), [(480, 905), (300, 1040), (60, 1040)], 'l'),
          ((700, 470), [(700, 470), (700, 400), (1020, 400)], 'r'), ((820, 880), [(820, 880), (820, 1040), (1020, 1040)], 'r')]
    for (t, png), (dot, path, side) in zip(fs, CO):
        for (x0, y0), (x1, y1) in zip(path, path[1:]):
            P.line(im, x0, y0, x1, y1, 2.5, L)
        P.disc(im, dot[0], dot[1], 16, (150, 215, 255, 70))
        P.disc(im, dot[0], dot[1], 7, (255, 255, 255))
        ex, ey = path[-1]
        if side == 'l':
            P.disc(im, ex + 30, ey - 36, 28, (10, 40, 100))
            P.disc(im, ex + 30, ey - 36, 28, L, ring=2)
            icon(im, png, ex + 30, ey - 36, 34, (255, 255, 255), L)
            small(im, ex + 70, ey - 50, t, 'b', 300, 21, 12, (255, 255, 255), maxlines=1)
        else:
            P.disc(im, ex - 30, ey - 36, 28, (10, 40, 100))
            P.disc(im, ex - 30, ey - 36, 28, L, ring=2)
            icon(im, png, ex - 30, ey - 36, 34, (255, 255, 255), L)
            small(im, ex - 70, ey - 50, t, 'b', 300, 21, 12, (255, 255, 255), anchor='r', maxlines=1)
    b = ' '.join(v for v in (spec.get('badge1'), spec.get('badge2')) if v).upper()
    cells = []
    if spec.get('spec'):
        cells.append(spec['spec'].upper())
    if b:
        cells.append(b)
    if spec.get('grade'):
        cells.append(spec['grade'].upper())
    if spec.get('pill'):
        cells.append(spec['pill'].upper())
    cells = cells[:4]
    for i, c in enumerate(cells):
        x = 30 + i * 258
        P.rrect(im, x, 1070, 245, 110, 14, (255, 255, 255, 18))
        P.rrect(im, x, 1070, 245, 110, 14, (150, 215, 255, 120), ring=1.5)
        label(im, x + 122, 1098, c, 'xbi', 30, (255, 255, 255), 215, lh=1.15)
    footer_bar(im, 1236, (3, 12, 34), (120, 200, 255), (255, 255, 255), (190, 200, 225), spec)


def post(top, floor, max_h, width, cx=0.5):
    return dict(top=top, floor=floor, max_h=max_h, width=width, cx=cx)


DESIGNS = {
    'orange': dict(name='Orange diagonal', dark=False, post=post(.30, .70, .40, .96), bg=orange_bg, fg=orange_fg),
    'minimal': dict(name='Minimal white', dark=False, post=post(.30, .70, .40, .94), bg=minimal_bg, fg=minimal_fg),
    'neon': dict(name='Neon glass', dark=True, post=post(.29, .63, .36, .92), bg=neon_bg, fg=neon_fg),
    'eco': dict(name='Eco green', dark=False, post=post(.30, .69, .38, .93), bg=eco_bg, fg=eco_fg),
    'blueprint': dict(name='Blueprint callouts', dark=True, post=post(.31, .70, .38, .94), bg=blue_bg, fg=blue_fg),
}


def render(design, base_jpg, spec, logo_bytes=None, icons=None):
    d = DESIGNS[design]
    img = Image.open(io.BytesIO(base_jpg)).convert('RGB')
    d['fg'](img, spec, logo_bytes, icons or [])
    out = io.BytesIO()
    img.save(out, 'JPEG', quality=93, subsampling=0)
    return out.getvalue()

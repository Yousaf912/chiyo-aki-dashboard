"""Draws the "Car poster": the studio picture of the car in the middle, the car name and package on top, an "available" badge,
up to four feature icons with their names, and a footer with the company, phones and websites. Everything the person types
is drawn here with real fonts; nothing is invented. Design size 1080 x 1350, drawn at 1.5x (1620 x 2025)."""
import io
import math
import os

from PIL import Image, ImageDraw, ImageFont

SC = 1.5
DW, DH = 1080, 1350
SS = 4   # supersampling of shapes (PIL does not smooth polygons by itself)

_FD = ['/opt/fonts/', '/usr/share/fonts/truetype/google-fonts/', '/usr/share/fonts/truetype/poppins/', '/usr/share/fonts/truetype/dejavu/', '/usr/share/fonts/dejavu/', '/usr/share/fonts/TTF/']
FONTS = {
    'xbi': ['Poppins-ExtraBoldItalic.ttf', 'Poppins-BoldItalic.ttf', 'DejaVuSans-BoldOblique.ttf'],
    'bi': ['Poppins-BoldItalic.ttf', 'Poppins-SemiBoldItalic.ttf', 'DejaVuSans-BoldOblique.ttf'],
    'b': ['Poppins-Bold.ttf', 'Poppins-SemiBold.ttf', 'DejaVuSans-Bold.ttf'],
    'r': ['Poppins-Medium.ttf', 'Poppins-Regular.ttf', 'DejaVuSans.ttf'],
}
_cache = {}


def _path(kind):
    for name in FONTS[kind]:
        for d in _FD:
            p = os.path.join(os.environ.get('POSTER_FONT_DIR', d), name)
            if os.path.exists(p):
                return p, name
    return None, None


def font(kind, size):
    key = (kind, int(size))
    if key not in _cache:
        p, name = _path(kind)
        _cache[key] = ImageFont.truetype(p, int(size)) if p else ImageFont.load_default()
    return _cache[key]


def faux(kind):
    """The extra-bold title face may be missing: then the bold one is drawn with a thin outline to look heavier."""
    p, name = _path(kind)
    return 1 if (kind == 'xbi' and name and 'ExtraBold' not in name) else 0


def S(v):
    return int(round(v * SC))


def hexrgb(c, default=(242, 106, 33)):
    try:
        c = str(c).lstrip('#')
        return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))
    except Exception:  # noqa
        return default


def twidth(text, f, track=0):
    return f.getlength(text) + track * max(len(text) - 1, 0)


def draw_text(img, xy, text, f, fill, track=0, anchor='l', stroke=0):
    """Text in design units. anchor l/m/r on x, baseline-free top y."""
    d = ImageDraw.Draw(img)
    x, y = xy
    w = twidth(text, f, track * SC)
    if anchor == 'm':
        x -= w / 2
    elif anchor == 'r':
        x -= w
    if not track:
        d.text((x, y), text, font=f, fill=fill, stroke_width=stroke, stroke_fill=fill)
        return w
    for ch in text:
        d.text((x, y), ch, font=f, fill=fill)
        x += f.getlength(ch) + track * SC
    return w


def fit_font(kind, text, maxw, maxsize, minsize, track=0):
    """Largest size (design units) at which the text fits maxw (design units)."""
    size = maxsize
    while size > minsize:
        if twidth(text, font(kind, S(size)), track * SC) <= S(maxw):
            break
        size -= 1
    return size


def aa(img, bbox, drawfn, fill):
    """Draws a smooth shape: drawfn(draw, k) paints white on a mask at k times the size, bbox in output pixels."""
    x0, y0, x1, y1 = [int(v) for v in bbox]
    x0, y0 = max(x0, 0), max(y0, 0)
    x1, y1 = min(x1, img.width), min(y1, img.height)
    if x1 <= x0 or y1 <= y0:
        return
    w, h = x1 - x0, y1 - y0
    m = Image.new('L', (w * SS, h * SS), 0)
    drawfn(ImageDraw.Draw(m), SS, x0, y0)
    m = m.resize((w, h), Image.LANCZOS)
    col = fill[:3]
    if len(fill) == 4 and fill[3] < 255:
        m = m.point(lambda v: int(v * fill[3] / 255))
    img.paste(Image.new('RGB', (w, h), col), (x0, y0), m)


def poly(img, pts, fill):
    pts = [(S(x), S(y)) for x, y in pts]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    aa(img, (min(xs) - 2, min(ys) - 2, max(xs) + 3, max(ys) + 3), lambda d, k, ox, oy: d.polygon([((x - ox) * k, (y - oy) * k) for x, y in pts], fill=255), fill)


def para(img, x, y, w, h, sl, fill):
    poly(img, [(x + sl, y), (x + w, y), (x + w - sl, y + h), (x, y + h)], fill)


def disc(img, cx, cy, r, fill, ring=0):
    cx, cy, r, ring = S(cx), S(cy), S(r), S(ring)

    def fn(d, k, ox, oy):
        d.ellipse([(cx - r - ox) * k, (cy - r - oy) * k, (cx + r - ox) * k, (cy + r - oy) * k], fill=255)
        if ring:
            q = r - ring
            d.ellipse([(cx - q - ox) * k, (cy - q - oy) * k, (cx + q - ox) * k, (cy + q - oy) * k], fill=0)
    aa(img, (cx - r - 2, cy - r - 2, cx + r + 3, cy + r + 3), fn, fill)


def rrect(img, x, y, w, h, r, fill, ring=0):
    x0, y0, x1, y1, rr, rg = S(x), S(y), S(x + w), S(y + h), S(r), S(ring)

    def fn(d, k, ox, oy):
        d.rounded_rectangle([(x0 - ox) * k, (y0 - oy) * k, (x1 - ox) * k, (y1 - oy) * k], radius=rr * k, fill=255)
        if rg:
            d.rounded_rectangle([(x0 + rg - ox) * k, (y0 + rg - oy) * k, (x1 - rg - ox) * k, (y1 - rg - oy) * k], radius=max(rr - rg, 1) * k, fill=0)
    aa(img, (x0 - 2, y0 - 2, x1 + 3, y1 + 3), fn, fill)


def line(img, x0, y0, x1, y1, t, fill):
    dx, dy = x1 - x0, y1 - y0
    n = math.hypot(dx, dy) or 1
    nx, ny = -dy / n * t / 2, dx / n * t / 2
    poly(img, [(x0 + nx, y0 + ny), (x1 + nx, y1 + ny), (x1 - nx, y1 - ny), (x0 - nx, y0 - ny)], fill)


def ering(img, cx, cy, rx, ry, t, fill):
    cxp, cyp, rxp, ryp, tp = S(cx), S(cy), S(rx), S(ry), max(S(t), 1)

    def fn(d, k, ox, oy):
        d.ellipse([(cxp - rxp - ox) * k, (cyp - ryp - oy) * k, (cxp + rxp - ox) * k, (cyp + ryp - oy) * k], fill=255)
        d.ellipse([(cxp - rxp + tp - ox) * k, (cyp - ryp + tp - oy) * k, (cxp + rxp - tp - ox) * k, (cyp + ryp - tp - oy) * k], fill=0)
    aa(img, (cxp - rxp - 2, cyp - ryp - 2, cxp + rxp + 3, cyp + ryp + 3), fn, fill)


def globe(img, cx, cy, r, col):
    t = max(1.6, r * 0.10)
    ering(img, cx, cy, r, r, t, col)
    ering(img, cx, cy, r * 0.45, r, t * 0.9, col)
    line(img, cx - r, cy, cx + r, cy, t * 0.9, col)
    for dy in (-0.5, 0.5):
        w = math.sqrt(1 - dy * dy) * r
        line(img, cx - w, cy + dy * r, cx + w, cy + dy * r, t * 0.8, col)


def phone_icon(img, cx, cy, h, col):
    w = h * 0.56
    rrect(img, cx - w / 2, cy - h / 2, w, h, h * 0.12, col, ring=max(2, h * 0.1))
    disc(img, cx, cy + h * 0.32, h * 0.06, col)


def wrap2(text, f, maxw):
    """At most two lines, balanced."""
    words = text.split()
    if len(words) < 2 or twidth(text, f) <= maxw * 0.62:
        return [text]
    best, bd = [text], 1e9
    for i in range(1, len(words)):
        a, b = ' '.join(words[:i]), ' '.join(words[i:])
        d = abs(twidth(a, f) - twidth(b, f))
        if d < bd:
            best, bd = [a, b], d
    return best


def theme(name, accent):
    if name == 'dark':
        return dict(ink=(246, 246, 246), sub=(210, 210, 210), pill=(34, 34, 34), pilltxt=(255, 255, 255), disc=(20, 20, 20), bar=(12, 12, 12), barleft=(30, 30, 30), div=(110, 110, 110), accent=accent, label=(240, 240, 240))
    return dict(ink=(43, 43, 43), sub=(70, 70, 70), pill=(51, 51, 51), pilltxt=(255, 255, 255), disc=(51, 51, 51), bar=(43, 43, 43), barleft=(58, 58, 58), div=(60, 60, 60), accent=accent, label=(43, 43, 43))


def render(base_jpg, spec, logo_bytes=None, icons=None):
    """base_jpg: the studio picture made with the poster layout. spec: dict of texts. icons: list of PNG bytes (one per feature)."""
    img = Image.open(io.BytesIO(base_jpg)).convert('RGB').resize((S(DW), S(DH)), Image.LANCZOS)
    acc = hexrgb(spec.get('accent'))
    if spec.get('photo'):
        # a photo background: choose light or dark text from the picture, and fade the top and bottom so every word can be read
        import numpy as np
        a = np.asarray(img).astype(np.float32)
        lum = float(a[: int(a.shape[0] * 0.30)].mean() * 0.5 + a[int(a.shape[0] * 0.78):].mean() * 0.5)
        spec = {**spec, 'theme': 'light' if lum > 118 else 'dark'}
        base = 255.0 if lum > 118 else 0.0
        hh = a.shape[0]
        y = np.arange(hh, dtype=np.float32)[:, None, None] / hh
        top = np.clip(1 - y / 0.30, 0, 1) ** 1.3 * 0.78
        bot = np.clip((y - 0.74) / 0.18, 0, 1) ** 1.2 * 0.82
        m = np.clip(top + bot, 0, 0.88)
        img = Image.fromarray(np.clip(a * (1 - m) + base * m, 0, 255).astype(np.uint8))
    T = theme(spec.get('theme'), acc)
    ink = T['ink']

    # ---- logo
    if logo_bytes:
        try:
            lg = Image.open(io.BytesIO(logo_bytes)).convert('RGBA')
            bb = lg.getbbox()
            if bb:
                lg = lg.crop(bb)
            k = min(S(330) / lg.width, S(92) / lg.height)
            lg = lg.resize((max(1, int(lg.width * k)), max(1, int(lg.height * k))), Image.LANCZOS)
            px = [(r + g + b) / 3 for r, g, b, a in lg.resize((40, 20)).getdata() if a > 128]
            lum = sum(px) / len(px) if px else 128
            light_theme = spec.get('theme') != 'dark'
            if (light_theme and lum > 175) or (not light_theme and lum < 70):   # the logo would vanish: put it on a small chip
                chip = (38, 38, 38) if light_theme else (245, 245, 245)
                rrect(img, DW / 2 - lg.width / SC / 2 - 22, 30 - 10, lg.width / SC + 44, lg.height / SC + 20, 18, chip)
            img.paste(lg, ((img.width - lg.width) // 2, S(30)), lg)
        except Exception:  # noqa
            pass

    # ---- title block (left)
    make = (spec.get('make') or '').strip().upper()
    model = (spec.get('model') or '').strip().upper()
    grade = (spec.get('grade') or '').strip()
    pill = (spec.get('pill') or '').strip().upper()
    sline = (spec.get('spec') or '').strip().upper()
    x0, maxw, top, bottom = 50, 640, 140, 402
    k = 1.0
    for _ in range(6):   # shrink everything a little until the block fits above the car
        parts = []
        if make:
            parts.append(('make', 34 * k))
        if model:
            sz1 = fit_font('xbi', model, maxw, 128 * k, 70 * k)
            if twidth(model, font('xbi', S(sz1))) <= S(maxw) or ' ' not in model:
                parts.append(('model', sz1 * 1.08, [model], sz1))
            else:
                words = model.split()
                best = None
                for i in range(1, len(words)):
                    a, b = ' '.join(words[:i]), ' '.join(words[i:])
                    w = max(twidth(a, font('xbi', S(100))), twidth(b, font('xbi', S(100))))
                    if best is None or w < best[0]:
                        best = (w, [a, b])
                sz2 = fit_font('xbi', max(best[1], key=len), maxw, 92 * k, 46 * k)
                parts.append(('model', sz2 * 2.05, best[1], sz2))
        if grade:
            parts.append(('grade', 76 * k))
        if pill:
            parts.append(('pill', 62 * k))
        if sline:
            parts.append(('spec', 58 * k))
        tot = sum(p[1] for p in parts) + 8 * max(len(parts) - 1, 0)
        if tot <= bottom - top or k < 0.62:
            break
        k = max(0.62, k * (bottom - top) / tot)
    y = top
    model_w = 0
    for p in parts:
        if p[0] == 'model':
            lines, sz = p[2], p[3]
            f = font('xbi', S(sz))
            for ln in lines:
                w = draw_text(img, (S(x0), S(y)), ln, f, ink, stroke=faux('xbi') * max(1, S(sz) // 90))
                model_w = max(model_w, w / SC)
                y += sz * 1.02
            y += (p[1] - sz * 1.02 * len(lines)) + 8
        else:
            y += p[1] + 8
    cx = x0 + max(model_w, 380) / 2   # the other lines are centred under the car name
    y = top
    for p in parts:
        h = p[1]
        if p[0] == 'make':
            col = acc if spec.get('makeAccent') else ink
            draw_text(img, (S(x0 + 6), S(y)), make, font('b', S(34 * k)), col, track=7 * k)
        elif p[0] == 'grade':
            gsz = fit_font('xbi', grade, maxw - 40, 76 * k, 34)   # a long package name is made smaller so it stays on the poster
            f = font('xbi', S(gsz))
            words = grade.split()
            head, last = (' '.join(words[:-1]), words[-1]) if len(words) > 1 else ('', words[0])
            tw = (twidth(head + ' ', f) if head else 0) + twidth(last, f)
            sx = S(cx) - tw / 2
            st = faux('xbi')
            if head:
                draw_text(img, (sx, S(y)), head, f, ink, stroke=st)
            draw_text(img, (sx + (twidth(head + ' ', f) if head else 0), S(y)), last, f, acc, stroke=st)
            rl = min(110, (maxw + 40 - tw / SC) / 2 - 24)
            if rl > 20:
                ly = y + 76 * k * 0.62
                line(img, cx - tw / SC / 2 - 20 - rl, ly, cx - tw / SC / 2 - 20, ly, 4, acc)
                line(img, cx + tw / SC / 2 + 20, ly, cx + tw / SC / 2 + 20 + rl, ly, 4, acc)
        elif p[0] == 'pill':
            sz = fit_font('bi', pill, maxw - 120, 40 * k, 22)
            f = font('bi', S(sz))
            pw = max(300, twidth(pill, f) / SC + 96)
            px = cx - pw / 2
            para(img, px, y, pw, 56 * k, 16, T['pill'])
            para(img, px - 40, y, 20, 56 * k, 16, acc)
            para(img, px - 64, y, 14, 56 * k, 16, acc)
            para(img, px + pw + 20, y, 20, 56 * k, 16, acc)
            para(img, px + pw + 50, y, 14, 56 * k, 16, acc)
            draw_text(img, (S(cx), S(y + 56 * k / 2) - f.size * 0.62), pill, f, T['pilltxt'], anchor='m')
        elif p[0] == 'spec':
            sz = fit_font('bi', sline, maxw - 190, 46 * k, 24)
            f = font('bi', S(sz))
            tw = twidth(sline, f)
            draw_text(img, (S(cx), S(y)), sline, f, ink, anchor='m')
            rl = min(120, (maxw + 40 - tw / SC) / 2 - 24)
            if rl > 20:
                ly = y + sz * 0.78
                line(img, cx - tw / SC / 2 - 20 - rl, ly, cx - tw / SC / 2 - 20, ly, 4, acc)
                line(img, cx + tw / SC / 2 + 20, ly, cx + tw / SC / 2 + 20 + rl, ly, 4, acc)
        y += h + 8 if p[0] != 'model' else p[1] + 8

    # ---- badge (right), drawn flat and then turned a little
    b1 = (spec.get('badge1') or '').strip().upper()
    b2 = (spec.get('badge2') or '').strip().upper()
    if b1 or b2:
        BW, BH = 350, 240
        layer = Image.new('RGBA', (S(BW), S(BH)), (0, 0, 0, 0))
        lrgb = Image.new('RGB', layer.size, (255, 255, 255))
        mask = Image.new('L', layer.size, 0)
        # draw on an RGB sheet with a mask: shapes first, then text
        sheet = Image.new('RGB', layer.size, (0, 0, 0))
        sm = Image.new('L', layer.size, 0)

        def shape(pts, col):
            nonlocal sheet, sm
            tmp = Image.new('RGB', layer.size, col)
            m = Image.new('L', (layer.width * 2, layer.height * 2), 0)
            ImageDraw.Draw(m).polygon([(S(x) * 2, S(y) * 2) for x, y in pts], fill=255)
            m = m.resize(layer.size, Image.LANCZOS)
            sheet.paste(tmp, (0, 0), m)
            sm.paste(255, (0, 0), m)

        def parag(x, y, w, h, sl):
            return [(x + sl, y), (x + w, y), (x + w - sl, y + h), (x, y + h)]
        if b1:
            shape(parag(0, 0, 350, 84, 26), acc)
        if b2:
            shape(parag(6, 92, 344, 112 if b1 else 130, 26), (51, 51, 51))
        if b2:
            shape(parag(60, 212, 276, 13, 16), acc)
        if b1:
            f1s = fit_font('xbi', b1, 270, 52, 24)
            draw_text(sheet, (S(188), S(42) - font('xbi', S(f1s)).size * 0.62), b1, font('xbi', S(f1s)), (255, 255, 255), anchor='m', stroke=faux('xbi'))
        if b2:
            f2s = fit_font('xbi', b2, 285, 112, 30)
            f2 = font('xbi', S(f2s))
            ymid = 92 + (112 if b1 else 130) / 2
            draw_text(sheet, (S(180), S(ymid) - f2.size * 0.62), b2, f2, (255, 255, 255), anchor='m', stroke=faux('xbi') * 2)
        layer = sheet.convert('RGBA')
        layer.putalpha(sm)
        layer = layer.rotate(8, resample=Image.BICUBIC, expand=True)
        img.paste(layer, (S(1068) - layer.width, S(78)), layer)

    # ---- features
    feats = [f for f in (spec.get('features') or []) if (f.get('label') or '').strip()][:4]
    n = len(feats)
    if n:
        colw = (DW - 60) / n
        for i, ft in enumerate(feats):
            ccx = 30 + colw * (i + 0.5)
            cy = 1085
            disc(img, ccx, cy, 70, acc)
            disc(img, ccx, cy, 58, T['disc'])
            ic = icons[i] if icons and i < len(icons) and icons[i] else None
            if ic:
                try:
                    im = Image.open(io.BytesIO(ic)).convert('RGBA')
                    sz = S(82)
                    im = im.resize((sz, sz), Image.LANCZOS)
                    img.paste(im, (S(ccx) - sz // 2, S(cy) - sz // 2), im)
                except Exception:  # noqa
                    pass
            lab = ft['label'].strip().upper()
            fs = 28
            f = font('b', S(fs))
            lines = wrap2(lab, f, S(colw - 34))
            while max(twidth(l, f) for l in lines) > S(colw - 28) and fs > 16:
                fs -= 1
                f = font('b', S(fs))
            for j, l in enumerate(lines):
                draw_text(img, (S(ccx), S(1168 + j * (fs + 4))), l, f, T['label'], anchor='m')
            if i:
                line(img, 30 + colw * i, 1018, 30 + colw * i, 1224, 3, T['div'])

    # ---- footer
    company = (spec.get('company') or '').strip().upper()
    tagline = (spec.get('tagline') or '').strip()
    phones = [p.strip() for p in (spec.get('phones') or []) if p and p.strip()][:3]
    webs = [w.strip() for w in (spec.get('websites') or []) if w and w.strip()][:3]
    FY = 1258
    ImageDraw.Draw(img).rectangle([0, S(FY), img.width, img.height], fill=T['bar'])
    if company or tagline:
        poly(img, [(0, FY), (560, FY), (515, DH), (0, DH)], T['barleft'])
        poly(img, [(556, FY), (572, FY), (527, DH), (511, DH)], acc)
        globe(img, 62, 1306, 26, acc)
        if company:
            sz = fit_font('b', company, 360, 34, 18)
            draw_text(img, (S(110), S(1272)), company, font('b', S(sz)), acc)
        if tagline:
            sz = fit_font('r', tagline, 390, 21, 12)
            draw_text(img, (S(110), S(1312)), tagline, font('r', S(sz)), (255, 255, 255))
        line(img, 110, 1340, 200, 1340, 3, acc)
    right0 = 590 if (company or tagline) else 40
    if phones or webs:
        two = bool(phones and webs)
        if phones:
            px = right0 + 40 if two else 540 - 90
            pitch = 30
            y0 = 1305 - (len(phones) - 1) * pitch / 2
            for i, p in enumerate(phones):
                cy = y0 + i * pitch
                phone_icon(img, px, cy, 20, acc)
                sz = fit_font('b', p, 215, 22, 14)
                draw_text(img, (S(px + 24), S(cy) - font('b', S(sz)).size * 0.62), p, font('b', S(sz)), (255, 255, 255))
        if two:
            line(img, 838, 1280, 838, 1332, 2, (120, 120, 120))
        if webs:
            wx = 872 if two else 540 - 60
            pitch = 30
            y0 = 1305 - (len(webs) - 1) * pitch / 2
            for i, w in enumerate(webs):
                cy = y0 + i * pitch
                if i == 0:
                    globe(img, wx, cy, 13, acc)
                sz = fit_font('b', w, 175 if two else 300, 21, 12)
                draw_text(img, (S(wx + 26), S(cy) - font('b', S(sz)).size * 0.62), w, font('b', S(sz)), (255, 255, 255))
    out = io.BytesIO()
    img.save(out, 'JPEG', quality=93, subsampling=0)
    return out.getvalue()

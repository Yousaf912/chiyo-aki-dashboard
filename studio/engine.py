"""Photo studio engine: makes a car photo look professional.

Steps: read the picture -> measure it -> fix light/colour/sharpness -> cut the car out (rembg when installed,
OpenCV GrabCut otherwise) -> find the number plate and put the company logo on it -> place the car on a generated
studio scene with shadow and reflection. Pictures that are not a clear outside view of a whole car (interior,
details, cropped cars) only get the light/colour fix, so a bad cut-out never reaches the output.
Everything here is plain OpenCV/NumPy on uint8 pictures."""
import hashlib
import math
import cv2
import numpy as np

MAX_EDGE = 2400
# Ready-made studio backgrounds, all drawn in code: wall colour (top, bottom), floor colour (near the wall, near the viewer),
# light glow behind the car, and whether the scene is dark (shadows and reflection are tuned to it).
SCENES = {
    'grey':     dict(wall=((238, 240, 242), (214, 218, 222)), floor=((226, 229, 232), (170, 175, 181)), glow=0.07, dark=False),
    'sky':      dict(wall=((234, 243, 251), (200, 219, 238)), floor=((218, 231, 244), (160, 186, 214)), glow=0.07, dark=False),
    'beige':    dict(wall=((248, 243, 234), (228, 217, 200)), floor=((236, 227, 212), (186, 170, 148)), glow=0.07, dark=False),
    'mint':     dict(wall=((236, 247, 242), (203, 227, 217)), floor=((222, 238, 231), (164, 195, 183)), glow=0.07, dark=False),
    'lavender': dict(wall=((243, 240, 250), (219, 212, 238)), floor=((231, 226, 244), (177, 168, 207)), glow=0.07, dark=False),
    'peach':    dict(wall=((253, 241, 232), (240, 214, 195)), floor=((244, 226, 212), (205, 170, 145)), glow=0.07, dark=False),
    'graphite': dict(wall=((74, 78, 86), (34, 36, 40)), floor=((46, 48, 53), (22, 23, 26)), glow=0.10, dark=True),
    'navy':     dict(wall=((38, 62, 104), (12, 22, 44)), floor=((20, 34, 64), (8, 14, 28)), glow=0.10, dark=True),
    'wine':     dict(wall=((104, 40, 52), (40, 14, 22)), floor=((60, 22, 30), (24, 8, 12)), glow=0.09, dark=True),
    'forest':   dict(wall=((38, 84, 70), (12, 36, 30)), floor=((22, 52, 44), (9, 22, 19)), glow=0.09, dark=True),
}
STYLES = ('auto', 'clean', 'white', 'dark', 'brand', 'photo', 'dz') + tuple(SCENES)   # photo = a background picture you supply (posters)
RATIOS = {'4:5': (1600, 2000), '16:9': (1920, 1080), '1:1': (1600, 1600), 'poster': (1620, 2025)}
DESIGN = {'bg': None, 'dark': False}   # a poster design draws its own backdrop (set by the poster route while it holds the lock)
POSTER = {'top': 0.30, 'floor': 0.735, 'max_h': 0.42, 'width': 0.95}   # where the car goes on a poster (share of the height)

_segmenter = None          # optional function(bgr) -> uint8 mask 0..255 (tests and rembg plug in here)
_rembg = {'tried': False, 'fn': None}
_cache = {}                # sha1 -> (mask, engine) so moving the plate box does not repeat the slow cut-out


def set_segmenter(fn):
    global _segmenter
    _segmenter = fn
    _cache.clear()


def rembg_available():
    if _rembg['tried']:
        return _rembg['fn'] is not None
    _rembg['tried'] = True
    try:
        from rembg import new_session, remove  # type: ignore
        from PIL import Image
        sess = new_session('isnet-general-use')

        def run(bgr):
            pil = Image.fromarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
            out = remove(pil, session=sess, only_mask=True)
            return np.array(out.convert('L'), dtype=np.uint8)
        _rembg['fn'] = run
    except Exception:
        _rembg['fn'] = None
    return _rembg['fn'] is not None


# ------------------------------------------------------------------ reading and measuring
def decode(data):
    im = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)  # EXIF rotation is applied by OpenCV
    if im is None:
        raise ValueError('That file is not a picture OpenCV can read.')
    h, w = im.shape[:2]
    if max(h, w) > MAX_EDGE:
        s = MAX_EDGE / max(h, w)
        im = cv2.resize(im, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
    return im


def decode_logo(data):
    """Logo as BGRA plus the colour of its background when it has no transparency."""
    im = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
    if im is None:
        raise ValueError('The logo could not be read.')
    if im.ndim == 2:
        im = cv2.cvtColor(im, cv2.COLOR_GRAY2BGR)
    has_alpha = im.shape[2] == 4 and int(im[:, :, 3].min()) < 250
    if im.shape[2] == 3:
        im = cv2.cvtColor(im, cv2.COLOR_BGR2BGRA)
    h, w = im.shape[:2]
    if max(h, w) > 1200:
        s = 1200 / max(h, w)
        im = cv2.resize(im, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
    bg = None
    if not has_alpha:
        c = np.concatenate([im[:4, :4, :3].reshape(-1, 3), im[:4, -4:, :3].reshape(-1, 3), im[-4:, :4, :3].reshape(-1, 3), im[-4:, -4:, :3].reshape(-1, 3)])
        bg = tuple(int(v) for v in np.median(c, axis=0))
    return {'img': im, 'alpha': has_alpha, 'bg': bg}


def measure(im):
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    lo, med, hi = np.percentile(g, [1, 50, 99])
    small = cv2.resize(g, (0, 0), fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA) if g.shape[1] > 1200 else g
    lap = cv2.Laplacian(small, cv2.CV_32F)
    noise = float(np.median(np.abs(lap - np.median(lap))) / 0.6745) / 4.5   # rough sigma estimate
    return {'lo': float(lo), 'med': float(med), 'hi': float(hi), 'sharp': float(lap.var()), 'noise': noise}


def _noise(im):
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    if g.shape[1] > 1200:
        g = cv2.resize(g, (0, 0), fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    lap = cv2.Laplacian(g, cv2.CV_32F)
    return float(np.median(np.abs(lap - np.median(lap))) / 0.6745) / 4.5


def enhance(im, m):
    """Light, colour, noise and sharpness. Gentle on purpose: the car must still look like the real car."""
    lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB)
    L, A, B = cv2.split(lab)
    lo, hi = m['lo'], m['hi']
    lut = np.arange(256, dtype=np.float32)
    if hi - lo < 215:                                    # flat picture: stretch towards the full range
        lo2, hi2 = max(0.0, lo - 6), min(255.0, hi + 6)
        lut = (lut - lo2) * (250.0 - 6.0) / max(hi2 - lo2, 1.0) + 6.0
    lut = np.clip(lut, 0, 255)
    mid = float(lut[int(np.clip(m['med'], 0, 255))])
    gamma = float(np.clip(math.log(122 / 255) / math.log(max(mid, 1) / 255), 0.72, 1.35))   # brings the middle tone near 122
    lut = np.clip(255.0 * (lut / 255.0) ** gamma, 0, 255).astype(np.uint8)
    L = cv2.LUT(L, lut)
    cl = cv2.createCLAHE(clipLimit=1.6, tileGridSize=(8, 8)).apply(L)
    L = cv2.addWeighted(L, 0.6, cl, 0.4, 0)
    # a small part of the colour cast is removed (cars have real colours, so only a little)
    da, db = float(A.mean()) - 128.0, float(B.mean()) - 128.0
    A = cv2.add(A, int(round(-np.clip(da * 0.3, -5, 5))))
    B = cv2.add(B, int(round(-np.clip(db * 0.3, -5, 5))))
    out = cv2.cvtColor(cv2.merge([L, A, B]), cv2.COLOR_LAB2BGR)
    hsv = cv2.cvtColor(out, cv2.COLOR_BGR2HSV)
    hsv[:, :, 1] = cv2.convertScaleAbs(hsv[:, :, 1], alpha=1.08)
    out = cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)
    noise = _noise(out)                                  # measured after the tone change, which also lifts the noise
    m['noise_after'] = noise
    if noise > 2.4:
        out = cv2.fastNlMeansDenoisingColored(out, None, 3 if noise < 5 else 5, 3, 5, 15)
    amount = 0.85 if m['sharp'] < 60 else 0.55
    blur = cv2.GaussianBlur(out, (0, 0), 1.3)
    return cv2.addWeighted(out, 1 + amount, blur, -amount, 0)


# ------------------------------------------------------------------ cut-out
def _grabcut(im):
    h, w = im.shape[:2]
    s = 640 / max(h, w) if max(h, w) > 640 else 1.0
    sm = cv2.resize(im, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA) if s < 1 else im.copy()
    sh, sw = sm.shape[:2]
    mask = np.full((sh, sw), cv2.GC_PR_BGD, np.uint8)
    x0, y0, x1, y1 = int(sw * 0.07), int(sh * 0.12), int(sw * 0.93), int(sh * 0.92)
    mask[y0:y1, x0:x1] = cv2.GC_PR_FGD
    cx0, cx1, cy0, cy1 = int(sw * 0.3), int(sw * 0.7), int(sh * 0.4), int(sh * 0.75)
    mask[cy0:cy1, cx0:cx1] = cv2.GC_FGD
    mask[:int(sh * 0.04), :] = cv2.GC_BGD
    mask[:, :int(sw * 0.02)] = cv2.GC_BGD
    mask[:, int(sw * 0.98):] = cv2.GC_BGD
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(sm, mask, None, bgd, fgd, 4, cv2.GC_INIT_WITH_MASK)
    out = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    return cv2.resize(out, (w, h), interpolation=cv2.INTER_LINEAR)


def raw_mask(im, key):
    if key in _cache:
        return _cache[key]
    if _segmenter is not None:
        out = (_segmenter(im), 'custom')
    elif rembg_available():
        small = im
        if max(im.shape[:2]) > 1600:
            s = 1600 / max(im.shape[:2])
            small = cv2.resize(im, (round(im.shape[1] * s), round(im.shape[0] * s)), interpolation=cv2.INTER_AREA)
        mk = _rembg['fn'](small)
        out = (cv2.resize(mk, (im.shape[1], im.shape[0]), interpolation=cv2.INTER_LINEAR), 'rembg')
    else:
        out = (_grabcut(im), 'basic')
    if len(_cache) >= 6:
        _cache.pop(next(iter(_cache)))
    _cache[key] = out
    return out


def refine_mask(mask):
    """Clean the matte: keep only the car (text, logos and other pieces around it are dropped), close glass gaps,
    fill holes, soften the edge. Returns (alpha, solidity, share of the cut-out that was dropped)."""
    h, w = mask.shape
    b = (mask > 127).astype(np.uint8) * 255
    k1 = max(3, int(w * 0.008)) | 1
    b1 = cv2.morphologyEx(b, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k1, k1)))
    n, lab, stats, cent = cv2.connectedComponentsWithStats(b1, connectivity=8)
    if n <= 1:
        return np.zeros_like(mask), None, 0.0
    big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    x, y, bw, bh = [int(v) for v in stats[big][:4]]
    keep = lab == big
    for i in range(1, n):                                   # small parts that sit inside the car's own box (mirrors, antenna) stay
        if i == big:
            continue
        cx, cy = cent[i]
        if x - 0.03 * bw <= cx <= x + 1.03 * bw and y - 0.03 * bh <= cy <= y + 1.03 * bh and stats[i, cv2.CC_STAT_AREA] >= 0.002 * stats[big, cv2.CC_STAT_AREA]:
            keep |= lab == i
    total = float(stats[1:, cv2.CC_STAT_AREA].sum())
    dropped = 1.0 - float(keep.sum()) / max(total, 1.0)
    keep = keep.astype(np.uint8) * 255
    k = max(3, int(w * 0.022)) | 1
    keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    cnts, _ = cv2.findContours(keep, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    filled = np.zeros_like(keep)
    cv2.drawContours(filled, cnts, -1, 255, cv2.FILLED)
    filled = cv2.morphologyEx(filled, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    solid = None
    if cnts:
        hull = cv2.convexHull(np.concatenate(cnts))
        solid = float(cv2.countNonZero(filled)) / max(cv2.contourArea(hull), 1.0)
    filled = cv2.erode(filled, np.ones((3, 3), np.uint8))
    return cv2.GaussianBlur(filled, (0, 0), 1.2), solid, dropped


def judge(alpha, solid, shape, strict=False):
    """Is this a clear outside picture of one whole car? Returns (ok, reason, bbox)."""
    h, w = shape[:2]
    ys, xs = np.where(alpha > 40)
    if len(xs) < 50:
        return False, 'no car could be separated from the background', None
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    bw, bh = x1 - x0 + 1, y1 - y0 + 1
    frac = cv2.countNonZero((alpha > 127).astype(np.uint8)) / float(w * h)
    mx, my = w * 0.012, h * 0.012
    if x0 <= mx or x1 >= w - 1 - mx or y0 <= my:
        return False, 'the car touches the edge of the picture (it is cut off)', (x0, y0, bw, bh)
    if bw < 0.34 * w:
        return False, 'the car is too small in the picture', (x0, y0, bw, bh)
    if frac < 0.10 or frac > 0.92:
        return False, 'the car shape is not clear', (x0, y0, bw, bh)
    asp = bw / float(bh)
    if asp < 1.05 or asp > 5.0:
        return False, 'this does not look like a view of a whole car', (x0, y0, bw, bh)
    if strict and (y0 + bh) < h * 0.5:
        return False, 'the basic cut-out could not find the car', (x0, y0, bw, bh)
    if solid is not None and solid < (0.88 if strict else 0.74):
        return False, 'the cut-out came out rough', (x0, y0, bw, bh)
    return True, '', (x0, y0, bw, bh)


# ------------------------------------------------------------------ number plate
def _order(pts):
    pts = np.array(pts, np.float32)
    s = pts.sum(axis=1)
    d = np.diff(pts, axis=1).ravel()
    return np.array([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]], np.float32)  # TL TR BR BL


def _region(mask, exp):
    """The connected area of `mask` that overlaps `exp` most, filled, as a rotated rectangle (or None)."""
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    best, ov = 0, 0
    for i in range(1, n):
        o = cv2.countNonZero(cv2.bitwise_and((lab == i).astype(np.uint8) * 255, exp))
        if o > ov:
            best, ov = i, o
    if not best:
        return None
    comp = (lab == best).astype(np.uint8) * 255
    cnts, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    c = max(cnts, key=cv2.contourArea)
    (ax, ay), (aw, ah), aang = cv2.minAreaRect(c)
    if aw < ah:
        aw, ah = ah, aw
        aang += 90
    aang = ((aang + 45) % 90) - 45
    return (ax, ay), (aw, ah), aang, cv2.contourArea(c)


def _snap(g, rect, shape):
    """Grows the text blob to the whole plate: the uniform bright (or dark) area around the characters.
    First by a two-level split of the neighbourhood; if the plate is joined to a similar body colour, by colour closeness."""
    sh, sw = shape
    (cx, cy), (rw, rh), ang = rect
    win = ((cx, cy), (rw * 2.4, rh * 2.6), ang)
    wp = cv2.boxPoints(win).astype(np.int32)
    x, y, bw, bh = cv2.boundingRect(wp)
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + bw, sw), min(y + bh, sh)
    if x1 - x0 < 12 or y1 - y0 < 8:
        return None
    sub = g[y0:y1, x0:x1]
    exp = np.zeros(sub.shape, np.uint8)
    cv2.fillConvexPoly(exp, (cv2.boxPoints(((cx - x0, cy - y0), (rw * 1.25, rh * 1.5), ang))).astype(np.int32), 255)
    okay = lambda r: r is not None and r[3] / max(r[1][0] * r[1][1], 1) >= 0.7 and 0.9 * rw * rh <= r[1][0] * r[1][1] <= 5.0 * rw * rh
    _, bin_ = cv2.threshold(sub, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    if cv2.countNonZero(cv2.bitwise_and(bin_, exp)) < 0.5 * cv2.countNonZero(exp):
        bin_ = cv2.bitwise_not(bin_)                        # the plate background is the darker one (dark plate)
    r = _region(cv2.morphologyEx(bin_, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)), exp)
    if not okay(r):                                         # plate and body have a similar colour: follow the plate colour
        vals = sub[exp > 0]
        bright = float(np.mean(vals)) >= float(np.median(sub))
        ref = float(np.percentile(vals, 78 if bright else 22))
        close = (np.abs(sub.astype(np.float32) - ref) <= 20).astype(np.uint8) * 255
        close = cv2.morphologyEx(close, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))   # thin dark frames keep plate and body apart
        r = _region(close, exp)
        if not okay(r):
            return None
    (ax, ay), (aw, ah), aang, _ = r
    return ((ax + x0, ay + y0), (aw, ah), aang)


def find_plate(im, bbox=None):
    """Looks for the characters of a plate (a row of small vertical strokes), then grows the box to the whole plate.
    Returns {'quad': [[x,y]*4], 'score': 0..1} or None. The person can always correct the box on screen."""
    h, w = im.shape[:2]
    s = 1000.0 / w if w > 1000 else 1.0
    sm = cv2.resize(im, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA) if s < 1 else im
    sh, sw = sm.shape[:2]
    g = cv2.cvtColor(sm, cv2.COLOR_BGR2GRAY)
    gs = cv2.bilateralFilter(g, 7, 40, 40)
    gx = cv2.convertScaleAbs(np.abs(cv2.Sobel(gs, cv2.CV_16S, 1, 0, ksize=3)))
    _, th = cv2.threshold(gx, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    roi = np.zeros((sh, sw), np.uint8)
    if bbox:
        bx, by, bw, bh = [v * s for v in bbox]
        roi[int(by + bh * 0.35):int(by + bh * 1.02), int(bx):int(bx + bw)] = 255
    else:
        roi[int(sh * 0.25):, :] = 255
    th = cv2.bitwise_and(th, roi)
    kw = max(9, int(sw * 0.014))
    th = cv2.morphologyEx(th, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (kw, 7)))
    th = cv2.morphologyEx(th, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (7, 3)))
    cnts, _ = cv2.findContours(th, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    best, best_score = None, 0.0
    ref = float(bbox[2] * s) if bbox else sw * 0.5
    for c in cnts:
        (cx, cy), (rw, rh), ang = cv2.minAreaRect(c)
        if rw < rh:
            rw, rh = rh, rw
            ang += 90
        ang = ((ang + 45) % 90) - 45
        if rh < 5 or abs(ang) > 28 or not (2.0 <= rw / rh <= 12) or not (0.035 * ref <= rw <= (0.36 if bbox else 0.6) * ref):
            continue
        if cv2.contourArea(c) / max(rw * rh, 1.0) < 0.45:
            continue
        snapped = _snap(g, ((cx, cy), (rw, rh), ang), (sh, sw))
        if snapped is None:                                              # no clean plate edge: use the blob with a margin
            (px, py), (pw, ph), pa = (cx, cy), (rw * 1.22, rh * 1.55), ang
            src = 0
        else:
            (px, py), (pw, ph), pa = snapped
            src = 1
        ratio = pw / max(ph, 1)
        if not (1.7 <= ratio <= 6.5):
            continue
        box = cv2.boxPoints(((px, py), (pw, ph), pa)).astype(np.int32)
        m = np.zeros((sh, sw), np.uint8)
        cv2.fillConvexPoly(m, box, 255)
        ring = cv2.subtract(cv2.dilate(m, np.ones((15, 15), np.uint8)), m)
        if cv2.countNonZero(ring) < 40:
            continue
        mean_in, _ = cv2.meanStdDev(g, mask=m)
        mean_out, _ = cv2.meanStdDev(g, mask=ring)
        dens = float(cv2.mean(gx, mask=m)[0]) / 255.0
        contrast = abs(float(mean_in[0][0]) - float(mean_out[0][0])) / 255.0
        sc = 0.34 * min(dens * 7, 1.0) + 0.24 * min(contrast * 4, 1.0) + 0.14 * min(float(mean_in[0][0]) / 255.0 * 1.6, 1.0) + 0.10 * src
        sc += 0.12 * (1.0 - min(abs(math.log(ratio / 3.3)) / 0.9, 1.0))
        if bbox:                                                         # plates sit low and near the middle of the car
            rel_y = (py - bbox[1] * s) / max(bbox[3] * s, 1)
            rel_x = abs(px - (bbox[0] + bbox[2] / 2) * s) / max(bbox[2] * s, 1)
            sc *= 1.0 if (0.45 <= rel_y <= 1.0 and rel_x < 0.3) else 0.6
        else:
            rel_x = abs(px - sw / 2) / sw
            sc *= 1.0 if rel_x < 0.3 else 0.75
        if sc > best_score:
            best_score, best = sc, ((px, py), (pw, ph), pa)
    if not best or best_score < 0.40:
        return None
    quad = _order(cv2.boxPoints(best)) / s
    return {'quad': quad.tolist(), 'score': round(min(best_score, 1.0), 2)}


def box_to_quad(box, shape):
    """The editor box {cx,cy,w,h,angle} (fractions of the picture, angle in degrees) -> 4 corner points."""
    h, w = shape[:2]
    rect = ((box['cx'] * w, box['cy'] * h), (max(box['w'] * w, 4), max(box['h'] * h, 3)), float(box.get('angle', 0)))
    return _order(cv2.boxPoints(rect))


def quad_to_box(quad, shape):
    h, w = shape[:2]
    q = np.array(quad, np.float32)
    (cx, cy), (rw, rh), ang = cv2.minAreaRect(q)
    if rw < rh:
        rw, rh = rh, rw
        ang += 90
    ang = ((ang + 90) % 180) - 90
    if ang > 45:
        ang -= 90
    if ang < -45:
        ang += 90
    return {'cx': round(cx / w, 4), 'cy': round(cy / h, 4), 'w': round(rw / w, 4), 'h': round(rh / h, 4), 'angle': round(float(ang), 1)}


def make_card(logo, plate_bgr, w, h):
    """The picture that goes on the plate: the logo centred on a plate-sized card."""
    L = logo['img']
    lum = lambda c: 0.114 * c[0] + 0.587 * c[1] + 0.299 * c[2]
    if logo['bg'] is not None:
        fill = logo['bg']
    else:
        fill = tuple(int(v) for v in np.percentile(plate_bgr.reshape(-1, 3), 80, axis=0)) if plate_bgr is not None and plate_bgr.size else (240, 240, 240)
        lm = L[:, :, :3][L[:, :, 3] > 128]
        mean_logo = np.mean(lm, axis=0) if len(lm) else np.array([0, 0, 0])
        if abs(lum(fill) - lum(mean_logo)) < 70:
            fill = (245, 245, 245) if lum(mean_logo) < 140 else (30, 30, 30)
    card = np.empty((h, w, 3), np.uint8)
    card[:] = fill
    mg = 0.10
    aw, ah = w * (1 - 2 * mg), h * (1 - 2 * mg)
    s = min(aw / L.shape[1], ah / L.shape[0])
    lw, lh = max(1, int(L.shape[1] * s)), max(1, int(L.shape[0] * s))
    Ls = cv2.resize(L, (lw, lh), interpolation=cv2.INTER_AREA)
    x0, y0 = (w - lw) // 2, (h - lh) // 2
    a = Ls[:, :, 3:4].astype(np.float32) / 255.0 if logo['alpha'] else np.ones((lh, lw, 1), np.float32)
    roi = card[y0:y0 + lh, x0:x0 + lw].astype(np.float32)
    card[y0:y0 + lh, x0:x0 + lw] = (Ls[:, :, :3].astype(np.float32) * a + roi * (1 - a)).astype(np.uint8)
    edge = (40, 40, 40) if lum(fill) > 90 else (200, 200, 200)
    cv2.rectangle(card, (0, 0), (w - 1, h - 1), edge, max(1, int(h * 0.035)), cv2.LINE_AA)
    return card


def cover_plate(im, quad, logo):
    """Puts the logo on the plate: same size, angle and light as the plate."""
    h, w = im.shape[:2]
    q = np.array(quad, np.float32)
    c = q.mean(axis=0)
    q = c + (q - c) * 1.14                                          # a little bigger so the old edges are hidden
    q[:, 0] = np.clip(q[:, 0], 0, w - 1)
    q[:, 1] = np.clip(q[:, 1], 0, h - 1)
    tw = max(int(np.linalg.norm(q[1] - q[0])), 12)
    th = max(int(np.linalg.norm(q[3] - q[0])), 6)
    pm = np.zeros((h, w), np.uint8)
    cv2.fillConvexPoly(pm, q.astype(np.int32), 255)
    x, y, bw, bh = cv2.boundingRect(pm)
    patch = im[y:y + bh, x:x + bw]
    pmask = pm[y:y + bh, x:x + bw]
    card = make_card(logo, patch[pmask > 0] if pmask.any() else None, tw, th)
    src = np.array([[0, 0], [tw - 1, 0], [tw - 1, th - 1], [0, th - 1]], np.float32)
    M = cv2.getPerspectiveTransform(src, q)
    warped = cv2.warpPerspective(card, M, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    soft = cv2.GaussianBlur(pm, (0, 0), 0.8).astype(np.float32)[:, :, None] / 255.0
    light = cv2.GaussianBlur(im, (0, 0), max(2.0, th * 0.5)).astype(np.float32)   # keeps the plate's light and shade
    mixed = warped.astype(np.float32) * 0.9 + light * 0.1
    out = im.astype(np.float32) * (1 - soft) + mixed * soft
    return np.clip(out, 0, 255).astype(np.uint8)


# ------------------------------------------------------------------ studio scene
def _hex(c, default=(33, 111, 242)):
    try:
        c = c.lstrip('#')
        return (int(c[4:6], 16), int(c[2:4], 16), int(c[0:2], 16))
    except Exception:
        return default


def is_dark(style):
    if style == 'dz':
        return DESIGN['dark']
    return SCENES[style]['dark'] if style in SCENES else style in ('dark', 'brand')


def pick_style(car_bgr, alpha):
    """Light cars look best on a dark showroom, dark or colourful cars on a white studio."""
    m = alpha > 160
    if m.sum() < 100:
        return 'white'
    px = car_bgr[m]
    g = float(np.mean(px @ np.array([0.114, 0.587, 0.299])))
    return 'dark' if g > 150 else 'white'


def background(style, W, H, horizon, cx, car_w, accent, tint=None):
    if style == 'dz' and DESIGN['bg']:
        return cv2.cvtColor(np.asarray(DESIGN['bg'](W, H)), cv2.COLOR_RGB2BGR)
    if style == 'dz':
        style = 'white'
    sw, sh = W // 4, H // 4
    yy = (np.arange(sh, dtype=np.float32) + 0.5) / sh
    xx = (np.arange(sw, dtype=np.float32) + 0.5) / sw
    X, Y = np.meshgrid(xx, yy)
    hz = horizon / H
    t = np.clip((Y - (hz - 0.09)) / 0.18, 0, 1)
    t = t * t * (3 - 2 * t)                                          # wall -> floor with a soft curve (no hard line)
    d2 = ((X - cx / W) / (car_w / W * 0.95)) ** 2 + ((Y - hz) / 0.38) ** 2
    glow = np.exp(-d2 * 1.4)
    if style in SCENES:
        sc = SCENES[style]
        wt, wb = (np.array(c, np.float32) / 255.0 for c in sc['wall'])
        ft, fb = (np.array(c, np.float32) / 255.0 for c in sc['floor'])
        u = np.clip(Y / max(hz, 1e-3), 0, 1)[:, :, None]
        v = np.clip((Y - hz) / max(1 - hz, 1e-3), 0, 1)[:, :, None]
        wallc = wt[None, None, :] * (1 - u) + wb[None, None, :] * u
        floorc = ft[None, None, :] * (1 - v) + fb[None, None, :] * v
        spot = np.exp(-(((X - cx / W) / 0.45) ** 2 + ((Y - 0.30) / 0.36) ** 2))[:, :, None]
        rgb = wallc * (1 - t[:, :, None]) + floorc * t[:, :, None]
        rgb = rgb + (0.16 if sc['dark'] else 0.05) * spot * (1 - t[:, :, None]) + sc['glow'] * glow[:, :, None]
        bgr = np.clip(rgb[:, :, ::-1], 0, 1)
    elif style == 'white':
        wall = 0.965 - 0.07 * np.clip(Y / max(hz, 1e-3), 0, 1)
        floor = 0.93 - 0.17 * np.clip((Y - hz) / max(1 - hz, 1e-3), 0, 1)
        lum = wall * (1 - t) + floor * t + 0.05 * glow
        if tint is not None:                                         # a light colour: soft blue, beige, mint ...
            col = np.array(tint, np.float32) / 255.0
            bgr = np.clip(lum[:, :, None] * col[None, None, :] * 1.03, 0, 1)
        else:
            bgr = np.stack([lum * 1.0, lum * 0.995, lum * 0.985], axis=2)
    elif style == 'dark':
        wall = 0.07 + 0.09 * (1 - np.clip(Y / max(hz, 1e-3), 0, 1))
        floor = 0.055 + 0.05 * np.clip((Y - hz) / max(1 - hz, 1e-3), 0, 1)
        spot = np.exp(-(((X - cx / W) / 0.42) ** 2 + ((Y - 0.30) / 0.34) ** 2))
        lum = wall * (1 - t) + floor * t + 0.20 * spot * (1 - t) + 0.09 * glow
        bgr = np.stack([lum * 1.06, lum * 1.0, lum * 0.97], axis=2)
    else:                                                            # brand colour
        a = np.array(accent, np.float32) / 255.0
        wall = 0.78 - 0.30 * np.clip(Y / max(hz, 1e-3), 0, 1)
        floor = 0.42 - 0.22 * np.clip((Y - hz) / max(1 - hz, 1e-3), 0, 1)
        lum = wall * (1 - t) + floor * t + 0.16 * glow
        bgr = np.clip(a[None, None, :] * lum[:, :, None] + (lum[:, :, None] ** 3) * 0.25, 0, 1)
    bg = np.clip(bgr * 255.0, 0, 255).astype(np.uint8)
    bg = cv2.resize(bg, (W, H), interpolation=cv2.INTER_CUBIC)
    vw, vh = max(W // 8, 8), max(H // 8, 8)                           # the vignette is smooth: made small, then enlarged
    vig = np.zeros((vh, vw), np.float32)
    cv2.circle(vig, (vw // 2, int(vh * 0.55)), int(max(vw, vh) * 0.78), 1.0, -1)
    vig = cv2.GaussianBlur(vig, (0, 0), max(vw, vh) * 0.12)
    vig = cv2.resize(vig, (W, H), interpolation=cv2.INTER_CUBIC)
    gain = 0.80 + 0.20 * vig
    bg = np.clip(bg.astype(np.float32) * gain[:, :, None], 0, 255).astype(np.uint8)
    noise = np.random.default_rng(7).normal(0, 1.4, (H, W, 1)).astype(np.float32)   # tiny grain: hides banding
    return np.clip(bg.astype(np.float32) + noise, 0, 255).astype(np.uint8)


def decontaminate(im, alpha):
    """Edge pixels keep some of the old background colour; replace them with the colour of the car just inside."""
    core = (alpha > 250).astype(np.uint8) * 255
    core = cv2.erode(core, np.ones((5, 5), np.uint8))
    f = im.astype(np.float32) * (core[:, :, None] / 255.0)
    num = cv2.GaussianBlur(f, (0, 0), 4)
    den = cv2.GaussianBlur(core.astype(np.float32) / 255.0, (0, 0), 4)[:, :, None]
    spread = num / np.maximum(den, 1e-3)
    edge = ((alpha > 0) & (alpha < 250)).astype(np.float32)
    edge = cv2.GaussianBlur(edge, (0, 0), 1.5)[:, :, None]
    out = im.astype(np.float32) * (1 - edge) + spread * edge
    return np.clip(out, 0, 255).astype(np.uint8)


def darken_glass(fg, al):
    """Windows show the old street, buildings and signs. Find them (areas inside the dark window frames, in the upper
    half of the car) and make them dark glass, so nothing of the old background is left. Returns (picture, share)."""
    H, W = al.shape
    M = al > 200
    if not M.any():
        return fg, 0.0
    gray = cv2.cvtColor(fg, cv2.COLOR_BGR2GRAY)
    dark = ((gray < 62) & M).astype(np.uint8) * 255
    kd = max(3, int(W * 0.004)) | 1
    dd = cv2.dilate(dark, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kd, kd)))
    free = (M & (dd == 0)).astype(np.uint8) * 255
    n, lab, st, cent = cv2.connectedComponentsWithStats(free, connectivity=4)
    outside = cv2.dilate((~M).astype(np.uint8) * 255, np.ones((5, 5), np.uint8)) > 0
    hsv = cv2.cvtColor(fg, cv2.COLOR_BGR2HSV)
    area_m = float(M.sum())
    glass = np.zeros((H, W), np.uint8)
    for i in range(1, n):
        a = st[i, cv2.CC_STAT_AREA]
        if a < 0.010 * area_m or st[i, cv2.CC_STAT_WIDTH] < 0.08 * W:                               # lamps and badges are smaller than windows
            continue
        if cent[i][1] > 0.50 * H or st[i, cv2.CC_STAT_TOP] + st[i, cv2.CC_STAT_HEIGHT] > 0.62 * H:   # windows are in the upper part
            continue
        comp = lab == i
        if float(hsv[:, :, 1][comp].mean()) > 105:                                                  # strongly coloured (tail lights, red or orange parts): not glass
            continue
        if (comp & outside).any():                                                                 # joined to the outside edge: body, not glass
            continue
        glass[comp] = 255
    if not glass.any():
        return fg, 0.0
    cnts, _ = cv2.findContours(glass, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(glass, cnts, -1, 255, cv2.FILLED)
    glass = cv2.dilate(glass, np.ones((3, 3), np.uint8))
    glass = cv2.bitwise_and(glass, M.astype(np.uint8) * 255)
    soft = cv2.GaussianBlur(glass, (0, 0), 1.4).astype(np.float32)[:, :, None] / 255.0
    ys = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
    slate = (1 - ys) * np.array([66, 58, 52], np.float32) + ys * np.array([24, 21, 19], np.float32)      # dark glass, lighter at the top
    blur = cv2.GaussianBlur(fg, (0, 0), max(3.0, W * 0.006)).astype(np.float32)
    dark_glass = blur * 0.13 + slate * 0.87
    out = fg.astype(np.float32) * (1 - soft) + dark_glass * soft
    return np.clip(out, 0, 255).astype(np.uint8), float(cv2.countNonZero(glass)) / area_m


def ground_line(al):
    """Where the tyres touch the floor. Returns x1, y1, x2, y2 (picture of the car, y down). In a 3/4 view the near tyre
    is lower than the far one, so the floor line is tilted; shadow and reflection follow it."""
    nh, nw = al.shape
    solid = al > 127
    has = solid.any(axis=0)
    last = np.where(has, nh - 1 - np.argmax(solid[::-1, :], axis=0), -1).astype(np.int32)
    r = max(6, int(0.06 * nw))
    peaks = []
    for x in range(nw):
        if last[x] < 0:
            continue
        lo, hi = max(0, x - r), min(nw, x + r + 1)
        if last[x] == last[lo:hi].max() and (not peaks or x - peaks[-1][0] > r):
            peaks.append((x, int(last[x])))
    if not peaks:
        return 0.2 * nw, float(nh - 1), 0.8 * nw, float(nh - 1)
    p1 = max(peaks, key=lambda p: p[1])
    cands = [p for p in peaks if abs(p[0] - p1[0]) >= 0.25 * nw and p[1] >= p1[1] - 0.34 * nh]
    if not cands:
        return 0.2 * nw, float(p1[1]), 0.8 * nw, float(p1[1])
    p2 = max(cands, key=lambda p: p[1])
    (xa, ya), (xb, yb) = sorted([p1, p2])
    if abs(math.degrees(math.atan2(yb - ya, max(xb - xa, 1)))) > 38:
        return float(xa), float(p1[1]), float(xb), float(p1[1])
    return float(xa), float(ya), float(xb), float(yb)


def photo_background(data, W, H, fx=0.5, zoom=1.0, gy=None, floor_y=None):
    """A background photo cut to the poster shape. fx = where the crop is centred (share of the picture's width), so the road or the
    floor is under the car. A photo that has to be enlarged a lot is softened a little, like the soft background of a real car photo."""
    im = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if im is None:
        raise ValueError('The background picture could not be read.')
    h, w = im.shape[:2]
    try:
        zoom = min(1.6, max(1.0, float(zoom or 1.0)))
    except (TypeError, ValueError):
        zoom = 1.0
    s = max(W / w, H / h) * zoom
    im = cv2.resize(im, (max(W, int(round(w * s))), max(H, int(round(h * s)))), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    if s > 1.5:
        im = cv2.GaussianBlur(im, (0, 0), min(3.0, 0.55 * s))
    try:
        fx = min(1.0, max(0.0, float(fx)))
    except (TypeError, ValueError):
        fx = 0.5
    y0 = (im.shape[0] - H) // 2
    if gy is not None and floor_y is not None:   # the picture is moved up so that this height of the picture (solid road or floor) lands on the car's floor line
        try:
            y0 = int(min(max(float(gy) * im.shape[0] - floor_y, 0), im.shape[0] - H))
        except (TypeError, ValueError):
            pass
    x0 = int(min(max(fx * im.shape[1] - W / 2, 0), im.shape[1] - W))
    return im[y0:y0 + H, x0:x0 + W]


def compose(car, alpha, bbox, style, ratio, accent, glass=True, tint=None, bgimg=None, floor=None, fx=0.5, refl=None, size=1.0, zoom=1.0, gy=None):
    x0, y0, bw, bh = bbox
    pad = int(0.02 * bw)
    X0, Y0 = max(0, x0 - pad), max(0, y0 - pad)
    X1, Y1 = min(car.shape[1], x0 + bw + pad), min(car.shape[0], y0 + bh + pad)
    fg = decontaminate(car, alpha)[Y0:Y1, X0:X1]
    al = cv2.erode(alpha[Y0:Y1, X0:X1], np.ones((3, 3), np.uint8))   # drop the last edge pixels (old background halo)
    notes = []
    if glass:
        fg, share = darken_glass(fg, al)
        if share > 0:
            notes.append('The windows were made dark so the old background does not show through the glass.')
    W, H = RATIOS[ratio]
    portrait = H > W * 1.1
    poster = ratio == 'poster'
    tw = int(W * (POSTER['width'] * size if poster else 0.86 if portrait else 0.68))
    s = tw / float(bw)
    maxh = H * (POSTER['max_h'] * size if poster else 0.44 if portrait else 0.55)
    if bh * s > maxh:
        s = maxh / bh
    nw, nh = max(2, int(fg.shape[1] * s)), max(2, int(fg.shape[0] * s))
    fg = cv2.resize(fg, (nw, nh), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    al = cv2.resize(al, (nw, nh), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR)
    x1, y1, x2, y2 = ground_line(al)
    span = max(x2 - x1, 1.0)
    xs = np.arange(nw, dtype=np.float32)
    Lx = y1 + (y2 - y1) * (xs - x1) / span                              # floor line under every column of the car
    floor_y = int(H * (floor if (poster and floor) else POSTER['floor'] if poster else 0.68 if portrait else 0.76))
    px = (int(W * POSTER.get('cx', 0.5)) if poster else W // 2) - nw // 2
    py = floor_y - int(round((y1 + y2) / 2.0))                          # the middle of the floor line sits on the floor
    horizon = floor_y - int(nh * 0.30)
    photo = style == 'photo' and bgimg is not None
    if photo:
        bg = photo_background(bgimg, W, H, fx, zoom, gy, floor_y).astype(np.float32)
        ground = bg[min(H - 1, floor_y):min(H, floor_y + int(0.1 * H))]
        dark = float(ground.mean() if ground.size else 128) < 105
    else:
        bg = background(style, W, H, horizon, W // 2, nw, accent, tint).astype(np.float32)
        dark = DESIGN['dark'] if style == 'dz' else SCENES[style]['dark'] if style in SCENES else style != 'white'

    def put(layer, mask, ox, oy, canvas):
        hh, ww = mask.shape[:2]
        sx0, sy0 = max(0, -ox), max(0, -oy)
        ex, ey = min(ww, W - ox), min(hh, H - oy)
        if ex <= sx0 or ey <= sy0:
            return
        m = mask[sy0:ey, sx0:ex, None]
        dst = canvas[oy + sy0:oy + ey, ox + sx0:ox + ex]
        canvas[oy + sy0:oy + ey, ox + sx0:ox + ex] = dst * (1 - m) + layer[sy0:ey, sx0:ex].astype(np.float32) * m

    # ---- the lower edge of the car in every column, and the floor under it. In a 3/4 view the near tyre is lower than the
    # far one and parts of the body stick out, so shadow and reflection hug the car's own lower edge (never a flat blob).
    solid = al > 127
    has = solid.any(axis=0)
    bot = np.where(has, nh - 1 - np.argmax(solid[::-1, :], axis=0), 0).astype(np.float32)
    wsm = max(9, int(0.07 * nw)) | 1
    num = cv2.blur((bot * has).reshape(1, -1), (wsm, 1))[0]
    den = cv2.blur(has.astype(np.float32).reshape(1, -1), (wsm, 1))[0]
    b_sm = np.where(den > 0.05, num / np.maximum(den, 1e-3), bot)
    # ground level = the tyre bottoms: the lowest points of the car within reach (between two wheels the body is higher
    # than the floor, so the floor line is the envelope of the tyres, limited so a steep 3/4 view does not lift the far side)
    kw = max(3, int(0.20 * nw)) | 1
    env = cv2.dilate(np.where(has, bot, 0).reshape(1, -1).astype(np.float32), np.ones((1, kw), np.uint8))[0]
    env = cv2.blur(env.reshape(1, -1), (max(3, int(0.05 * nw)) | 1, 1))[0]
    floor = np.clip(env, b_sm, b_sm + 0.17 * nh).astype(np.float32)
    colw = cv2.GaussianBlur(has.astype(np.float32).reshape(1, -1), (0, 0), max(2.0, nw * 0.006))[0]
    colw = np.clip(colw * 1.4, 0, 1)
    T = int(0.20 * nh)
    SH = nh + T
    yy = np.arange(SH, dtype=np.float32)[:, None]
    gap = np.maximum(floor[None, :] - b_sm[None, :], 1.0)
    under = (yy >= b_sm[None, :] - 4) * (yy <= floor[None, :]) * (0.50 * (1 - (yy - b_sm[None, :]) / gap).clip(0, 1) ** 0.6 + 0.22 * np.clip(1 - gap / (0.06 * nh), 0, 1)) + np.clip(1 - (yy - b_sm[None, :]) / (0.04 * nh), 0, 1) ** 1.5 * (yy >= b_sm[None, :] - 4) * (yy <= floor[None, :]) * 0.25
    d = np.maximum(yy - floor[None, :], 0)
    tail = np.exp(-d / (0.02 * nh)) * (yy > floor[None, :]) * 0.35 + np.exp(-d / (0.06 * nh)) * (yy > floor[None, :]) * 0.14
    local = (under + tail) * colw[None, :]
    local = cv2.GaussianBlur(local, (0, 0), sigmaX=max(3.0, nw * 0.012), sigmaY=max(2.0, nh * 0.006))
    cap = 0.78 if dark else 0.58
    if photo:
        cap = 0.72                                                   # real ground is textured: a firmer contact shadow reads better
    shade = np.zeros((H, W), np.float32)
    sx0, sy0 = max(0, -px), max(0, -py)
    ex, ey = min(nw, W - px), min(SH, H - py)
    if ex > sx0 and ey > sy0:
        shade[py + sy0:py + ey, px + sx0:px + ex] = np.minimum(local[sy0:ey, sx0:ex], cap)
    bg *= (1 - shade)[:, :, None]

    # ---- reflection: the car mirrored in the floor, short, soft and fading (it follows the same floor line as the shadow)
    R = int(0.20 * nh)
    Hloc = nh + R + 2
    ys = np.arange(Hloc, dtype=np.float32)[:, None]
    fl = np.clip(floor, 0, nh - 1)
    mapy = (2 * fl[None, :] - ys).astype(np.float32)
    mapx = np.broadcast_to(xs[None, :], mapy.shape).astype(np.float32)
    rf = cv2.remap(fg, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    ra = cv2.remap(al, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0).astype(np.float32) / 255.0
    dd = ys - fl[None, :]
    ramp = np.clip(1.0 - dd / (0.17 * nh), 0, 1) ** 1.6
    ra = ra * ramp * (dd > 1) * ((0.16 if dark else 0.10) * ((0.5 if refl is None else refl) if photo else 1.0))
    rb = cv2.GaussianBlur(rf, (0, 0), max(3.0, nh * 0.016))
    t = np.clip(dd / (0.18 * nh), 0, 1)[:, :, None]
    rf = cv2.GaussianBlur(rf, (0, 0), 1.0).astype(np.float32) * (1 - t) + rb.astype(np.float32) * t
    ra = cv2.GaussianBlur(ra, (0, 0), 1.4)
    put(rf, ra, px, py, bg)
    put(fg, al.astype(np.float32) / 255.0, px, py, bg)
    return np.clip(bg, 0, 255).astype(np.uint8), notes


# ------------------------------------------------------------------ logo in the corner
def corner_logo(img, logo, frac=0.15):
    H, W = img.shape[:2]
    lw = int(W * frac)
    L = logo['img']
    lh = max(1, int(L.shape[0] * lw / L.shape[1]))
    if lh > H * 0.12:
        lh = int(H * 0.12)
        lw = max(1, int(L.shape[1] * lh / L.shape[0]))
    pad = int(W * 0.03)
    Ls = cv2.resize(L, (lw, lh), interpolation=cv2.INTER_AREA)
    if logo['alpha']:
        a = Ls[:, :, 3:4].astype(np.float32) / 255.0 * 0.92
        rgb = Ls[:, :, :3]
    else:
        a = np.ones((lh, lw, 1), np.float32) * 0.92
        rgb = Ls[:, :, :3]
    x, y = W - pad - lw, H - pad - lh
    roi = img[y:y + lh, x:x + lw].astype(np.float32)
    img[y:y + lh, x:x + lw] = np.clip(rgb.astype(np.float32) * a + roi * (1 - a), 0, 255).astype(np.uint8)
    return img


def fit_ratio(img, ratio, bbox=None):
    """Clean style with a chosen shape. Crops around the car when it fits; otherwise the picture keeps its own shape
    (no blurred bars, no cut-off car). Returns (picture, kept_own_shape)."""
    if ratio not in RATIOS:
        return img, False
    tw, th = RATIOS[ratio]
    h, w = img.shape[:2]
    t, a = tw / th, w / h
    if abs(a - t) / t >= 0.02:
        if a > t:                                              # too wide: crop the sides around the car
            nw = int(round(h * t))
            if bbox is None:
                if (w - nw) / w > 0.12:
                    return img, True
                x0 = (w - nw) // 2
            else:
                bx, by, bw, bh = bbox
                if bw > nw * 0.97:
                    return img, True
                x0 = int(min(max(bx + bw / 2 - nw / 2, 0), w - nw))
            img = img[:, x0:x0 + nw]
        else:                                                  # too tall: crop top and bottom, a little more from the top
            nh = int(round(w / t))
            if bbox is None:
                if (h - nh) / h > 0.15:
                    return img, True
                y0 = int((h - nh) * 0.6)
            else:
                bx, by, bw, bh = bbox
                if bh > nh * 0.97:
                    return img, True
                y0 = int(min(max(by + bh / 2 - nh / 2, 0), h - nh))
            img = img[y0:y0 + nh]
    return cv2.resize(img, (tw, th), interpolation=cv2.INTER_AREA if img.shape[1] > tw else cv2.INTER_CUBIC), False


# ------------------------------------------------------------------ the whole job
def process(data, opts, logo_data=None):
    """opts: style (auto|clean|white|dark|brand), ratio (keep|4:5|16:9|1:1), accent '#RRGGBB',
    plate ('auto'|'none'), box {cx,cy,w,h,angle} (person-corrected plate), watermark (bool).
    Returns (jpeg_bytes, info)."""
    style = opts.get('style', 'auto')
    if style not in STYLES:
        style = 'auto'
    ratio = opts.get('ratio', 'keep')
    plate_mode = opts.get('plate', 'auto')
    box = opts.get('box')
    info = {'notes': [], 'style': style, 'engine': '', 'plate': {'found': False}}
    logo = decode_logo(logo_data) if logo_data else None
    if plate_mode != 'none' and not logo:
        info['notes'].append('No logo was given, so the number plate was left as it is.')
        plate_mode = 'none'
    im = decode(data)
    key = hashlib.sha1(data).hexdigest()
    m = measure(im)
    img = enhance(im, m)
    info['measure'] = {'dark': m['med'] < 85, 'bright': m['med'] > 175, 'blurry': m['sharp'] < 60, 'noisy': m.get('noise_after', m['noise']) > 2.4}

    studio = style != 'clean'
    alpha = bbox = car_box = None
    if studio or plate_mode != 'none':
        mk, eng = raw_mask(img, key)
        info['engine'] = eng
        alpha, solid, dropped = refine_mask(mk)
        if dropped > 0.04:
            info['notes'].append('Text or graphics around the car were removed (only the car is kept).')
        ok, why, bbox = judge(alpha, solid, img.shape, strict=(eng == 'basic'))
        car_box = bbox
        if studio and not ok:
            info['notes'].append('Only the light and colour were improved: ' + why + '. Studio backgrounds need a clear outside picture of the whole car.')
            studio = False
            style = 'clean'
            info['style'] = 'clean'
        elif studio and eng == 'basic':
            info['notes'].append('The basic cut-out was used because the studio tool "rembg" is not installed. Edges can be rough; check the picture.')
        if not ok and style == 'clean' and plate_mode != 'none':
            bbox = None   # plate search then uses the whole picture

    if plate_mode != 'none':
        quad = None
        if box:
            quad = box_to_quad(box, img.shape)
            info['plate'] = {'found': True, 'by': 'you', 'box': box}
        else:
            f = find_plate(img, bbox)
            if f:
                quad = np.array(f['quad'], np.float32)
                info['plate'] = {'found': True, 'by': 'auto', 'score': f['score'], 'box': quad_to_box(quad, img.shape)}
                if f['score'] < 0.6:
                    info['notes'].append('The number plate was found, but not with full certainty. Check the logo position and drag the box if needed.')
            else:
                info['notes'].append('No number plate was found. If one is visible, drag a box over it.')
        if quad is not None:
            img = cover_plate(img, quad, logo)

    if studio:
        accent = _hex(opts.get('accent') or '#F26A21')
        st = pick_style(img, alpha) if style == 'auto' else style
        if st == 'photo' and not opts.get('_bg'):
            st = 'white'
            info['notes'].append('The background picture was missing, so the white studio was used.')
        info['style'] = st
        r = ratio if ratio in RATIOS else '4:5'
        out, cn = compose(img, alpha, bbox, st, r, accent, glass=bool(opts.get('glass', True)), tint=None, bgimg=opts.get('_bg'), floor=opts.get('floor'), fx=opts.get('fx', 0.5), zoom=opts.get('zoom', 1.0), gy=opts.get('gy'), refl=opts.get('refl'), size=min(1.0, max(0.6, float(opts.get('size') or 1.0))))
        info['notes'].extend(cn)
    else:
        out, kept = fit_ratio(img, ratio, car_box)
        if kept and ratio in RATIOS:
            info['notes'].append('The picture is not in the shape you chose, and cutting it to that shape would cut off the car, so it keeps its own shape.')
    if logo and opts.get('watermark', False):
        out = corner_logo(out, logo)
    ok, buf = cv2.imencode('.jpg', out, [cv2.IMWRITE_JPEG_QUALITY, 92])
    if not ok:
        raise ValueError('The picture could not be saved.')
    info['size'] = [int(out.shape[1]), int(out.shape[0])]
    return buf.tobytes(), info


def detect(data):
    """Plate position only (used when the person asks to look again)."""
    im = decode(data)
    f = find_plate(im, None)
    return {'found': bool(f), 'box': quad_to_box(np.array(f['quad']), im.shape) if f else None, 'score': f['score'] if f else 0}

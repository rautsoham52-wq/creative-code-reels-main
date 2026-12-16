"""
KRISHNA - beat-synced reel (1080x1920, 14.5 s), cut to the user's audio.

Video ingredients: Kling clip (eyes opening), the open-eyes still, the silhouette PNG.
Everything else is generated in code, frame by frame:

  beat window      the picture is revealed through a window that widens on every beat
                   (strip -> eyes -> band -> full screen), with glowing edges
  silhouette       Krishna silhouette rises one step per beat until it sits on the tilak
  match cuts       band <-> full image are aligned pixel-for-pixel, so the window can open/close between them
  shockwave        radial distortion ring + flash on the drop
  colour flood     black & white Krishna with golden eyes, colour floods out from the eyes on a beat
  golden particles 1800 embers simulated in a flow field; they burst on beats and pour into the eyes at the end
  word assembly    each dialogue word is built from golden particles that fly in, then ignites
  god rays         light streaks out of the eyes (radial blur) on the final hits

  python krishna_beats.py --still 0.7,1.8,3.0,3.9,5.2,7.5,11,13
  python krishna_beats.py --render out.mp4 [--part i/n]
"""
import argparse, math, os, subprocess
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

F32 = np.float32
W, H, FPS, DUR = 1080, 1920, 30, 14.5
HERE = os.path.dirname(os.path.abspath(__file__))
STILLS = os.path.join(HERE, 'stills'); os.makedirs(STILLS, exist_ok=True)   # preview frames go here
FONT = lambda n: os.path.join(HERE, 'fonts', n)
SRC = lambda n: os.path.join(HERE, 'src', n)

KS = 1080 / 1180                       # Kling px -> screen px inside the band
BAND = (656.0, 1264.0)
GOLD = np.array([0.22, 0.70, 1.00], F32)
RED = np.array([0.05, 0.14, 1.00], F32)

# audio map (user's track): three intro hits, the drop, then a steady ~1.08 s pulse
BEATS = [0.55, 1.61, 2.68, 3.75, 4.83, 5.89, 6.97, 8.05, 9.11, 10.19, 11.25, 12.33, 13.40]
DROP = 3.75
CUT_TO_BAND, CUT_TO_FULL = 6.58, 9.95
FLARE = 12.33

# dialogue (times = when each word ignites)
WORDS = [
    # phase 1: B&W full image
    ('ये', 190, 470, 96, 3.78, 6.2), ('नपुंसकता', 790, 470, 92, 3.95, 6.2),
    ('तुम्हें', 200, 930, 92, 4.28, 6.2), ('शोभा', 880, 1010, 96, 4.78, 6.2),
    ('नहीं', 230, 1260, 96, 5.18, 6.2), ('देगी ।', 860, 1320, 96, 5.78, 6.2),
    # phase 2: band
    ('युद्ध', 250, 840, 82, 6.62, 9.85), ('करना', 'R', 830, 80, 6.72, 9.85),
    ('तुम्हारा', 235, 1075, 76, 6.98, 9.85), ('कर्तव्य', 'R', 1080, 78, 7.86, 9.85),
    ('है ।', 300, 1225, 78, 8.36, 9.85), ('पार्थ', 'R', 1225, 82, 8.86, 9.85),
    # phase 3: full image push-in
    ('शस्त्र', 540, 1330, 150, 9.98, 14.6), ('उठाओ', 540, 1530, 150, 10.48, 14.6),
]


def ease(x): x = min(max(x, 0.0), 1.0); return x * x * (3 - 2 * x)
def eout(x): x = min(max(x, 0.0), 1.0); return 1 - (1 - x) ** 3
def eexp(x): x = min(max(x, 0.0), 1.0); return 1 - 2 ** (-10 * x) if x < 1 else 1.0
def eback(x, s=1.9): x = min(max(x, 0.0), 1.0) - 1; return 1 + (s + 1) * x ** 3 + s * x ** 2
def clamp(x, a=0.0, b=1.0): return np.minimum(np.maximum(x, a), b)
def lerp(a, b, k): return a + (b - a) * k


def beat_pulse(t, decay=0.16, after=DROP - 0.01):
    v = 0.0
    for b in BEATS:
        if after <= b <= t: v = max(v, math.exp(-(t - b) / decay))
    return v


# ====================================================================== timeline: window, transforms, silhouette
FULL = (0.0, 1920.0)
WIN_KEYS = [  # (start, duration, (y0, y1), easing)
    (0.55, 0.30, (894.0, 976.0), 'back'),
    (1.61, 0.30, (839.0, 1150.0), 'back'),
    (2.68, 0.30, BAND, 'back'),
    (DROP, 0.32, FULL, 'exp'),
    (CUT_TO_BAND - 0.16, 0.16, BAND, 'in'),
    (CUT_TO_FULL, 0.32, FULL, 'exp'),
]


def window(t):
    cur = (935.0, 935.0)
    for t0, d, tgt, kind in WIN_KEYS:
        if t < t0: break
        u = (t - t0) / d
        k = eback(u) if kind == 'back' else (eexp(u) if kind == 'exp' else (min(max(u, 0), 1) ** 2))
        cur = (lerp(cur[0], tgt[0], k), lerp(cur[1], tgt[1], k))
    return cur


# original-image px -> screen px.   MATCH = exactly where the Kling band shows the same face
MATCH = (1.1955, -1.1955 * 140, 656 - 1.1955 * 150)
FRAMED = (1.5319, -1.5319 * 274, 0.0)
EYES_O = (706.0, 470.0)                # midpoint of the two irises in the original image


def zoom_about(T, k, p):
    s, tx, ty = T
    px, py = s * p[0] + tx, s * p[1] + ty
    return (s * k, px - (px - tx) * k, py - (py - ty) * k)


def full_T(t):
    if t < CUT_TO_BAND:
        k = eexp((t - DROP) / 0.55)
        T = tuple(lerp(a, b, k) for a, b in zip(MATCH, FRAMED))
        T = zoom_about(T, 1 + 0.045 * ease((t - DROP - 0.5) / 2.3), EYES_O)
        if t > CUT_TO_BAND - 0.16:                       # fold back into the band for the match cut
            k2 = ((t - (CUT_TO_BAND - 0.16)) / 0.16) ** 2
            T = tuple(lerp(a, b, k2) for a, b in zip(T, MATCH))
    else:
        k = eexp((t - CUT_TO_FULL) / 0.5)
        T = tuple(lerp(a, b, k) for a, b in zip(MATCH, FRAMED))
        push = 1 + 0.42 * ease((t - CUT_TO_FULL - 0.3) / (DUR - CUT_TO_FULL - 0.3)) + 0.06 * math.exp(-((t - FLARE) / 0.25) ** 2)
        T = zoom_about(T, push, EYES_O)
    return zoom_about(T, 1 + 0.035 * beat_pulse(t), EYES_O)


SIL_KEYS = [(0.55, (718.0, 1215.0), 0.20), (1.61, (718.0, 1065.0), 0.26), (2.68, (718.0, 858.0), 0.32)]


def sil_state(t):
    if t < 0.55: return None
    pos, sc = (718.0, 1330.0), 0.14
    for t0, p, s in SIL_KEYS:
        if t < t0: break
        k = eback((t - t0) / 0.38, 1.4)
        pos = (lerp(pos[0], p[0], k), lerp(pos[1], p[1], k)); sc = lerp(sc, s, k)
    pos = (pos[0], pos[1] + 4 * math.sin(t * 2.1))
    a = ease((t - 0.55) / 0.2)
    if DROP <= t < CUT_TO_BAND: a *= 1 - ease((t - DROP) / 0.12)       # hidden on the full image
    if CUT_TO_BAND <= t < CUT_TO_FULL: a = ease((t - CUT_TO_BAND) / 0.15)
    if t >= CUT_TO_FULL: a = 1 - ease((t - CUT_TO_FULL) / 0.15)
    return pos, sc, a


def clip_time(t):
    if t < 2.68: return max(t - 0.55, 0) * 0.75
    if t < CUT_TO_BAND: return min(1.6 + (t - 2.68) * 2.1, 5.0)
    return 4.62 + 0.36 * math.sin((t - CUT_TO_BAND) * 0.9 - 0.5)


def content(t):
    if t < DROP: return 'band'
    if t < CUT_TO_BAND: return 'full'
    if t < CUT_TO_FULL: return 'band'
    return 'full'


# ====================================================================== assets
class Assets:
    def __init__(self):
        cap = cv2.VideoCapture(SRC('kling.mp4')); fr = []
        while True:
            ok, f = cap.read()
            if not ok: break
            fr.append(f)
        self.kling = np.stack(fr)
        o = cv2.imread(SRC('krishna_open.png')).astype(F32) / 255
        self.full = o
        g = o @ np.array([0.11, 0.59, 0.30], F32)
        g = np.clip((g - 0.04) * 1.35, 0, 1) ** 0.95                       # punchy black & white
        self.full_bw = np.repeat(g[..., None], 3, 2)
        hsv = cv2.cvtColor((o * 255).astype(np.uint8), cv2.COLOR_BGR2HSV)
        eyes = ((hsv[..., 0] > 10) & (hsv[..., 0] < 32) & (hsv[..., 1] > 110) & (hsv[..., 2] > 150)).astype(F32)
        reg = np.zeros_like(eyes)
        for cx, cy in ((566, 431), (846, 511)): cv2.ellipse(reg, (cx, cy), (70, 45), 0, 0, 360, 1.0, -1)
        self.eye_mask = cv2.GaussianBlur(eyes * reg, (0, 0), 2.0)       # golden irises only
        self.eye_glow = cv2.GaussianBlur(self.eye_mask, (0, 0), 14)
        self._silhouette()
        self._words()
        self._particles()

    def _silhouette(self):
        s = cv2.imread(SRC('silhouette.png'), cv2.IMREAD_UNCHANGED).astype(F32) / 255
        a = s[..., 3]; rgb = s[..., :3]
        fig = a * (rgb.max(-1) < 0.32)
        sun = a * (rgb.max(-1) >= 0.32)
        rim = np.clip(fig - cv2.erode(fig, np.ones((7, 7), np.uint8)), 0, 1)
        self.sil = dict(fig=fig, sun=sun, sun_rgb=rgb, rim=rim, c=(560.0, 255.0))

    def _words(self):
        r = np.random.default_rng(11)
        self.words = []
        for i, (txt, x, y, size, t0, t1) in enumerate(WORDS):
            f = ImageFont.truetype(FONT('YatraOne-Regular.ttf'), size, layout_engine=ImageFont.Layout.RAQM)
            if x == 'R':
                while f.getlength(txt) > 1050 - 860 and size > 44:
                    size -= 2; f = ImageFont.truetype(FONT('YatraOne-Regular.ttf'), size, layout_engine=ImageFont.Layout.RAQM)
                x = 1050 - f.getlength(txt) / 2
            bb = f.getbbox(txt); w, h = bb[2] - bb[0] + 80, bb[3] - bb[1] + 80
            im = Image.new('L', (w, h), 0); ImageDraw.Draw(im).text((40 - bb[0], 40 - bb[1]), txt, font=f, fill=255)
            a = np.asarray(im, F32) / 255
            x0 = int(min(max(x - w / 2, 0), W - w)); y0 = int(y - h / 2)
            ys, xs = np.nonzero(a > 0.6)
            sel = r.choice(len(ys), min(260, len(ys)), replace=False)
            tgt = np.stack([xs[sel] + x0, ys[sel] + y0], 1).astype(F32)
            ang = r.uniform(0, 2 * np.pi, len(sel)); dist = r.uniform(180, 520, len(sel))
            start = tgt + np.stack([np.cos(ang) * dist, np.sin(ang) * dist * 0.7 + 160], 1)
            self.words.append(dict(a=a, x=x0, y=y0, t0=t0, t1=t1, tgt=tgt, start=start.astype(F32),
                                   delay=r.uniform(0, 0.12, len(sel)).astype(F32)))

    def _particles(self):
        """deterministic ember simulation for the whole reel (stored per frame, so any frame can render alone)"""
        r = np.random.default_rng(5); n = 1800; N = int(DUR * FPS) + 2
        p = np.stack([r.uniform(0, W, n), r.uniform(0, H, n)], 1).astype(F32)
        v = np.zeros_like(p); sp = r.uniform(0.6, 1.4, n).astype(F32)
        P = np.zeros((N, n, 2), F32); dt = 1.0 / FPS
        eyes = [np.array(MATCH) * 0, None]
        for f in range(N):
            t = f * dt
            x, y = p[:, 0], p[:, 1]
            fx = np.sin(y * 0.0042 + t * 0.35) + 0.55 * np.sin(y * 0.011 - x * 0.006 + t * 0.6)
            fy = -0.9 - 0.45 * np.cos(x * 0.005 + t * 0.4) + 0.3 * np.sin(x * 0.013 + y * 0.004 - t * 0.5)
            flow = np.stack([fx, fy], 1) * (38 * sp)[:, None]
            for b in BEATS:                                                     # radial burst on every beat
                if 0 <= t - b < dt * 1.01:
                    d = p - np.array([540, 960], F32); L = np.linalg.norm(d, axis=1, keepdims=True) + 1
                    v += d / L * (r.uniform(250, 700, (n, 1)) * (1.6 if b in (DROP, FLARE) else 1.0))
            if t > 12.0:                                                       # pour into the eyes at the end
                T = full_T(t); s, tx, ty = T
                e = np.array([[s * 566 + tx, s * 431 + ty], [s * 846 + tx, s * 511 + ty]], F32)
                tgt = e[np.arange(n) % 2]
                k = min((t - 12.0) / 1.2, 1.0)
            v *= 0.90
            p = p + (flow + v) * dt
            if t > 12.0:
                p = p + (tgt - p) * (0.015 + 0.09 * k * k)
            out = (p[:, 1] < -20) | (p[:, 0] < -40) | (p[:, 0] > W + 40) | (p[:, 1] > H + 40)
            if t < 12.0:
                p[out] = np.stack([r.uniform(0, W, out.sum()), np.full(out.sum(), H + 10.0)], 1); v[out] = 0
            P[f] = p
        self.P = P
        self.p_size = r.uniform(0.6, 1.6, n).astype(F32)
        self.p_ph = r.uniform(0, 6.28, n).astype(F32)
        self.p_hot = (r.random(n) < 0.18)


AS = None


# ====================================================================== layers
def band_M(t):
    s = 1.0 + 0.05 * ease(t / 3.75) + (0.02 * ease((t - CUT_TO_BAND) / 3.3) if t > CUT_TO_BAND else 0)
    s *= 1 + 0.03 * beat_pulse(t, after=0.5)
    Zx, Zy = KS * 784, 656 + KS * 360
    a = s * KS
    return np.array([[a, 0, Zx * (1 - s)], [0, a, Zy * (1 - s) + s * 656]], F32)


def kling_frame(c):
    f = min(max(c * 24.0, 0), len(AS.kling) - 1)
    i0 = int(f); i1 = min(i0 + 1, len(AS.kling) - 1); a = f - i0
    return (AS.kling[i0].astype(F32) * (1 - a) + AS.kling[i1].astype(F32) * a) / 255


def render_band(t):
    fr = cv2.warpAffine(kling_frame(clip_time(t)), band_M(t), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return np.clip((fr - 0.015) * 1.05, 0, 1)


def colour_amount(t, T):
    """black & white until the beat at 4.83, then colour floods outward from the eyes"""
    if t >= CUT_TO_FULL: return None
    if t < 4.83: return 0.0
    s, tx, ty = T
    ex, ey = s * EYES_O[0] + tx, s * EYES_O[1] + ty
    R = 2400 * eout((t - 4.83) / 0.9)
    yy, xx = np.ogrid[0:H, 0:W]
    d = np.sqrt((xx - ex) ** 2 + ((yy - ey) * 0.8) ** 2).astype(F32)
    return clamp((R - d) / 140.0), np.exp(-((d - R) / 30.0) ** 2) * (R < 2300)


def render_full(t):
    T = full_T(t); s, tx, ty = T
    M = np.array([[s, 0, tx], [0, s, ty]], F32)
    col = cv2.warpAffine(AS.full, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    eye = cv2.warpAffine(AS.eye_mask, M, (W, H), flags=cv2.INTER_LINEAR)
    glow = cv2.warpAffine(AS.eye_glow, M, (W, H), flags=cv2.INTER_LINEAR)
    ca = colour_amount(t, T)
    if ca is None:
        img = col
    else:
        bw = cv2.warpAffine(AS.full_bw, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        if isinstance(ca, float):
            img = bw
        else:
            k, edge = ca; k = k[..., None]
            img = bw * (1 - k) + col * k + edge[..., None] * GOLD * 0.9
        img = img * (1 - eye[..., None]) + col * eye[..., None] * 1.35              # golden eyes stay in colour
    pulse = 0.55 + 0.9 * beat_pulse(t) + 0.8 * math.exp(-((t - FLARE) / 0.3) ** 2) + 0.4 * ease((t - 12.0) / 1.5)
    img = img + glow[..., None] * GOLD * pulse
    return img, T, glow


def god_rays(img, glow, T, amt):
    if amt <= 0.01: return img
    s, tx, ty = T
    cx, cy = (s * EYES_O[0] + tx) / 4, (s * EYES_O[1] + ty) / 4
    src = cv2.resize(np.clip(glow, 0, 1), (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    acc = np.zeros_like(src)
    for i in range(14):
        k = 1 + i * 0.07
        M = np.array([[k, 0, cx * (1 - k)], [0, k, cy * (1 - k)]], F32)
        acc += cv2.warpAffine(src, M, (W // 4, H // 4)) * (1 - i / 14)
    rays = cv2.resize(cv2.GaussianBlur(acc, (0, 0), 2), (W, H))
    return img + rays[..., None] * GOLD * amt * 0.5


def render_silhouette(img, t):
    st = sil_state(t)
    if st is None or st[2] <= 0.01: return img
    (cx, cy), sc, a = st
    S = AS.sil; sx, sy = S['c']
    M = np.array([[sc, 0, cx - sc * sx], [0, sc, cy - sc * sy]], F32)
    fig = cv2.warpAffine(S['fig'], M, (W, H), flags=cv2.INTER_AREA) * a
    sun = cv2.warpAffine(S['sun'], M, (W, H), flags=cv2.INTER_AREA) * a
    sun_rgb = cv2.warpAffine(S['sun_rgb'], M, (W, H), flags=cv2.INTER_AREA)
    rim = cv2.warpAffine(S['rim'], M, (W, H), flags=cv2.INTER_AREA) * a
    flick = 1 + 0.25 * beat_pulse(t, 0.2, 0.5)
    img = img * (1 - sun[..., None] * 0.9) + sun_rgb * sun[..., None] * 0.95 * flick
    img += cv2.GaussianBlur(sun, (0, 0), 18)[..., None] * GOLD * 0.55 * flick
    img = img * (1 - fig[..., None] * 0.96) + np.array([0.03, 0.025, 0.03], F32) * fig[..., None]
    img += cv2.GaussianBlur(rim, (0, 0), 1.0)[..., None] * np.array([0.45, 0.80, 1.0], F32) * 0.9
    return img


def apply_window(img, t):
    y0, y1 = window(t)
    if y1 - y0 < 0.5: return np.zeros_like(img), (y0, y1)
    yy = np.arange(H, dtype=F32)[:, None]
    m = clamp((yy - y0) / 2.0) * clamp((y1 - yy) / 2.0)
    out = img * m[..., None]
    # glowing edges right after every window move
    e = 0.0
    for t0, d, tgt, kind in WIN_KEYS:
        if 0 <= t - t0 < 0.9: e = max(e, math.exp(-(t - t0) / 0.28))
    e = max(e, 0.18 if y1 - y0 < 1900 else 0.0)
    if e > 0:
        for yb in (y0, y1):
            if 2 < yb < H - 2:
                out += (np.exp(-((yy - yb) / 1.6) ** 2) * e)[..., None] * np.array([0.85, 0.95, 1.0], F32)
                out += (np.exp(-((yy - yb) / 16.0) ** 2) * e * 0.45)[..., None] * GOLD
    return out, (y0, y1)


def shockwave(img, t):
    u = t - DROP
    if not (0 <= u < 0.7): return img
    T = full_T(t); s, tx, ty = T
    cx, cy = s * EYES_O[0] + tx, s * EYES_O[1] + ty
    R = 2200 * eout(u / 0.7); amp = 40 * (1 - u / 0.7)
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    dx, dy = xx - cx, yy - cy; d = np.sqrt(dx * dx + dy * dy) + 1e-3
    k = np.exp(-((d - R) / 70) ** 2) * amp
    out = cv2.remap(img, xx - dx / d * k, yy - dy / d * k, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    return out + (np.exp(-((d - R) / 10) ** 2) * (1 - u / 0.7) * 0.5)[..., None] * np.array([0.8, 0.9, 1.0], F32)


def splat(buf, pts, w):
    x = pts[:, 0]; y = pts[:, 1]
    ok = (x >= 1) & (x < W - 2) & (y >= 1) & (y < H - 2)
    x, y, w = x[ok], y[ok], w[ok]
    xi, yi = x.astype(np.int32), y.astype(np.int32); fx, fy = x - xi, y - yi
    for dx, dy, ww in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        np.add.at(buf, (yi + dy) * W + xi + dx, w * ww)


def render_particles(img, t):
    f = t * FPS; i = int(min(f, len(AS.P) - 2)); a = f - i
    n = AS.P.shape[1]
    tw = 0.55 + 0.45 * np.sin(t * 7 + AS.p_ph)
    vis = (0.5 + 0.5 * ease((t - 0.1) / 0.6)) * 1.5 * (1.0 if t < 13.6 else 1 - ease((t - 13.6) / 0.6))
    buf = np.zeros(H * W, F32); hot = np.zeros(H * W, F32)
    for j, wj in ((0, 1.0), (1, 0.55), (2, 0.35), (3, 0.2)):                 # short motion trails
        k = max(i - j, 0)
        p = AS.P[k] * (1 - a) + AS.P[min(k + 1, len(AS.P) - 1)] * a
        w = AS.p_size * tw * wj * vis
        if t > 12.0:                                       # embers vanish as they reach the eyes
            T = full_T(t); s_, tx_, ty_ = T
            e = np.array([[s_ * 566 + tx_, s_ * 431 + ty_], [s_ * 846 + tx_, s_ * 511 + ty_]], F32)
            d = np.minimum(np.linalg.norm(p - e[0], axis=1), np.linalg.norm(p - e[1], axis=1))
            w = w * clamp(d / 140.0) * (1 - 0.6 * ease((t - 12.0) / 0.8))
        splat(buf, p, w * 0.9)
        splat(hot, p[AS.p_hot], w[AS.p_hot])
    buf = buf.reshape(H, W); hot = hot.reshape(H, W)
    buf = np.minimum(buf, 1.2); hot = np.minimum(hot, 1.0)                # no white-out where embers pile up
    core = np.minimum(cv2.GaussianBlur(buf + hot, (0, 0), 1.0), 1.0)
    glow = cv2.resize(np.minimum(cv2.GaussianBlur(cv2.resize(buf + hot * 2, (W // 4, H // 4), interpolation=cv2.INTER_AREA) * 16, (0, 0), 2.5), 0.9), (W, H))
    boost = 1 + 1.2 * beat_pulse(t, 0.25, 0.5)
    glow = glow * (1 - 0.85 * ease((t - 12.1) / 0.5))               # no haze while the embers pour into the eyes
    return img + (core[..., None] * GOLD * 1.4 + glow[..., None] * GOLD * 0.35 + hot[..., None] * 0.35) * boost


def render_words(img, t):
    buf = np.zeros(H * W, F32)
    for wd in AS.words:
        t0, t1 = wd['t0'], wd['t1']
        if t < t0 - 0.45 or t > t1 + 0.35: continue
        # particles fly in and form the word
        u = clamp((t - (t0 - 0.38) - wd['delay']) / 0.38)
        if (u < 1).any() or t < t0 + 0.25:
            k = 1 - (1 - u) ** 3
            sw = np.sin(u * np.pi)[:, None] * np.stack([np.sin(wd['delay'] * 90), np.cos(wd['delay'] * 70)], 1) * 40
            p = wd['start'] + (wd['tgt'] - wd['start']) * k[:, None] + sw
            fade = clamp(1 - (t - t0) / 0.25) if t > t0 else 1.0
            splat(buf, p, np.full(len(p), 1.6, F32) * fade * clamp(u * 4))
        if t < t0: continue
        vis = ease((t - t0) / 0.12) * (1 - ease((t - t1) / 0.3))
        a = wd['a']; h, w = a.shape; x0, y0 = wd['x'], wd['y']
        ys0, ys1 = max(y0, 0), min(y0 + h, H)
        if ys1 <= ys0: continue
        a = a[ys0 - y0:ys1 - y0]; sl = img[ys0:ys1, x0:x0 + w]
        hit = 1 + 1.4 * math.exp(-((t - t0) / 0.15) ** 2) + 0.4 * beat_pulse(t, 0.15, 0.5)
        flick = 0.9 + 0.1 * math.sin(t * 19 + x0)
        shade = cv2.GaussianBlur(a, (0, 0), 10)[..., None] * vis
        sl[:] = sl * (1 - np.clip(shade * 1.5, 0, 0.8))
        sl[:] = sl * (1 - a[..., None] * vis * 0.9) + np.array([0.38, 0.66, 1.0], F32) * a[..., None] * vis * flick
        g = (cv2.GaussianBlur(a, (0, 0), 5) * 0.9 + cv2.GaussianBlur(a, (0, 0), 18) * 0.8) * vis * hit
        sl += g[..., None] * RED * flick
    if buf.any():
        b = buf.reshape(H, W)
        img = img + cv2.GaussianBlur(b, (0, 0), 1.2)[..., None] * GOLD * 1.6 + cv2.GaussianBlur(b, (0, 0), 6)[..., None] * GOLD * 0.8
    return img


# ====================================================================== frame
def frame(t):
    glow = None; T = None
    if content(t) == 'band':
        img = render_band(t)
    else:
        img, T, glow = render_full(t)
    img, (y0, y1) = apply_window(img, t)
    img = render_silhouette(img, t)                 # in front of the window: it rises through the black like the reference
    img = shockwave(img, t)
    if T is not None:
        rays = 1.2 * math.exp(-((t - DROP) / 0.35) ** 2) + 0.8 * math.exp(-((t - FLARE) / 0.4) ** 2) + 0.35 * ease((t - 12.0) / 1.4) + 0.4 * beat_pulse(t)
        img = god_rays(img, glow, T, rays)
    img = render_particles(img, t)
    img = render_words(img, t)
    # flashes: drop, both cuts, flare
    fl = 1.0 * math.exp(-max(t - DROP, 0) / 0.09) * (t >= DROP) + 0.5 * math.exp(-max(t - CUT_TO_BAND, 0) / 0.08) * (t >= CUT_TO_BAND) \
        + 0.6 * math.exp(-max(t - CUT_TO_FULL, 0) / 0.09) * (t >= CUT_TO_FULL) + 0.3 * math.exp(-max(t - FLARE, 0) / 0.1) * (t >= FLARE)
    img = img + fl * np.array([0.75, 0.88, 1.0], F32)
    # RGB split on hits
    sp = int(round(10 * (beat_pulse(t, 0.08, 0.5) + 1.5 * math.exp(-max(t - CUT_TO_BAND, 0) / 0.1) * (t >= CUT_TO_BAND))))
    if sp > 0:
        o = img.copy(); o[..., 2] = np.roll(img[..., 2], sp, 1); o[..., 0] = np.roll(img[..., 0], -sp, 1); img = o
    # camera shake on hits
    sh = 8 * (beat_pulse(t, 0.1, 0.5))
    if sh > 0.5:
        r = np.random.default_rng(int(t * 30))
        M = np.array([[1, 0, r.normal(0, sh)], [0, 1, r.normal(0, sh)]], F32)
        img = cv2.warpAffine(img, M, (W, H), borderMode=cv2.BORDER_REFLECT_101)
    # bloom + grade
    b = cv2.resize(np.maximum(img - 0.72, 0), (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    img = img + cv2.resize(cv2.GaussianBlur(b, (0, 0), 3) * 0.5 + cv2.GaussianBlur(b, (0, 0), 10) * 0.4, (W, H))
    yy = np.linspace(-1, 1, H)[:, None]; xx = np.linspace(-1, 1, W)[None, :]
    img *= (1 - 0.28 * (xx ** 2 * 0.6 + yy ** 2 * 0.5))[..., None]
    img *= 1 - ease((t - 14.05) / 0.45)
    return (np.clip(img, 0, 1) * 255).astype(np.uint8)


def init():
    global AS
    AS = Assets(); return AS


def ffmpeg_exe():
    try:
        import imageio_ffmpeg; return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return 'ffmpeg'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--render'); ap.add_argument('--part', default='0/1'); ap.add_argument('--still')
    a = ap.parse_args()
    init()
    if a.still:
        tiles = []
        for t in [float(v) for v in a.still.split(',')]:
            im = frame(t); cv2.imwrite(os.path.join(STILLS, f's_{t:05.2f}.png'), im)
            th = cv2.resize(im, (270, 480), interpolation=cv2.INTER_AREA)
            cv2.putText(th, f'{t:.2f}', (5, 18), 0, 0.5, (0, 255, 255), 1); tiles.append(th)
        while len(tiles) % 6: tiles.append(np.zeros_like(tiles[0]))
        cv2.imwrite(os.path.join(STILLS, 'sheet.jpg'), np.vstack([np.hstack(tiles[i:i + 6]) for i in range(0, len(tiles), 6)])); return
    i, n = map(int, a.part.split('/')); N = int(DUR * FPS); lo, hi = N * i // n, N * (i + 1) // n
    p = subprocess.Popen([ffmpeg_exe(), '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS),
                          '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', a.render], stdin=subprocess.PIPE)
    for f in range(lo, hi):
        p.stdin.write(frame(f / FPS).tobytes())
        if (f - lo) % 30 == 0: print(f'part {i}: {f - lo}/{hi - lo}', flush=True)
    p.stdin.close(); p.wait()


if __name__ == '__main__':
    main()

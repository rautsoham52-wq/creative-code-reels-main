"""
KRISHNA.AWAKEN()  -  AI video x code reel (1080x1920, 14 s)

The only non-code ingredient is a 5 s Kling clip (Krishna opening his eyes, 16:9).
Everything around it is generated here, frame by frame, with NumPy + OpenCV + Pillow:

  terminal hook        >>> krishna.awaken()  types at the top, status lines report each step
  band reveal          a thin line opens into the 16:9 band (like the reference), rows glitch while it opens
  sudarshan chakra     rings, ticks, 24 flame rays and a mantra ring, drawn by maths and assembled on screen
  silhouette           Krishna silhouette with a gold rim light, in front of the chakra
  dialogue             glowing Hindi words appear around the eyes, stroke by stroke, timed to the eye opening
  dharma.py            the same dialogue typed as Python in an editor below the band
  eyes                 iris glow + rotating Gita 2.3 rings around each iris once the eyes are open
  atmosphere           Devanagari rain in the black margins, golden embers that are tiny Om / Shri glyphs

  python krishna_code.py --still 1,3,6,9,12.8
  python krishna_code.py --render out.mp4 [--part i/n]
"""
import argparse, math, os, subprocess, unicodedata
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

F32 = np.float32
W, H, FPS, DUR = 1080, 1920, 30, 14.0
HERE = os.path.dirname(os.path.abspath(__file__))
STILLS = os.path.join(HERE, 'stills'); os.makedirs(STILLS, exist_ok=True)   # preview frames go here
FONT = lambda n: os.path.join(HERE, 'fonts', n)
SRC = lambda n: os.path.join(HERE, 'src', n)

BAND_Y0, BAND_H = 656, 608                 # 16:9 band in the middle of the 9:16 frame
BAND_Y1 = BAND_Y0 + BAND_H
KS = 1080 / 1180                           # Kling 1280x720 -> crop 1180x664 (drops the watermark) -> 1080x608
GOLD = np.array([0.22, 0.70, 1.00], F32)   # BGR
FIRE = np.array([0.10, 0.36, 1.00], F32)
RED = np.array([0.05, 0.14, 1.00], F32)


def ease(x): x = min(max(x, 0.0), 1.0); return x * x * (3 - 2 * x)
def eio(x): x = min(max(x, 0.0), 1.0); return 4 * x ** 3 if x < 0.5 else 1 - (-2 * x + 2) ** 3 / 2
def clamp(x, a=0.0, b=1.0): return np.minimum(np.maximum(x, a), b)
def env(t, a, b, fi=0.3, fo=0.3): return ease((t - a) / fi) * (1 - ease((t - b) / fo))


def seg_texture(h, w, seed, lmin=4, lmax=26):
    """horizontal stroke texture: each short dash gets one random value (stroke-by-stroke reveals)"""
    r = np.random.default_rng(seed)
    starts = r.random((h, w)) < 2.0 / (lmin + lmax)
    ids = np.cumsum(starts, 1) + np.arange(h)[:, None] * 100003
    return (np.modf(np.sin(ids * 12.9898) * 43758.5453)[0] % 1.0).astype(F32)


# ====================================================================== timeline (seconds)
CLIP_IN, CLIP_OUT = 4.4, 10.4             # Kling clip (5.04 s) is stretched to 6 s here
OPEN_T0, OPEN_T1 = 1.8, 2.7               # band reveal
FADE_T = 13.55

WORDS = [  # (text, x, y, size, t_in, t_out)  x,y = centre in screen px
    ('ये', 250, 870, 78, 5.0, 8.5), ('नपुंसकता', 'R', 800, 74, 5.5, 8.5),
    ('तुम्हें', 215, 1090, 74, 6.2, 8.5), ('शोभा नहीं देती', 'R', 1205, 62, 6.8, 8.5),
    ('युद्ध', 255, 880, 80, 8.9, 11.35), ('करना', 'R', 800, 80, 9.4, 11.35),
    ('तुम्हारा', 225, 1095, 74, 9.9, 11.35), ('धर्म है', 'R', 1200, 74, 10.4, 11.35),
    ('शस्त्र', 250, 875, 86, 11.7, 14.5), ('उठाओ', 'R', 800, 90, 12.1, 14.5), ('पार्थ', 235, 1100, 104, 12.55, 14.5),
]

TERM = [  # (text, t_start, t_end_typing, colour)   colour keys: p=prompt, ok, wait, gold
    ('>>> krishna.awaken()', 0.25, 1.15, 'p'),
    ('[ok] sudarshan_chakra(rays=24)', 1.30, 1.30, 'ok'),
    ('[ok] render(scene="dhyaan")', 1.85, 1.85, 'ok'),
    ('[..] eyes.open(glow="golden")', 4.40, 4.40, 'wait'),
    ('[ok] gita.load(adhyay=2, shlok=3)', 10.55, 10.55, 'ok'),
]
SHLOK = [('क्लैब्यं मा स्म गमः पार्थ नैतत्त्वय्युपपद्यते ।', 10.9, 12.0),
         ('क्षुद्रं हृदयदौर्बल्यं त्यक्त्वोत्तिष्ठ परन्तप ॥', 11.6, 12.7)]

CODE = [  # (text, t_start, t_end)
    ('# Bhagavad Gita · 2.3', 2.9, 3.35),
    ('def dharma(arjun):', 3.45, 3.85),
    ('    if arjun.mann == "दुर्बल":', 3.95, 4.7),
    ('        raise Error("ये नपुंसकता तुम्हें शोभा नहीं देती")', 4.9, 7.2),
    ('    arjun.karma = "युद्ध"  # तुम्हारा धर्म है', 8.9, 10.6),
    ('    return arjun.uttishtha()  # शस्त्र उठाओ, पार्थ', 11.7, 12.7),
]


def clusters(s):
    """split a string into typeable units (Devanagari conjuncts stay together)"""
    out = []
    for ch in s:
        if out and (unicodedata.category(ch).startswith('M') or ch in '‍‌' or out[-1].endswith('्')):
            out[-1] += ch
        else:
            out.append(ch)
    return out


def typed(s, t0, t1, t):
    cl = clusters(s)
    if t < t0: return ''
    if t1 <= t0 or t >= t1: return s
    n = int(len(cl) * (t - t0) / (t1 - t0))
    return ''.join(cl[:n])


def events():
    """sound cue list for the audio script: (time, kind)"""
    ev = []
    for s, a, b, _ in TERM:
        if b > a:
            n = len(clusters(s)); ev += [(a + (b - a) * i / n, 'key') for i in range(n)]
        else: ev.append((a, 'line'))
    for s, a, b in CODE:
        n = len(clusters(s)); ev += [(a + (b - a) * i / n, 'key') for i in range(n) if not s[:1].isspace() or i > 3]
    for w in WORDS: ev.append((w[4], 'word'))
    return ev


# ====================================================================== text rendering helpers
def is_deva(ch): return 'ऀ' <= ch <= 'ॿ' or ch in '‍‌'


class Fonts:
    def __init__(self):
        self.word = {}
        self.mono = ImageFont.truetype(FONT('JetBrainsMono[wght].ttf'), 30, layout_engine=ImageFont.Layout.RAQM)
        self.mono.set_variation_by_axes([500])
        self.monoT = ImageFont.truetype(FONT('JetBrainsMono[wght].ttf'), 33, layout_engine=ImageFont.Layout.RAQM)
        self.monoT.set_variation_by_axes([600])
        self.deva = ImageFont.truetype(FONT('NotoSansDevanagari[wdth,wght].ttf'), 29, layout_engine=ImageFont.Layout.RAQM)
        try: self.deva.set_variation_by_name('Medium')
        except Exception: pass
        self.shlok = ImageFont.truetype(FONT('TiroDevanagariHindi-Regular.ttf'), 36, layout_engine=ImageFont.Layout.RAQM)
        self.small = ImageFont.truetype(FONT('JetBrainsMono[wght].ttf'), 22, layout_engine=ImageFont.Layout.RAQM)

    def disp(self, size):
        if size not in self.word:
            self.word[size] = ImageFont.truetype(FONT('YatraOne-Regular.ttf'), size, layout_engine=ImageFont.Layout.RAQM)
        return self.word[size]


SYN = {'kw': (0.78, 0.47, 0.98), 'str': (0.45, 0.66, 0.98), 'com': (0.50, 0.62, 0.45), 'fn': (0.55, 0.86, 0.98),
       'txt': (0.92, 0.86, 0.80), 'num': (0.62, 0.84, 0.70), 'p': (0.45, 0.92, 0.45), 'ok': (0.45, 0.92, 0.45),
       'wait': (0.30, 0.75, 1.0), 'gold': (0.35, 0.80, 1.0), 'ln': (0.45, 0.40, 0.36)}
KW = {'def', 'if', 'return', 'raise', 'import', 'for', 'in'}


def syntax_colours(s):
    cols = ['txt'] * len(s); i = 0
    while i < len(s):
        ch = s[i]
        if ch == '#':
            for j in range(i, len(s)): cols[j] = 'com'
            break
        if ch == '"':
            j = s.find('"', i + 1); j = len(s) - 1 if j < 0 else j
            for k in range(i, j + 1): cols[k] = 'str'
            i = j + 1; continue
        if ch.isalpha() and not is_deva(ch):
            j = i
            while j < len(s) and (s[j].isalnum() or s[j] == '_') and not is_deva(s[j]): j += 1
            w = s[i:j]
            c = 'kw' if w in KW else ('fn' if j < len(s) and s[j] == '(' else 'txt')
            for k in range(i, j): cols[k] = c
            i = j; continue
        i += 1
    return cols


def draw_mixed(d, x, y, s, F, cols=None, base_col=(1, 1, 1), alpha=255):
    """draw a code line mixing Latin mono + Devanagari (font switch per run); returns end x"""
    cols = cols or ['_'] * len(s)
    runs, cur, curk = [], '', None
    for ch, c in zip(s, cols):
        k = (is_deva(ch) or (ch in ' ' and cur and is_deva(cur[-1]) and False), c)
        if k != curk and cur: runs.append((cur, curk)); cur = ''
        cur += ch; curk = k
    if cur: runs.append((cur, curk))
    for text, (dev, c) in runs:
        f = F.deva if dev else F.mono
        rgb = SYN.get(c, base_col)
        col = tuple(int(255 * v) for v in rgb[::-1]) + (alpha,)
        d.text((x, y + (-3 if dev else 0)), text, font=f, fill=col)
        x += f.getlength(text)
    return x


# ====================================================================== assets
class Assets:
    def __init__(self):
        self.F = Fonts()
        cap = cv2.VideoCapture(SRC('kling.mp4')); fr = []
        while True:
            ok, f = cap.read()
            if not ok: break
            fr.append(f)
        self.kling = np.stack(fr)                                   # (121, 720, 1280, 3) uint8
        self.kfps = 24.0
        self.irises = [(556.0, 367.0), (922.0, 471.0)]              # glowing irises in the last Kling frame
        self._silhouette()
        self._chakra()
        self._words()
        self._glyphs()
        self._iris_rings()
        self.cache = {}

    # ---------------------------------------------- silhouette, cut from the PNG, with a gold rim
    def _silhouette(self):
        s = cv2.imread(SRC('silhouette.png'), cv2.IMREAD_UNCHANGED).astype(F32) / 255
        a = s[..., 3] * (s[..., :3].max(-1) < 0.32)
        a = cv2.morphologyEx(a, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        sc = 0.27; cx, cy = 700.0, 885.0                            # sun centre (565, 255) -> screen (cx, cy)
        M = np.array([[sc, 0, cx - sc * 565], [0, sc, cy - sc * 255]], F32)
        A = cv2.warpAffine(a, M, (W, H), flags=cv2.INTER_AREA)
        A = cv2.GaussianBlur(A, (0, 0), 0.6)
        rim = np.clip(A - cv2.erode(A, np.ones((5, 5), np.uint8)), 0, 1)
        rim = rim * clamp((900 - np.arange(H, dtype=F32)[:, None] + 400) / 400)    # rim strongest on head/shoulders
        self.sil_a, self.sil_rim = A, cv2.GaussianBlur(rim, (0, 0), 1.2)
        self.sil_glow = cv2.GaussianBlur(rim, (0, 0), 7)
        self.chakra_c = (cx, cy)

    # ---------------------------------------------- sudarshan chakra parts (2x supersampled, rotated per frame)
    def _chakra(self):
        S = 2; R = 150; N = 2 * R * S + 40; c = N / 2
        self.ch_disp = 0.8
        self.ch_N, self.ch_S = N, S
        yy, xx = np.mgrid[0:N, 0:N].astype(F32)
        dx, dy = xx - c, yy - c; r = np.hypot(dx, dy) / S
        self.ch_ang = (np.arctan2(dy, dx) / (2 * np.pi) + 0.25) % 1.0   # 0 at the top, clockwise
        self.ch_r = r
        rings = np.zeros((N, N), F32)
        for rad, w in ((100, 1.6), (93, 0.8), (64, 1.2)):
            rings += np.exp(-((r - rad) / w) ** 2)
        for k in range(72):                                          # tick marks between the rings
            a = k / 72 * 2 * np.pi
            r0, r1 = (68, 76) if k % 3 else (66, 82)
            p0 = (int((c + math.cos(a) * r0 * S) * 16), int((c + math.sin(a) * r0 * S) * 16))
            p1 = (int((c + math.cos(a) * r1 * S) * 16), int((c + math.sin(a) * r1 * S) * 16))
            cv2.line(rings, p0, p1, 0.9, 2, cv2.LINE_AA, 4)
        self.ch_rings = np.clip(rings, 0, 1.2)
        rays = np.zeros((N, N), F32)
        for k in range(24):                                          # flame rays with a curl
            a0 = k / 24 * 2 * np.pi; L = 138 if k % 2 == 0 else 122
            pts = []
            for j in range(13):
                u = j / 12
                rr = 101 + (L - 101) * u
                wdt = 0.07 * (1 - u) ** 0.8
                curl = 0.10 * u * u
                pts.append((a0 - wdt + curl, rr))
            for j in range(12, -1, -1):
                u = j / 12; rr = 101 + (L - 101) * u; wdt = 0.07 * (1 - u) ** 0.8; curl = 0.10 * u * u
                pts.append((a0 + wdt + curl, rr))
            P = np.array([[(c + math.cos(a) * rr * S) * 16, (c + math.sin(a) * rr * S) * 16] for a, rr in pts], np.int32)
            cv2.fillPoly(rays, [P], 1.0, cv2.LINE_AA, 4)
        self.ch_rays = rays
        disc = np.exp(-(r / 62) ** 2) * 0.9 + np.exp(-(r / 30) ** 2) * 0.6
        self.ch_disc = disc.astype(F32)
        self.ch_text = self._text_ring('ॐ नमो भगवते वासुदेवाय ॥ ', 82, 9, N, S, repeat=2)

    def _text_ring(self, text, rad, size_px, N, S, repeat=1, font=None):
        """render a line of text and wrap it around a circle (polar remap)"""
        f = font or ImageFont.truetype(FONT('NotoSansDevanagari[wdth,wght].ttf'), int(size_px * S * 2),
                                       layout_engine=ImageFont.Layout.RAQM)
        s = text * repeat
        w = int(f.getlength(s)) + 4; h = int(size_px * S * 2 * 1.6)
        im = Image.new('L', (w, h), 0); ImageDraw.Draw(im).text((2, h * 0.08), s, font=f, fill=255)
        strip = np.asarray(im, F32) / 255
        c = N / 2; yy, xx = np.mgrid[0:N, 0:N].astype(F32)
        dx, dy = xx - c, yy - c; r = np.hypot(dx, dy); a = (np.arctan2(dy, dx) / (2 * np.pi) + 0.25) % 1.0
        band_h = size_px * S * 1.6
        my = (rad * S + band_h / 2 - r) / band_h * (h - 1)
        mx = a * (w - 1)
        out = cv2.remap(strip, mx.astype(F32), my.astype(F32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        return out

    # ---------------------------------------------- glowing dialogue words
    def _words(self):
        self.words = []
        for i, (txt, x, y, size, t0, t1) in enumerate(WORDS):
            f = self.F.disp(size)
            if x == 'R':                                             # right column: right-aligned, clear of the chakra
                while f.getlength(txt) > 1050 - 815 and size > 40:
                    size -= 2; f = self.F.disp(size)
                x = 1050 - f.getlength(txt) / 2
            bb = f.getbbox(txt); w, h = bb[2] - bb[0] + 80, bb[3] - bb[1] + 80
            im = Image.new('L', (w, h), 0); ImageDraw.Draw(im).text((40 - bb[0], 40 - bb[1]), txt, font=f, fill=255)
            a = np.asarray(im, F32) / 255
            g1 = cv2.GaussianBlur(a, (0, 0), 5); g2 = cv2.GaussianBlur(a, (0, 0), 16)
            seg = seg_texture(h, w, 100 + i, 3, 14)
            xx = int(min(max(x - w / 2, -20), W + 20 - w))                  # keep the glyphs inside the frame (pad is 40 px)
            xx = max(xx, 0); a = a[:, :min(w, W - xx)]; seg = seg[:, :a.shape[1]]
            self.words.append(dict(a=a, g1=g1, g2=g2, seg=seg, x=xx, y=int(y - h / 2), t0=t0, t1=t1))

    # ---------------------------------------------- glyph sprites for rain + embers
    def _glyphs(self):
        f = ImageFont.truetype(FONT('NotoSansDevanagari[wdth,wght].ttf'), 26, layout_engine=ImageFont.Layout.RAQM)
        chars = list('अआइईउऊएऐओऔकखगघचछजझटठडढणतथदधनपफबभमयरलवशषसहक्षत्रज्ञॐ') + ['श्री', 'ॐ', '॥', 'धर्म', 'कृ']
        self.rain = []
        for ch in chars:
            im = Image.new('L', (40, 40), 0); ImageDraw.Draw(im).text((4, -4), ch, font=f, fill=255)
            self.rain.append(np.asarray(im, F32) / 255)
        fe = ImageFont.truetype(FONT('NotoSansDevanagari[wdth,wght].ttf'), 22, layout_engine=ImageFont.Layout.RAQM)
        self.ember_glyph = []
        for ch in ('ॐ', 'श्री', 'ॐ', '॥'):
            im = Image.new('L', (44, 36), 0); ImageDraw.Draw(im).text((4, -4), ch, font=fe, fill=255)
            self.ember_glyph.append(cv2.GaussianBlur(np.asarray(im, F32) / 255, (0, 0), 0.5))
        r = np.random.default_rng(3)
        self.drops = [dict(x=int(24 + 36 * k), sp=r.uniform(40, 110), ph=r.uniform(0, 3000), n=int(r.integers(6, 14)),
                           g=r.integers(0, len(self.rain), 40)) for k in range(29)]
        self.emb = r.random((110, 7))

    def _iris_rings(self):
        S = 1; N = 200
        self.ir_N = N
        self.ir_ring = self._text_ring('क्लैब्यं मा स्म गमः पार्थ ॥ ', 66, 8.5, N, S, repeat=1)
        yy, xx = np.mgrid[0:N, 0:N].astype(F32); r = np.hypot(xx - N / 2, yy - N / 2)
        self.ir_lines = np.exp(-((r - 54) / 0.9) ** 2) + np.exp(-((r - 78) / 0.7) ** 2) * 0.7


AS = None


# ====================================================================== the band (Kling clip)
def clip_time(t):
    if t < CLIP_IN: return 0.0
    if t < CLIP_OUT: return (t - CLIP_IN) * 5.0 / (CLIP_OUT - CLIP_IN)
    u = (t - CLIP_OUT) * 0.45                                       # slow boomerang over the last 1.4 s
    k = u % 2.8; k = k if k < 1.4 else 2.8 - k
    return 5.0 - k


def kling_frame(c):
    f = min(max(c * AS.kfps, 0), len(AS.kling) - 1)
    i0 = int(f); i1 = min(i0 + 1, len(AS.kling) - 1); a = f - i0
    return (AS.kling[i0].astype(F32) * (1 - a) + AS.kling[i1].astype(F32) * a) / 255


def band_M(t):
    """affine Kling px -> screen px, with a slow push-in towards the eyes"""
    s = 1.0 + 0.10 * ease((t - OPEN_T0) / (DUR - OPEN_T0)) + 0.008 * math.sin(t * 0.9)
    Fx, Fy = 735.0, 420.0
    Zx, Zy = KS * Fx, BAND_Y0 + KS * Fy
    a = s * KS
    return np.array([[a, 0, Zx * (1 - s)], [0, a, Zy * (1 - s) + s * BAND_Y0]], F32)


def kmap(p, t):
    M = band_M(t); return (M[0, 0] * p[0] + M[0, 2], M[1, 1] * p[1] + M[1, 2])


def band_open(t):
    return eio((t - OPEN_T0) / (OPEN_T1 - OPEN_T0))


def render_band(img, t):
    k = band_open(t)
    if k <= 0: return img
    h = max(3.0, BAND_H * k)
    y0, y1 = int(960 - h / 2), int(960 + h / 2)
    src = kling_frame(clip_time(t))
    src = np.clip((src - 0.02) * 1.06, 0, 1) ** 1.05                  # slightly deeper blacks
    fr = cv2.warpAffine(src, band_M(t), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    if k < 1:                                                          # rows glitch sideways while the band opens
        g = (1 - k) ** 2
        r = np.random.default_rng(int(t * 30))
        for yy in range(y0, y1, 6):
            sh = int(r.normal(0, 60 * g))
            if sh: fr[yy:yy + 6] = np.roll(fr[yy:yy + 6], sh, 1)
    m = np.zeros((H, 1), F32); m[y0:y1] = 1
    yy = np.arange(H, dtype=F32)[:, None]
    vign = 1 - 0.35 * clamp(1 - np.minimum(yy - y0, y1 - yy) / 90) ** 2     # soft dark edge top/bottom
    xx = np.arange(W, dtype=F32)[None, :]
    vign = vign * (1 - 0.25 * (np.abs(xx - 540) / 540) ** 3)
    img = img * (1 - m[..., None]) + fr * (m * vign)[..., None]
    # bright scan edges while opening
    e = (1 - ease((t - OPEN_T1) / 0.6))
    if e > 0:
        for yb in (y0, y1):
            img += (np.exp(-((yy - yb) / 2.0) ** 2) * e)[..., None] * np.array([1.0, 0.85, 0.45], F32) * 0.9
            img += (np.exp(-((yy - yb) / 14.0) ** 2) * e * 0.35)[..., None] * GOLD
    return img


# ====================================================================== chakra + silhouette
def rotate(img, deg, N):
    M = cv2.getRotationMatrix2D((N / 2, N / 2), deg, 1.0)
    return cv2.warpAffine(img, M, (N, N), flags=cv2.INTER_LINEAR)


def render_chakra(img, t):
    N, S = AS.ch_N, AS.ch_S
    sweep_r = eio((t - 0.30) / 0.75); sweep_ray = eio((t - 0.85) / 0.9); sweep_txt = eio((t - 1.25) / 0.8)
    if sweep_r <= 0: return img
    spin = 1.0 + 3.0 * ease((t - 8.4) / 1.5) + 4.0 * math.exp(-((t - 12.6) / 0.4) ** 2)
    rot = 8 * t + 6 * max(t - 8.4, 0) ** 1.3                          # degrees; speeds up once the eyes open
    A = AS.ch_ang
    rings = AS.ch_rings * (A < sweep_r)
    rays = rotate(AS.ch_rays, -rot, N) * (A < sweep_ray)
    txt = rotate(AS.ch_text, rot * 0.7, N) * (A < sweep_txt)
    head = np.exp(-(((A - sweep_ray) % 1.0) / 0.02) ** 2) * (sweep_ray < 1) * rays * 2.0   # bright build head
    lum = rings * 0.95 + rays * (0.75 + 0.2 * math.sin(t * 3)) + txt * 0.8 + head
    lum += AS.ch_disc * (0.55 - 0.38 * band_open(t)) * ease((t - 0.6) / 1.2) * (1 + 0.15 * math.sin(t * 2.2))
    flash = (1.0 - 0.25 * band_open(t)) * (1.0 + 0.5 * math.exp(-((t - 12.6) / 0.35) ** 2) + 0.2 * ease((t - 8.4) / 1.5))
    n = int(N / S * AS.ch_disp)
    lum = cv2.resize(lum, (n, n), interpolation=cv2.INTER_AREA) * flash
    cx, cy = AS.chakra_c
    x0, y0 = int(cx - n / 2), int(cy - n / 2)
    layer = lum[..., None] * GOLD * 1.1
    glow = cv2.GaussianBlur(lum, (0, 0), 9)[..., None] * FIRE * 0.6
    img[y0:y0 + n, x0:x0 + n] += layer + glow
    return img


def render_silhouette(img, t):
    k = ease((t - 0.55) / 1.0)
    if k <= 0: return img
    a = AS.sil_a[..., None] * k
    body = np.array([0.035, 0.03, 0.04], F32)
    img = img * (1 - a * 0.94) + body * a * 0.94
    pulse = 0.85 + 0.15 * math.sin(t * 2.4)
    img += (AS.sil_rim * k * pulse)[..., None] * np.array([0.35, 0.78, 1.0], F32) * 0.95
    img += (AS.sil_glow * k * 0.5)[..., None] * FIRE
    return img


# ====================================================================== eyes: glow + shlok rings
def render_eyes(img, t):
    c = clip_time(t)
    open_k = ease((c - 1.9) / 1.6)
    if open_k <= 0: return img
    N = AS.ir_N
    for i, p in enumerate(AS.irises):
        x, y = kmap(p, t)
        x0, y0 = int(x - N / 2), int(y - N / 2)
        yy, xx = np.mgrid[0:N, 0:N].astype(F32); r = np.hypot(xx - N / 2, yy - N / 2)
        glow = np.exp(-(r / 34) ** 2) * 0.22 + np.exp(-(r / 70) ** 2) * 0.12
        g = open_k * (0.8 + 0.2 * math.sin(t * 3.1 + i))
        ring_k = ease((t - 9.0) / 1.0) * (1 - 0.0)
        rot = (25 * t) * (1 if i == 0 else -1)
        ring = rotate(AS.ir_ring, rot, N) * 0.9 + rotate(AS.ir_lines, 0, N) * 0.5
        lay = glow[..., None] * FIRE * g + (ring * ring_k)[..., None] * GOLD
        ys0, xs0 = max(y0, 0), max(x0, 0); ys1, xs1 = min(y0 + N, H), min(x0 + N, W)
        img[ys0:ys1, xs0:xs1] += lay[ys0 - y0:ys1 - y0, xs0 - x0:xs1 - x0]
    return img


# ====================================================================== dialogue words
def render_words(img, t):
    for w in AS.words:
        if t < w['t0'] or t > w['t1'] + 0.4: continue
        p = (t - w['t0']) / 0.45
        vis = clamp((p * 1.2 - w['seg']) / 0.2) * w['a']                # stroke-by-stroke reveal
        head = np.exp(-((p * 1.2 - w['seg'] - 0.05) / 0.06) ** 2) * w['a'] * (p < 1.3)
        out = 1 - ease((t - w['t1']) / 0.35)
        flick = 0.85 + 0.15 * math.sin(t * 17 + w['x']) * math.sin(t * 7.3)
        hit = 1 + 0.8 * math.exp(-((t - w['t0'] - 0.35) / 0.18) ** 2)
        h, wd = vis.shape; x0, y0 = w['x'], w['y']
        sl = img[y0:y0 + h, x0:x0 + wd]
        core = np.array([0.35, 0.62, 1.0], F32)
        a3 = (vis * out)[..., None]
        shade = cv2.GaussianBlur(np.maximum(vis, w['a'] * clamp(p * 2)), (0, 0), 9)[..., None] * out
        sl[:] = sl * (1 - np.clip(shade * 1.4, 0, 0.75))                 # dark halo so words read over gold
        sl[:] = sl * (1 - a3 * 0.9) + core * a3 * flick
        glow = (cv2.GaussianBlur(vis, (0, 0), 5) * 0.9 + cv2.GaussianBlur(vis, (0, 0), 16) * 0.8) * out * hit
        sl += glow[..., None] * RED * flick + (head * out)[..., None] * np.array([0.7, 0.9, 1.0], F32)
    return img


# ====================================================================== margins: rain, terminal, editor
def render_rain(img, t):
    k = 0.6 + 0.4 * ease((t - 1.5) / 1.0)
    slow = 1 - 0.6 * ease((t - 6.5) / 2.0)                               # the rain slows when he opens his eyes
    for d in AS.drops:
        head = (d['ph'] + t * d['sp'] * slow) % (H + 400) - 200
        for j in range(d['n']):
            y = int(head - j * 34); x = d['x']
            if y < 0 or y > H - 40: continue
            if BAND_Y0 - 60 < y < BAND_Y1 + 20: continue
            fade = (1 - j / d['n']) ** 1.6 * k
            near = clamp(np.array(min(abs(y - BAND_Y0), abs(y - BAND_Y1)) / 160.0))
            g = AS.rain[int(d['g'][(j + int(t * 2)) % 40])]
            v = float(0.16 * fade * near) + (0.25 if j == 0 else 0)
            img[y:y + 40, x - 20:x + 20] += g[..., None] * np.array([0.95, 0.55, 0.22], F32) * v * k
    return img


def panel(img, x0, y0, x1, y1, title, alpha=0.86):
    img[y0:y1, x0:x1] = img[y0:y1, x0:x1] * (1 - alpha) + np.array([0.045, 0.03, 0.025], F32) * alpha
    img[y0:y0 + 44, x0:x1] = img[y0:y0 + 44, x0:x1] * 0.3 + np.array([0.09, 0.065, 0.05], F32)
    cv2.rectangle(img, (x0, y0), (x1 - 1, y1 - 1), (0.32, 0.22, 0.15), 1, cv2.LINE_AA)
    for i, c in enumerate([(0.35, 0.37, 0.95), (0.25, 0.75, 0.98), (0.35, 0.82, 0.40)]):
        cv2.circle(img, (x0 + 24 + i * 24, y0 + 22), 7, c, -1, cv2.LINE_AA)
    return img


def render_text_layer(t):
    """terminal (top) + editor (bottom) as one RGBA layer, cached when nothing changed"""
    F = AS.F
    term = tuple(typed(s, a, b, t) if b > a else (s if t >= a else '') for s, a, b, _ in TERM)
    eyes_ok = t >= 8.6
    code = tuple(typed(s, a, b, t) for s, a, b in CODE)
    shl = tuple(typed(s, a, b, t) for s, a, b in SHLOK)
    blink = int(t * 2.2) % 2
    key = (term, eyes_ok, code, shl, blink)
    if key in AS.cache: return AS.cache[key]
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    # --- terminal
    y = 150
    for (s_full, a, b, kind), s in zip(TERM, term):
        if not s: continue
        if kind == 'wait' and eyes_ok: s = s.replace('[..]', '[ok]'); kind = 'ok'
        if kind == 'p':
            d.text((70, y), s[:3], font=F.monoT, fill=(80, 235, 115, 255))
            d.text((70 + F.monoT.getlength('>>> '), y), s[4:], font=F.monoT, fill=(240, 225, 205, 255))
        else:
            tag, rest = s[:4], s[4:]
            col = {'ok': (115, 235, 115), 'wait': (255, 195, 75)}[kind]
            d.text((70, y), tag, font=F.monoT, fill=col + (255,))
            d.text((70 + F.monoT.getlength(tag), y), rest, font=F.monoT, fill=(205, 215, 230, 235))
        last_y = y; y += 52
    # cursor after the prompt while typing
    if term[0] and len(term[0]) < len(TERM[0][0]) or (term[0] and not term[1] and blink):
        cx = 70 + F.monoT.getlength(term[0]) + 4
        d.rectangle([cx, 154, cx + 16, 190], fill=(240, 225, 205, 230))
    for i, s in enumerate(shl):
        if s: d.text((70, 440 + i * 56), s, font=F.shlok, fill=(90, 200, 255, 255))
    # --- editor
    y = BAND_Y1 + 118
    active = max([i for i, (s, a, b) in enumerate(CODE) if t >= a] or [-1])
    for i, ((s_full, a, b), s) in enumerate(zip(CODE, code)):
        yy = y + i * 54
        if i == active:
            d.rectangle([44, yy - 6, W - 44, yy + 44], fill=(60, 35, 25, 120))
        if t >= 2.75: d.text((58, yy + 2), f'{i + 1:>2}', font=F.small, fill=(110, 105, 100, 255))
        if s:
            ex = draw_mixed(d, 110, yy, s, F, syntax_colours(s))
            if i == active and (len(s) < len(s_full) or blink):
                d.rectangle([ex + 2, yy + 2, ex + 5, yy + 40], fill=(255, 210, 140, 230))
    arr = np.asarray(im, F32) / 255
    if len(AS.cache) > 4: AS.cache.clear()
    AS.cache[key] = arr
    return arr


def render_margins(img, t):
    vis_t = ease((t - 0.05) / 0.3)
    img = panel(img, 40, 90, W - 40, 600, '', 0.80 * vis_t) if vis_t > 0 else img
    ed = ease((t - 2.75) / 0.4)
    if ed > 0: img = panel(img, 40, BAND_Y1 + 50, W - 40, BAND_Y1 + 470, '', 0.82 * ed)
    lay = render_text_layer(t)
    a = lay[..., 3:4]; rgb = lay[..., 2::-1]
    img = img * (1 - a) + rgb * a
    # file names in the title bars
    return img


def render_titles(img, t):
    if t > 0.05: cv2.putText(img, 'krishna  -  python3', (140, 120), cv2.FONT_HERSHEY_SIMPLEX, 0.62, (0.55, 0.52, 0.5), 1, cv2.LINE_AA)
    if t > 2.75: cv2.putText(img, 'dharma.py', (140, BAND_Y1 + 80), cv2.FONT_HERSHEY_SIMPLEX, 0.62, (0.55, 0.52, 0.5), 1, cv2.LINE_AA)
    return img


# ====================================================================== embers
def render_embers(img, t):
    if t < 2.3: return img
    k = ease((t - 2.3) / 1.5) * (1 + 0.6 * ease((t - 8.4) / 1.0))
    for i, (u, v, sp, wob, sz, kind, ph) in enumerate(AS.emb):
        life = 3.5 + 2 * v
        age = (t - 2.3 + ph * life) % life
        x = 40 + u * 1000 + 30 * math.sin(age * (1 + wob) + i)
        y = BAND_Y1 - 10 - age * (50 + 90 * sp)
        if y < BAND_Y0 - 30: continue
        b = math.sin(math.pi * age / life) * k * (0.6 + 0.4 * math.sin(t * 9 + i * 3))
        if kind < 0.28:                                                  # tiny Om / Shri glyph ember
            g = AS.ember_glyph[i % len(AS.ember_glyph)]
            h, w = g.shape; xi, yi = int(x - w / 2), int(y - h / 2)
            if 0 <= xi and xi + w < W and 0 <= yi and yi + h < H:
                img[yi:yi + h, xi:xi + w] += g[..., None] * GOLD * b * 0.9
        else:
            r = 1.2 + 2.2 * sz
            cv2.circle(img, (int(x), int(y)), int(r), tuple(float(c * b * 0.9) for c in GOLD), -1, cv2.LINE_AA)
    return img


# ====================================================================== one frame
def frame(t):
    img = np.zeros((H, W, 3), F32)
    img = render_rain(img, t)
    img = render_band(img, t)
    img = render_eyes(img, t)
    img = render_chakra(img, t)
    img = render_silhouette(img, t)
    img = render_embers(img, t)
    img = render_words(img, t)
    img = render_margins(img, t)
    img = render_titles(img, t)
    # handle
    if t > 3.0:
        cv2.putText(img, '@arpita_techai', (W // 2 - 95, 1845), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0.45, 0.45, 0.45), 1, cv2.LINE_AA)
    # bloom
    b = cv2.resize(np.maximum(img - 0.7, 0), (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    img = img + cv2.resize(cv2.GaussianBlur(b, (0, 0), 3) * 0.6 + cv2.GaussianBlur(b, (0, 0), 10) * 0.4, (W, H))
    img *= 1 - ease((t - FADE_T) / (DUR - FADE_T))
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
            cv2.putText(th, f'{t:.1f}', (5, 18), 0, 0.5, (0, 255, 255), 1); tiles.append(th)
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

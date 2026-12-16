"""Soundtrack for krishna.awaken(): tanpura drone, key clicks timed to the typing, chakra shimmer,
band whoosh, temple bells when the eyes open, a hit on every dialogue word, shankh + final strike.
python krishna_audio.py out.wav"""
import sys, wave, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
sys.path.insert(0, __import__('os').path.dirname(__file__))
import krishna_code as K
SR, DUR = 48000, K.DUR
N = int(SR * DUR); L = np.zeros(N); R = np.zeros(N); RV = np.zeros(N)
rng = np.random.default_rng(7)
def flt(x, f, k): return sosfilt(butter(2, f, btype=k, fs=SR, output='sos'), x)
def env(n, a, d): t = np.arange(n) / SR; return np.minimum(t / max(a, 1e-4), 1) * np.exp(-np.maximum(t - a, 0) / d)
def add(sig, t0, g, pan=0.0, rev=0.3):
    i = int(t0 * SR)
    if i >= N: return
    sig = sig[:N - i] * g
    L[i:i + len(sig)] += sig * np.cos((pan + 1) * np.pi / 4); R[i:i + len(sig)] += sig * np.sin((pan + 1) * np.pi / 4)
    RV[i:i + len(sig)] += sig * rev
def noise(d): return rng.standard_normal(int(d * SR))
def key():
    n = int(0.045 * SR); return flt(noise(0.045), [1800, 7500], 'band') * env(n, 0.0005, 0.006)
def bell(f, d=3.0, bright=1.0):                                             # temple bell: inharmonic partials
    n = int(d * SR); t = np.arange(n) / SR
    return sum(a * np.sin(2 * np.pi * f * m * t + m) * np.exp(-t / (dd * d / 3)) for m, a, dd in
               [(1, 1, 1.4), (2.76, 0.55 * bright, 0.7), (5.4, 0.3 * bright, 0.35), (8.93, 0.15 * bright, 0.18), (0.5, 0.35, 1.6)])
def whoosh(d, f0, f1):
    n = int(d * SR); x = noise(d); out = np.zeros(n); blk = 1024
    for i in range(0, n, blk):
        fc = f0 * (f1 / f0) ** (i / n)
        y = flt(x[max(i - 2048, 0):i + blk], [max(fc * 0.6, 40), min(fc * 1.6, 18000)], 'band')[-min(blk, n - i):]; out[i:i + len(y)] = y
    p = np.arange(n) / n; return out * np.sin(np.pi * p) ** 1.5
def boom(d=2.2, f=48):
    n = int(d * SR); t = np.arange(n) / SR
    return np.sin(2 * np.pi * f * t * (1 + 0.6 * np.exp(-t / 0.08))) * env(n, 0.004, 0.6) + flt(noise(d), 180, 'low') * env(n, 0.002, 0.15) * 0.6
def tanpura(d, f):                                                          # plucked drone string with jawari buzz
    n = int(d * SR); t = np.arange(n) / SR
    s = sum(np.sin(2 * np.pi * f * m * t + rng.uniform(0, 6)) / m ** 0.8 * (1 + 0.3 * np.sin(2 * np.pi * 0.3 * m * t)) for m in range(1, 14))
    return flt(s, 3500, 'low') * env(n, 0.02, d / 2.2)
def shankh(d, f=233):                                                       # conch: breathy, slowly rising
    n = int(d * SR); t = np.arange(n) / SR
    fm = f * (1 + 0.03 * np.minimum(t / d * 2, 1)) * (1 + 0.004 * np.sin(2 * np.pi * 5.5 * t))
    ph = 2 * np.pi * np.cumsum(fm) / SR
    s = sum(np.sin(m * ph) / m ** 1.2 for m in range(1, 10)) + flt(noise(d), [f * 2, f * 6], 'band') * 0.25
    e = np.minimum(t / (d * 0.45), 1) ** 1.5 * np.minimum((d - t) / 0.35, 1)
    return flt(s, [150, 2500], 'band') * e

# chakra shimmer while it assembles (0.3-1.8 s)
sh = noise(1.7); sh = flt(sh, [5000, 14000], 'band') * np.linspace(0, 1, len(sh)) ** 2
add(sh, 0.3, 0.06, 0.0, 0.6)
# tanpura cycle (Pa Sa Sa Sa) from the band reveal
Sa = 138.6
t = 1.85; pat = [Sa * 1.5 / 2, Sa, Sa, Sa / 2]; i = 0
while t < DUR - 0.5:
    add(tanpura(2.6, pat[i % 4]), t, 0.09, [-0.4, 0.2, 0.4, -0.1][i % 4], 0.5); t += 0.62; i += 1
# band reveal: whoosh + low hit
add(whoosh(1.2, 200, 3000), 1.55, 0.25, 0.0, 0.4); add(boom(2.0, 46), 1.85, 0.5, 0.0, 0.4)
# typing + terminal lines + word hits from the renderer's own timeline
for tt, kind in K.events():
    if kind == 'key': add(key(), tt, 0.10, rng.uniform(-0.3, 0.3), 0.1)
    elif kind == 'line': add(bell(1760, 0.6, 0.3), tt, 0.035, 0.3, 0.3)
    elif kind == 'word': add(boom(1.4, 62), tt + 0.3, 0.22, 0.0, 0.5); add(whoosh(0.5, 3000, 500), tt, 0.06, 0.0, 0.3)
# eyes open: temple bells
add(bell(392, 4.0), 6.3, 0.16, -0.2, 0.8); add(bell(588, 3.5), 8.55, 0.12, 0.2, 0.8)
# shankh into the final words, last strike + bell on "पार्थ"
add(shankh(1.9), 10.9, 0.22, 0.0, 0.6)
add(boom(3.0, 40), 12.6, 0.8, 0.0, 0.6); add(bell(294, 5.0), 12.6, 0.2, 0.0, 0.9)

ir = rng.standard_normal(int(3.0 * SR)) * np.exp(-np.arange(int(3.0 * SR)) / SR / 0.9); ir = flt(ir, 5000, 'low'); ir /= np.sqrt((ir ** 2).sum())
wet = fftconvolve(RV, ir)[:N]
out = np.stack([L + wet * 0.8, R + wet * 0.8], 1)
out = np.tanh(out / (np.abs(out).max() + 1e-9) * 1.5) * 0.9
k = int(0.5 * SR); out[-k:] *= np.linspace(1, 0, k)[:, None]
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out * 32767).astype(np.int16).tobytes())
print('ok')

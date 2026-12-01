"""Original music bed + sound effects for the hero demo video, synthesised from scratch (no samples).
Reads events.json from record.js and writes audio.wav (44.1 kHz stereo, 16-bit)."""
import json, math, sys, wave
import numpy as np

SR = 44100
ev = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'events.json'))
DUR = ev['frames'] / ev['fps']
N = int(DUR * SR) + SR
rng = np.random.default_rng(7)
music = np.zeros((N, 2)); sfx = np.zeros((N, 2))

def t_(n): return np.arange(n) / SR
def env_ad(n, a, d):
    e = np.ones(n); na = max(1, int(a * SR)); e[:na] = np.linspace(0, 1, na)
    e[na:] = np.exp(-np.arange(n - na) / (d * SR)); return e
from scipy.signal import lfilter
def lp(x, fc):  # one-pole low-pass
    a = math.exp(-2 * math.pi * fc / SR)
    return lfilter([1 - a], [1, -a], x)
def hp(x, fc): return x - lp(x, fc)
def bp(x, lo, hi): return lp(hp(x, lo), hi)
def add(buf, start, sig, gain=1.0, pan=0.0):
    i = int(start * SR)
    if i >= len(buf) or i < 0: return
    sig = sig[: len(buf) - i]
    l, r = math.cos((pan + 1) * math.pi / 4), math.sin((pan + 1) * math.pi / 4)
    buf[i:i + len(sig), 0] += sig * gain * l * 1.414; buf[i:i + len(sig), 1] += sig * gain * r * 1.414
def hz(midi): return 440 * 2 ** ((midi - 69) / 12)

# ---------------------------------------------------------------- instruments
def mallet(f, dur=0.5):
    n = int(dur * SR); t = t_(n)
    s = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 4.0 * t) * np.exp(-t / 0.03) + 0.15 * np.sin(2 * np.pi * f * 2.0 * t)
    return s * env_ad(n, 0.002, 0.16)
def pad(freqs, dur):
    n = int(dur * SR); t = t_(n); s = np.zeros(n)
    for f in freqs:
        for d in (-0.12, 0.0, 0.12):
            ph = rng.random() * 2 * np.pi
            s += 2 * ((f * (1 + d / 100) * t + ph / (2 * np.pi)) % 1) - 1
    s = lp(s / (len(freqs) * 3), 1400)
    e = np.minimum(1, t / 0.25) * np.minimum(1, (dur - t) / 0.3).clip(0)
    return s * e
def bass(f, dur):
    n = int(dur * SR); t = t_(n)
    s = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t)
    return s * env_ad(n, 0.005, dur * 0.7) * np.minimum(1, (dur - t) / 0.02).clip(0)
def kick():
    n = int(0.28 * SR); t = t_(n); f = 48 + 90 * np.exp(-t / 0.035)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.11)
def clap():
    n = int(0.2 * SR); t = t_(n); x = rng.standard_normal(n)
    e = np.exp(-t / 0.05) * (1 + 0.6 * np.exp(-((t - 0.012) / 0.004) ** 2))
    return bp(x, 900, 3800) * e
def hat(open_=False):
    n = int((0.18 if open_ else 0.05) * SR); t = t_(n)
    return hp(rng.standard_normal(n), 7000) * np.exp(-t / (0.06 if open_ else 0.012))

# ---------------------------------------------------------------- music: C  G  Am  F  at 112 bpm
BPM = 112; BEAT = 60 / BPM; BAR = 4 * BEAT
PROG = [(48, [60, 64, 67, 72]), (43, [59, 62, 67, 71]), (45, [60, 64, 69, 72]), (41, [60, 65, 69, 72])]
scene_t = {e['scene']: e['t'] for e in ev['events'] if e['type'] == 'scene'}
end_t = scene_t.get(6, DUR - 3)
bars = int(math.ceil(DUR / BAR))
ARP = [0, 1, 2, 3, 2, 1, 3, 2]
for b in range(bars):
    t0 = b * BAR
    if t0 > DUR: break
    root, chord = PROG[b % 4]
    full = t0 >= scene_t.get(2, 5) - 0.01 and t0 < end_t - 0.01
    if t0 < end_t:
        add(music, t0, pad([hz(m) for m in chord[:3]], BAR + 0.1), 0.10)
        for k in range(4):
            add(music, t0 + k * BEAT, bass(hz(root - 12 if k % 2 == 0 else root), BEAT * 0.9), 0.30 if full else 0.18)
        for k in range(8):
            m = chord[ARP[k]] + (12 if (b % 2 and k in (3, 6)) else 0)
            add(music, t0 + k * BEAT / 2, mallet(hz(m + 12)), 0.16 if full else 0.12, pan=(-0.35 if k % 2 else 0.35))
        for k in range(4):
            if full or k == 0: add(music, t0 + k * BEAT, kick(), 0.55 if full else 0.35)
            if full and k in (1, 3): add(music, t0 + k * BEAT, clap(), 0.22, pan=0.1)
        if full:
            for k in range(8): add(music, t0 + k * BEAT / 2 + (0.012 if k % 2 else 0), hat(k == 7), 0.10 if k % 2 else 0.07, pan=0.3)
# end: sustained C major add9 with bell
add(music, end_t, pad([hz(m) for m in (48, 60, 64, 67, 74)], DUR - end_t + 0.6), 0.16)
add(music, end_t, bass(hz(36), 2.0), 0.35)
add(music, end_t, kick(), 0.5)

# ---------------------------------------------------------------- sound effects
def click():
    n = int(0.03 * SR); t = t_(n)
    return (np.sin(2 * np.pi * 2300 * t) * 0.6 + bp(rng.standard_normal(n), 2000, 6000)) * np.exp(-t / 0.006)
def keytick():
    n = int(0.02 * SR); t = t_(n)
    return bp(rng.standard_normal(n), 2500, 7000) * np.exp(-t / 0.004)
def brick_snap(pitch=1.0):  # plastic brick clicking into place
    n = int(0.07 * SR); t = t_(n)
    body = np.sin(2 * np.pi * 1650 * pitch * t) * np.exp(-t / 0.018) + 0.6 * np.sin(2 * np.pi * 3100 * pitch * t) * np.exp(-t / 0.008)
    return body + 0.7 * bp(rng.standard_normal(n), 2500, 8000) * np.exp(-t / 0.004)
def bell(f, dur=1.2):
    n = int(dur * SR); t = t_(n)
    s = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / (d)) for a, r, d in ((1, 1, 0.6), (0.5, 2.76, 0.25), (0.3, 5.4, 0.12), (0.2, 8.9, 0.06)))
    return s * np.minimum(1, t / 0.002)
def whoosh(dur=0.45):
    n = int(dur * SR); t = t_(n); x = rng.standard_normal(n)
    lo = lp(x, 900); hi = lp(x, 4000)
    mix = np.linspace(0, 1, n) ** 1.5
    e = np.sin(np.pi * np.minimum(1, t / dur)) ** 2
    return (lo * (1 - mix) + hi * mix) * e
def thump():
    n = int(0.25 * SR); t = t_(n)
    return np.sin(2 * np.pi * np.cumsum(70 + 60 * np.exp(-t / 0.03)) / SR) * np.exp(-t / 0.08)
def shimmer(dur=1.6):
    s = np.zeros(int(dur * SR)); notes = [72, 76, 79, 84, 88, 91, 96]
    for i, m in enumerate(notes):
        b = bell(hz(m), 0.8) * 0.5; st = int(i * dur / len(notes) * SR); s[st:st + len(b)] += b[: len(s) - st]
    return s

last_tick = -1
for e in ev['events']:
    t, ty = e['t'], e['type']
    if ty == 'click': add(sfx, t, click(), 0.35)
    elif ty == 'key': add(sfx, t, keytick(), 0.12, pan=rng.uniform(-.2, .2))
    elif ty == 'drop': add(sfx, t, thump(), 0.45); add(sfx, t + 0.02, bell(hz(84), 0.6), 0.10)
    elif ty == 'success': add(sfx, t, bell(hz(88)), 0.20, -0.2); add(sfx, t + 0.12, bell(hz(93)), 0.22, 0.2)
    elif ty == 'whoosh': add(sfx, t - 0.2, whoosh(), 0.30)
    elif ty == 'reveal': add(sfx, t, shimmer(2.0), 0.35)
    elif ty == 'tick':
        if t - last_tick >= 0.06:
            last_tick = t; add(sfx, t, brick_snap(rng.uniform(0.9, 1.15)), 0.30, pan=rng.uniform(-.5, .5))
    elif ty == 'cart': add(sfx, t, click(), 0.35); add(sfx, t + 0.05, bell(hz(91), 0.8), 0.22, -0.2); add(sfx, t + 0.16, bell(hz(96), 1.0), 0.24, 0.2)
    elif ty == 'end': add(sfx, t, bell(hz(84), 2.5), 0.28); add(sfx, t + 0.02, bell(hz(79), 2.5), 0.18)
# brick snaps as the house appears in the wipe
if 'reveal' in [e['type'] for e in ev['events']]:
    rt = next(e['t'] for e in ev['events'] if e['type'] == 'reveal')
    for k in range(10): add(sfx, rt + 0.15 + k * 0.2, brick_snap(1.0 + 0.04 * k), 0.14, pan=-0.6 + k * 0.13)

# ---------------------------------------------------------------- mix + master
mix = music * 0.9 + sfx
mix = mix[: int(DUR * SR)]
fi, fo = int(0.25 * SR), int(1.2 * SR)
mix[:fi] *= np.linspace(0, 1, fi)[:, None]; mix[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 1.5
mix = np.tanh(mix * 1.6) / np.tanh(1.6)                  # gentle limiter
mix *= 0.89 / np.max(np.abs(mix))                        # peak -1 dBFS
rms = math.sqrt(float(np.mean(mix ** 2))); print('duration %.2fs  rms %.1f dBFS' % (DUR, 20 * math.log10(rms)))
with wave.open('audio.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype('<i2').tobytes())

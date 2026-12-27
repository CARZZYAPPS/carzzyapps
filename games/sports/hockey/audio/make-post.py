# Makes the puck hitting the goal post (post-1 to post-3), a high, clear ping, from recordings: a steel tube
# ringing, with a real metal post being struck and a knock of wood (the hard rubber of the puck) only at the very start.
# All public domain (CC0): freesound.org 443391 "rock on metal post" (narrative_svad) and 435223 "Tube hit 08"
# (dersinnsspace), and wood_hit_01 from https://opengameart.org/content/100-cc0-metal-and-wood-sfx by rubberduck.
# Usage: python3 make-post.py <443391 file> <435223 file> <wood_hit_01.ogg> <output folder>   (needs numpy and ffmpeg)
import subprocess, sys, wave
import numpy as np
SR = 44100
post, tube, wood, out = sys.argv[1:5]

def load(f):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)

def high(x, lo):       # takes the hum and wind out from under the recording
    F = np.fft.rfft(x, len(x) * 2); f = np.fft.rfftfreq(len(x) * 2, 1 / SR)
    return np.fft.irfft(F / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 8))[:len(x)]

# One hit from `at` seconds on: cut right where it starts, at a new pitch, fading out by `fade` seconds (to about a third).
def hit(x, at, pitch, fade, lo=250):
    x = high(x[int(at * SR):int((at + 1.8) * SR)], lo)
    p = np.abs(x[:SR // 4]).argmax(); s = max(0, p - 300)
    x = x[s + np.where(np.abs(x[s:p + 1]) > 0.1 * abs(x[p]))[0][0]:]
    x = np.interp(np.arange(0, len(x) - 1, pitch), np.arange(len(x)), x)
    x = x * np.exp(-np.arange(len(x)) / SR / fade)
    return x / np.abs(x).max()

# Only the notes the tube rings at, without the clatter around them: that's what makes it a ping and not a clang.
def ring(x):
    F = np.fft.rfft(x, len(x) * 2); f = np.fft.rfftfreq(len(x) * 2, 1 / SR)
    keep = sum(v * np.exp(-((f - c) / 22) ** 2) for c, v in [(2140, 0.6), (2789, 1), (3374, 0.9), (4870, 1.6)])
    return np.fft.irfft(F * keep)[:len(x)]

A, B, C = load(post), load(tube), load(wood)
for i, (at, p, q) in enumerate([(1.15, 1.2, 1.14), (2.77, 1.15, 1.07), (4.26, 1.25, 1.21)], 1):
    n = int(1.3 * SR); y = np.zeros(n)
    for x, vol in [(hit(ring(B), 0, q, 0.27), 1), (hit(A, at, p, 0.014, 900), 0.8), (hit(C, 0, 1.2, 0.008), 0.2)]:
        m = min(n, len(x)); y[:m] += x[:m] * vol
    y = np.tanh(y / np.abs(y).max() * 1.3)
    y *= np.minimum(1, (n - np.arange(n)) / (0.25 * SR)); y /= np.abs(y).max()
    with wave.open(f"{out}/post-{i}.wav", "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 0.95 * 32767).astype("<i2").tobytes())

# Makes the puck hitting the goal post (post-1 to post-3) from recordings: a real metal post being struck, a steel tube
# ringing on underneath it, and a short knock of wood for the hard rubber of the puck.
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
    x = high(x[int(at * SR):int((at + 1.35) * SR)], lo)
    p = np.abs(x[:SR // 4]).argmax(); s = max(0, p - 300)
    x = x[s + np.where(np.abs(x[s:p + 1]) > 0.1 * abs(x[p]))[0][0]:]
    x = np.interp(np.arange(0, len(x) - 1, pitch), np.arange(len(x)), x)
    x = x * np.exp(-np.arange(len(x)) / SR / fade)
    return x / np.abs(x).max()

A, B, C = load(post), load(tube), load(wood)
for i, (at, p, q) in enumerate([(1.15, 1.0, 1.13), (2.77, 0.95, 1.04), (4.26, 1.06, 1.21)], 1):
    n = int(1.1 * SR); y = np.zeros(n)
    for x, vol in [(hit(A, at, p, 0.5), 1), (hit(B, 0, q, 0.24, 600), 0.42), (hit(C, 0, 1.0, 0.02), 0.45)]:
        m = min(n, len(x)); y[:m] += x[:m] * vol
    y = np.tanh(y / np.abs(y).max() * 2.2)      # a little overload brings the ring up under the clang
    y *= np.minimum(1, (n - np.arange(n)) / (0.25 * SR)); y /= np.abs(y).max()
    with wave.open(f"{out}/post-{i}.wav", "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 0.95 * 32767).astype("<i2").tobytes())

# Makes the stick sounds (shot, slap, pass, catch) from recordings of wood being hit, layered: a sharp crack for the
# blade on the puck, a woody body for the shaft, and the short echo of a rink.
# The recordings are public domain (CC0), "100 CC0 metal and wood SFX" by rubberduck:
# https://opengameart.org/content/100-cc0-metal-and-wood-sfx
# Usage: python3 make-sticks.py <folder with its .ogg files> <output folder>   (needs numpy and ffmpeg)
import subprocess, sys, wave
import numpy as np
SR = 44100
src, out = sys.argv[1:3]
rng = np.random.default_rng(7)

# One hit: cut right where it starts, at a new pitch, fading by `fade` seconds (to about a third).
def hit(name, pitch=1.0, fade=0.03, low=0):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f"{src}/{name}.ogg", "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float)
    p = np.abs(x).argmax(); near = np.abs(x[max(0, p - 260):p]); on = np.where(near > 0.12 * abs(x[p]))[0]
    x = x[max(0, p - 260) + (on[0] if len(on) else 0):]
    x = np.interp(np.arange(0, len(x) - 1, pitch), np.arange(len(x)), x)
    if low: x = band(x, low, 20000)
    x = x * np.exp(-np.arange(len(x)) / SR / fade)
    return x / np.abs(x).max()

def band(x, lo, hi):
    F = np.fft.rfft(x, len(x) * 2); f = np.fft.rfftfreq(len(x) * 2, 1 / SR)
    return np.fft.irfft(F / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 4) / np.sqrt(1 + (f / hi) ** 4))[:len(x)]

def mix(length, layers, drive, echo):
    n = int(length * SR); y = np.zeros(n)
    for x, vol, at in layers:
        i = int(at * SR); m = min(len(x), n - i); y[i:i + m] += x[:m] * vol
    y = np.tanh(y / np.abs(y).max() * drive) / np.tanh(drive)      # a little overload, as a microphone by the ice gives
    t = np.arange(n) / SR
    room = band(rng.standard_normal(n), 500, 3800) * np.exp(-t / 0.13) * (t > 0.012); room /= np.sqrt((room ** 2).sum())
    for at, v in [(0.019, 0.5), (0.034, 0.35), (0.061, 0.3)]: room[int(at * SR)] += v      # the boards and the glass
    wet = np.fft.irfft(np.fft.rfft(y, 2 * n) * np.fft.rfft(room, 2 * n))[:n]
    y = y + wet * echo
    y *= np.minimum(1, (n - np.arange(n)) / (0.06 * SR))
    return y / np.abs(y).max() * 0.95

def save(name, y):
    with wave.open(f"{out}/{name}.wav", "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y * 32767).astype("<i2").tobytes())

for i, p in enumerate([1, 0.94, 1.07], 1):       # three of each, so it never sounds like the same one twice in a row
    crack, snap = ("wood_falling_02", "wood_hit_01") if i != 2 else ("wood_hit_01", "wood_falling_02")
    save(f"slap-{i}", mix(0.6, [(hit(crack, 0.86 * p, 0.03), 1, 0), (hit(snap, 0.95 * p, 0.018), 0.6, 0.0004), (hit("wood_hit_02", p, 0.012, 1500), 0.45, 0), (hit("wood_slam_03", 1.1 * p, 0.045), 0.5, 0)], 2.6, 0.2))
    save(f"shot-{i}", mix(0.4, [(hit(crack, 1.05 * p, 0.016), 1, 0), (hit("wood_hit_02", 1.1 * p, 0.008, 1500), 0.3, 0), (hit("wood_hit_05", 1.15 * p, 0.03), 0.45, 0)], 1.8, 0.18))
    save(f"pass-{i}", mix(0.3, [(hit("wood_falling_04", 1.1 * p, 0.014), 1, 0), (hit("wood_hit_05", 1.3 * p, 0.022), 0.5, 0)], 1.4, 0.12))
    save(f"catch-{i}", mix(0.3, [(hit("wood_falling_04", 0.92 * p, 0.012), 1, 0), (hit("wood_falling_02", 0.8 * p, 0.01), 0.45, 0), (hit("wood_hit_05", 1.05 * p, 0.026), 0.45, 0), (hit("wood_falling_04", 0.95 * p, 0.008), 0.22, 0.048)], 1.3, 0.1))

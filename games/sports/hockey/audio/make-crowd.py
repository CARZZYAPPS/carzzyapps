"""Cuts the arena crowd out of real recordings of hockey games: the hum (murmur), steady cheering, roars and "ohhh"s.
python3 make-crowd.py FOLDER   (needs numpy and ffmpeg; FOLDER holds the freesound.org recordings, named by number:
268932.mp3 and 268938.mp3 (Detroit, Joe Louis Arena), 398258.mp3 (New York, Madison Square Garden), 629884.mp3 (Montreal))"""
import pathlib, subprocess, sys
import numpy as np

RATE, LOOP_IN = 44100, 0.2          # the loops start this far in (js/audio.js)
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent

def cut(name, at, length):
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(at), "-t", str(length), "-i", src / f"{name}.mp3", "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], stdout=subprocess.PIPE, check=True).stdout
    return np.frombuffer(pcm, np.float32).astype(float)[: int(length * RATE)]

# Rumble out, and a little brighter: the microphones were far away, high up in the stands.
def clean(a, low=110, bright=1.7):
    f, hz = np.fft.rfft(a), np.fft.rfftfreq(len(a), 1 / RATE)
    return np.fft.irfft(f * (hz / low) ** 2 / (1 + (hz / low) ** 4) ** 0.5 * (1 + (bright - 1) * hz ** 2 / (hz ** 2 + 1500 ** 2)), len(a))
rms = lambda a: np.sqrt(np.mean(a ** 2))

# The end runs into the beginning, so it can go around and around.
def ring(a, fade=1.5):
    n = int(fade * RATE); k = np.linspace(0, 1, n)
    return np.concatenate([a[:n] * np.sqrt(k) + a[-n:] * np.sqrt(1 - k), a[n:-n]])

def level(a, win=0.4, most=1.25):       # nobody louder than the rest
    w = int(win * RATE); q = np.sqrt(np.convolve(np.pad(a ** 2, w, mode="wrap"), np.ones(w) / w, "same")[w:-w])
    return a * np.minimum(most, np.median(q) / (q + 1e-9))

def save(name, a, rate="96k"):
    peak = np.abs(a).max()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-b:a", rate, out / f"{name}.mp3"], input=np.clip(a, -0.98, 0.98).astype(np.float32).tobytes(), check=True)
    print(f"{name}: {len(a) / RATE:.1f} s, average {20 * np.log10(rms(a)):.1f} dB, peak {peak:.2f}")

def loop(name, a, db):
    a = a * 10 ** (db / 20) / rms(a)
    print("  loop length", len(a) / RATE)
    save(name, np.take(a, np.arange(-int(LOOP_IN * RATE), len(a) + RATE // 2), mode="wrap"))

def shot(name, a, at_in=0.05, fade=1.2, top=0.95):
    n, m = int(at_in * RATE), int(fade * RATE)
    a = a.copy(); a[:n] *= np.linspace(0, 1, n); a[-m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2
    a = np.tanh(a / np.abs(a).max() * 1.8)      # fuller: the few loudest instants held back
    save(name, a / np.abs(a).max() * top)

# the hum: two arenas, each over itself a few times so no one voice is understood
hum = 0
for name, at in (("268932", 194.5), ("268938", 183)):
    a = level(ring(clean(cut(name, at, 17.5))))
    hum = hum + sum(np.roll(a, int(len(a) * k)) for k in (0, 0.23, 0.47, 0.71)) / rms(a)
loop("murmur", hum, -21)
loop("cheering", level(ring(clean(cut("629884", 0.3, 15.5), bright=1)), most=2), -17)
shot("cheer-1", clean(cut("268938", 118.1, 8)))
shot("cheer-2", clean(cut("398258", 304.4, 5.6)))
shot("ooh-1", clean(cut("268932", 125.7, 3.8)), fade=1)
shot("ooh-2", clean(cut("268932", 175.9, 4.2)), fade=1)
shot("ooh-3", clean(cut("398258", 256.3, 3.6)), fade=1)

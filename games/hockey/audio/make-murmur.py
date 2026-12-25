"""Blurs a crowd recording so no single voice can be picked out: lays copies of its loop over each other, each
starting somewhere else, and takes the edge off speech. Run on the original recording, not on its own output:
python3 make-murmur.py original.mp3 murmur.mp3   (needs numpy and ffmpeg)"""
import subprocess, sys
import numpy as np

RATE, LOOP_IN, LOOP = 44100, 0.2, 24.0          # the loop points js/audio.js uses
src, out = sys.argv[1:3]
pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], stdout=subprocess.PIPE, check=True).stdout
a = np.frombuffer(pcm, np.float32).astype(float)
n = int(LOOP * RATE)
ring = a[int(LOOP_IN * RATE):][:n]
# even out moments where one person is louder than the rest
win = RATE // 5
level = np.sqrt(np.convolve(np.pad(ring ** 2, win, mode="wrap"), np.ones(win) / win, "same")[win:-win])
ring = ring * np.minimum(1, np.median(level) / (level + 1e-9))
mix = sum(np.roll(ring, int(n * k)) for k in (0, 0.093, 0.187, 0.296, 0.378, 0.481, 0.569, 0.664, 0.773, 0.871))
# speech is understood from its high notes
f = np.fft.rfft(mix)
hz = np.fft.rfftfreq(n, 1 / RATE)
mix = np.fft.irfft(f / (1 + (hz / 1100) ** 4) ** 0.5, n)
mix *= np.sqrt(np.mean(a ** 2) / np.mean(mix ** 2))
full = np.take(mix, np.arange(-int(LOOP_IN * RATE), n + RATE // 2), mode="wrap")
full = np.clip(full, -0.98, 0.98)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-b:a", "80k", out], input=full.astype(np.float32).tobytes(), check=True)

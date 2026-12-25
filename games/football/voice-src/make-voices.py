"""Records the Football commentators with Kokoro (an open voice model, Apache 2.0).

Run it after changing js/commentary-lines.js or the player and team names:

    pip install kokoro soundfile          (Python 3.10 to 3.12; also needs ffmpeg and node)
    python games/football/voice-src/make-voices.py CACHE_FOLDER

Sentences already in the cache folder aren't recorded again, so only what changed takes
time. All of it takes about half an hour. "--record 2/4" records only the second quarter,
to run four at once; finish with a plain run. Then change VERSION in js/voice.js.
"""
import hashlib, json, os, re, shutil, subprocess, sys

import numpy as np
import soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "voice")
RATE = 24000
# voice, normal speed, big-play speed
VOICES = {"cal": ("am_fenrir", 1.12, 1.2), "duke": ("am_michael", 1.06, 1.06)}
# names the model gets wrong: how to say them (Kokoro's phonemes)
SAY = {}

cache = sys.argv[1]
os.makedirs(cache, exist_ok=True)
jobs = json.loads(subprocess.check_output(["node", "--no-warnings", os.path.join(HERE, "jobs.mjs")]))


def setup(job):
    voice, normal, fast = VOICES["duke" if job["who"] == "duke" else "cal"]
    return voice, fast if job["fast"] else normal


def path(job):
    return os.path.join(cache, hashlib.sha1(repr((setup(job), job["text"], SAY)).encode()).hexdigest()[:20])


pipe = None


def record(job):
    global pipe
    if pipe is None:
        import torch
        if not hasattr(torch.jit, "script"):  # gone in the newest torch, but spaCy still wants it
            torch.jit.script = lambda f=None, *a, **k: f
        from kokoro import KPipeline
        torch.set_num_threads(int(os.environ.get("THREADS", os.cpu_count())))
        pipe = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
    voice, speed = setup(job)
    text = job["text"]
    said = text
    for name, ph in SAY.items():
        said = re.sub(rf"\b{re.escape(name)}\b", f"[{name}](/{ph}/)", said)
    audio, words, at, t0 = [], [], 0, 0.0
    for r in pipe(said, voice=voice, speed=speed):
        for t in r.tokens:
            i = text.index(t.text, at)
            at = i + len(t.text)
            if t.start_ts is not None:
                words.append([i, at, t0 + t.start_ts, t0 + (t.end_ts or t.start_ts)])
        a = r.audio.numpy()
        audio.append(a)
        t0 += len(a) / RATE
    a = np.concatenate(audio)
    loud = a[np.abs(a) > 0.02]
    a = np.clip(a * (0.13 / np.sqrt(np.mean(loud ** 2))), -0.97, 0.97)
    sf.write(path(job) + ".wav", a, RATE)
    with open(path(job) + ".json", "w") as f:
        json.dump(words, f)


part, parts = 1, 1
if "--record" in sys.argv:
    part, parts = map(int, sys.argv[sys.argv.index("--record") + 1].split("/"))
for n, job in enumerate(jobs):
    if n % parts == part - 1 and not os.path.exists(path(job) + ".json"):
        record(job)
if "--record" in sys.argv:
    sys.exit()


def mp3(pcm):
    r = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-b:a", "32k", "-f", "mp3",
                        "-write_xing", "0", "-id3v2_version", "0", "-"], input=pcm.astype(np.float32).tobytes(), capture_output=True, check=True)
    return r.stdout


shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(os.path.join(OUT, "names"))
packs, index = {}, {}
for job in jobs:
    a, _ = sf.read(path(job) + ".wav", dtype="float32")
    words = json.load(open(path(job) + ".json"))
    for cut in job["cuts"]:
        inside = [w for w in words if w[0] >= cut["from"] and w[1] <= cut["to"]]
        # cut exactly between two words; the first and last pieces keep the sentence's edges
        start = 0 if cut["from"] == 0 else inside[0][2]
        end = len(a) / RATE if cut["to"] == len(job["text"]) else inside[-1][3]
        pcm = a[int(start * RATE):int(end * RATE)].copy()
        # leave out silence, but keep what leads into the first sound
        heard = np.where(np.abs(pcm) > 0.004)[0]
        pcm = pcm[max(0, heard[0] - int(0.03 * RATE)):heard[-1] + int(0.03 * RATE)]
        fade = min(len(pcm) // 4, int(0.006 * RATE))
        pcm[:fade] *= np.linspace(0, 1, fade)
        pcm[-fade:] *= np.linspace(1, 0, fade)
        key = cut["key"]
        if job["who"] == "name":
            f = "names/" + re.sub(r"[^a-z0-9]+", "-", key.split(":")[1].lower()) + ".bin"
        else:
            f = job["who"] + ".bin"
            key = key if key.startswith("team:") else job["who"] + "|" + key
        data = mp3(pcm)
        pack = packs.setdefault(f, bytearray())
        index[key] = [f, len(pack), len(data)]
        pack += data
for f, data in packs.items():
    with open(os.path.join(OUT, f), "wb") as h:
        h.write(data)
with open(os.path.join(OUT, "index.json"), "w") as h:
    json.dump(index, h, separators=(",", ":"))
print(len(index), "pieces,", sum(map(len, packs.values())) // 1024, "KB")

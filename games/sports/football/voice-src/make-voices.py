"""Records the commentators of Football and of Hockey with Chatterbox Turbo (an open voice model, MIT license).

The model copies the voice and the mood of a sample: each game's voice-src/refs/ has a calm and a
shouting one for each commentator (made with voice models too; they're nobody's real voice).

Run it after changing js/commentary-lines.js or the player and team names:

    pip install chatterbox-tts faster-whisper "setuptools<81"     (Python 3.11; also needs ffmpeg and node)
    python games/sports/football/voice-src/make-voices.py football CACHE_FOLDER
    python games/sports/football/voice-src/make-voices.py hockey CACHE_FOLDER

Every take is checked with speech recognition and said again if words went wrong. Takes
already in the cache folder aren't recorded again. All of it takes about an hour, on every
processor core at once. Then change VERSION in that game's js/commentary.js.

With "changed" after the cache folder, only lines and names that have no recording yet are
recorded, and every other recording stays as it is. Names after that are recorded again too
(after adding one to SAY below, say).

A take in takes/, like takes/kamienny-lo.wav, is used as it is instead of recording that name
(a player's or a team's). Speech recognition can miss a name said wrong, like "my-noot men" for
Minutemen: a model that hears sounds (facebook/wav2vec2-lv-60-espeak-cv-ft) finds those.
"""
import difflib, hashlib, json, os, re, shutil, subprocess, sys

import numpy as np
import soundfile as sf

GAME = sys.argv[1]
SCRIPTS = os.path.dirname(os.path.abspath(__file__))
HERE = os.path.join(SCRIPTS, "..", "..", GAME, "voice-src")
if GAME not in ("football", "hockey"):
    sys.exit("Say which game first: football or hockey.")
OUT = os.path.join(HERE, "..", "voice")
RATE = 24000
TRIES = 4
# names the model gets wrong: how to spell them so it says them right
SAY = {
    "Canadiens": "Canadians", "Sabres": "Sabers", "Carzzies": "Carzees", "Komodos": "Kuhmohdohs",
    "Bauer": "Bower", "Beaulieu": "Boleyoo", "Cote": "Cotay", "Delisle": "Deleel", "Desjardins": "Dayjardan",
    "Dubois": "Doobwah", "Gagne": "Gahnyay", "Lafleche": "Laflesh", "Lavoie": "Lavwah", "Makela": "Mackella",
    "Minutemen": "Minute Men", "Moreau": "Morrow", "Pelletier": "Peltyay", "Thibault": "Teebo", "Tremblay": "Tromblay",
    "Obrien": "O'Brien", "Oconnell": "O'Connell", "Oconnor": "O'Connor", "Odonnell": "O'Donnell", "Oneal": "O'Neal", "Oneill": "O'Neill",
    "Nguyen": "Win", "Pena": "Penya", "Nunez": "Noonyez", "Munoz": "Moonyoze", "Hebert": "Ay-bear", "Trevino": "Treveenyo", "Koch": "Coke", "Leblanc": "Luhblonk",
}

cache = sys.argv[2]
os.makedirs(cache, exist_ok=True)
jobs = json.loads(subprocess.check_output(["node", "--no-warnings", os.path.join(SCRIPTS, "jobs.mjs"), GAME]))
old = {}       # recordings to keep: key -> MP3
if "changed" in sys.argv[3:4]:
    for key, (f, start, length) in json.load(open(os.path.join(OUT, "index.json"))).items():
        with open(os.path.join(OUT, f), "rb") as h:
            h.seek(start)
            old[key] = h.read(length)
    for name in sys.argv[4:]:
        for tone in ("lo", "hi"):
            del old[f"name:{name}:{tone}" if f"name:{name}:{tone}" in old else f"team:{name}:{tone}"]


def slug(key):
    return re.sub(r"[^a-z0-9]+", "-", key.split(":")[1].lower())


def picked(key):
    """The hand-picked take of a player's or team's name, if there is one."""
    f = os.path.join(HERE, "takes", f"{slug(key)}-{key.split(':')[-1]}.wav") if key.startswith(("name:", "team:")) else ""
    return f if os.path.exists(f) else None


# one job for each piece that's kept or picked, so the rest are still recorded together
order = [i["key"] for j in jobs for i in j["items"]]
ready = [{**j, "items": [i]} for j in jobs for i in j["items"] if i["key"] in old or picked(i["key"])]
jobs = [{**j, "items": left} for j in jobs if (left := [i for i in j["items"] if i["key"] not in old and not picked(i["key"])])]

ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split()


def number(n):
    if n >= 100:
        return ("two hundred" if n >= 200 else "a hundred") + (" " + number(n % 100) if n % 100 else "")
    return ONES[n] if n < 20 else TENS[n // 10] + ("-" + ONES[n % 10] if n % 10 else "")


def spoken(text):
    """The text as the model should read it: numbers in words, and no words in capitals (it spells those)."""
    text = re.sub(r"\d+", lambda m: number(int(m[0])), text)
    text = re.sub(r"\b[A-Z]{3,}\b", lambda m: m[0].capitalize(), text)
    for name, how in SAY.items():
        text = re.sub(rf"\b{re.escape(name)}\b", how, text)
    return text[0].upper() + text[1:]


def said(job):
    return " ".join(spoken(i["text"]) for i in job["items"])


def path(job):
    return os.path.join(cache, hashlib.sha1(repr((job["who"], job["tone"], said(job))).encode()).hexdigest()[:20])


def plain(text):
    text = re.sub(r"\[\w+\]", "", text.lower())
    for short, long in {"1st": "first", "2nd": "second", "3rd": "third", "4th": "fourth", " in goal": " and goal", " in inches": " and inches",
                        "a piece": "apiece", " in a long way": " and a long way"}.items():
        text = text.replace(short, long)
    text = re.sub(r"\d+", lambda m: " " + number(int(m[0])) + " " if int(m[0]) < 300 else m[0], text)
    return re.sub(r"[^a-z]+", " ", text).split()


def loudness(a, step=240):
    n = len(a) // step
    return np.sqrt(np.mean(a[:n * step].reshape(n, step) ** 2, axis=1)) + 1e-6, step


def split(a, items):
    """Cuts a take into its items at the longest silences. None if it isn't clear where they are."""
    e, step = loudness(a)
    quiet = e < max(np.percentile(e, 95) * 0.06, 0.0015)
    heard = np.where(~quiet)[0]
    if not len(heard):
        return None
    first, last = heard[0], heard[-1] + 1
    gaps, start = [], None
    for i in range(first, last + 1):
        q = i < last and quiet[i]
        if q and start is None:
            start = i
        if not q and start is not None:
            gaps.append((i - start, start, i))
            start = None
    need = len(items) - 1
    gaps.sort(reverse=True)
    if len(gaps) < need or (need and gaps[need - 1][0] < 7):
        return None
    if need and len(gaps) > need and gaps[need][0] > gaps[need - 1][0] * 0.85:
        return None
    marks = [first] + [x for g in sorted(gaps[:need], key=lambda g: g[1]) for x in g[1:]] + [last]
    parts = [(marks[i] * step, marks[i + 1] * step) for i in range(0, len(marks), 2)]
    # every part has to be about as long as its words
    pace = sum(b - s for s, b in parts) / sum(len(spoken(i["text"])) + 4 for i in items)
    for (s, b), i in zip(parts, items):
        if need and not 0.45 < (b - s) / (len(spoken(i["text"])) + 4) / pace < 2.2:
            return None
    pad = int(0.03 * RATE)
    return [[int(max(0, s - pad)), int(min(len(a), b + pad))] for s, b in parts]


model = ears = None
moods = {}


def load():
    global model
    import torch
    torch.set_num_threads(1)
    from chatterbox.tts_turbo import ChatterboxTurboTTS
    from huggingface_hub import snapshot_download
    model = ChatterboxTurboTTS.from_local(snapshot_download("ResembleAI/chatterbox-turbo", allow_patterns=["*.safetensors", "*.json", "*.txt", "*.pt", "*.model"]), "cpu")
    for mood in ("cal-hi", "cal-lo", "duke-hi", "duke-lo"):
        model.prepare_conditionals(os.path.join(HERE, "refs", mood + ".mp3"))
        moods[mood] = model.conds


def record(job):
    import torch
    model.conds = moods[f"{job['who']}-{job['tone']}"]
    want, names, best = plain(said(job)), job["items"][0]["key"].startswith("name:"), None
    good = 0.8 if names else 0.93 if len(job["items"]) == 1 else 0.97
    for seed in range(TRIES):
        torch.manual_seed(seed + 1)
        a = model.generate(said(job)).squeeze().numpy()
        parts = split(a, job["items"])
        if not parts:
            continue
        small = np.interp(np.arange(0, len(a), RATE / 16000), np.arange(len(a)), a).astype(np.float32)
        got = plain(" ".join(s.text for s in ears.transcribe(small, beam_size=1)[0]))
        # unusual names are spelled in many ways, so compare letters and not words
        score = difflib.SequenceMatcher(None, "".join(want), "".join(got)).ratio()
        if best is None or score > best[0]:
            best = (score, a, parts, " ".join(got))
        if score > good:
            break
    if best is None or (len(job["items"]) > 1 and best[0] < good):
        # couldn't be cut, or something was left out or said twice: say them one at a time
        if len(job["items"]) == 1:
            raise RuntimeError(f"No take for {said(job)}")
        whole, parts, at, score, heard = [], [], 0, 1, []
        for i in job["items"]:
            sub = {**job, "items": [i]}
            record(sub)
            a, _ = sf.read(path(sub) + ".wav", dtype="float32")
            d = json.load(open(path(sub) + ".json"))
            parts.append([d["parts"][0][0] + at, d["parts"][0][1] + at])
            whole.append(a)
            at += len(a)
            score = min(score, d["score"])
            heard.append(d["heard"])
        best = (score, np.concatenate(whole), parts, " / ".join(heard))
    score, a, parts, heard = best
    sf.write(path(job) + ".wav", a, RATE)
    with open(path(job) + ".json", "w") as f:
        json.dump({"score": round(score, 3), "said": said(job), "heard": heard, "parts": parts}, f)


missing = [j for j in jobs if not os.path.exists(path(j) + ".json")]
if missing:
    load()
    # the workers are copies of this process, so they share one copy of the big model
    workers, count = [], min(os.cpu_count(), len(missing))
    for w in range(count):
        pid = os.fork()
        if pid:
            workers.append(pid)
            continue
        ok = 1
        try:
            from faster_whisper import WhisperModel
            ears = WhisperModel("base.en", compute_type="int8", cpu_threads=1)
            for job in missing[w::count]:
                record(job)
            ok = 0
        except BaseException:
            import traceback
            traceback.print_exc()
        finally:
            sys.stdout.flush()
            sys.stderr.flush()
            os._exit(ok)
    if any([os.waitpid(p, 0)[1] for p in workers]):
        sys.exit("Some takes weren't recorded: run it again.")


def mp3(pcm):
    r = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-b:a", "32k", "-f", "mp3",
                        "-write_xing", "0", "-id3v2_version", "0", "-"], input=pcm.astype(np.float32).tobytes(), capture_output=True, check=True)
    return r.stdout


done = {}      # key -> (file, MP3)
for job in ready + jobs:
    first = job["items"][0]["key"]
    if first in old:
        a, parts = None, [(0, 0)]
    elif picked(first):
        a, _ = sf.read(picked(first), dtype="float32")
        parts = [(0, len(a))]
    else:
        a, _ = sf.read(path(job) + ".wav", dtype="float32")
        parts = json.load(open(path(job) + ".json"))["parts"]
    for item, (start, end) in zip(job["items"], parts):
        key = item["key"]
        f = f"names/{slug(key)}.bin" if key.startswith("name:") else f"teams/{slug(key)}.bin" if item.get("own") else job["who"] + ".bin"
        if key in old:
            done[key] = (f, old[key])
            continue
        pcm = a[start:end].copy()
        # the same loudness for everything; shouting is louder
        loud = pcm[np.abs(pcm) > 0.02]
        pcm = np.clip(pcm * ((0.16 if job["tone"] == "hi" else 0.115) / np.sqrt(np.mean(loud ** 2))), -0.97, 0.97)
        fade = int(0.008 * RATE)
        pcm[:fade] *= np.linspace(0, 1, fade)
        pcm[-fade:] *= np.linspace(1, 0, fade)
        done[key] = (f, mp3(pcm))

shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(os.path.join(OUT, "names"))
os.makedirs(os.path.join(OUT, "teams"))
packs, index = {}, {}
for key in order:
    f, data = done[key]
    pack = packs.setdefault(f, bytearray())
    index[key] = [f, len(pack), len(data)]
    pack += data
for f, data in packs.items():
    with open(os.path.join(OUT, f), "wb") as h:
        h.write(data)
with open(os.path.join(OUT, "index.json"), "w") as h:
    json.dump(index, h, separators=(",", ":"))
print(len(index), "pieces,", sum(map(len, packs.values())) // 1024, "KB")

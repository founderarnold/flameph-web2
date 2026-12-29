"""Step 2 of 2: reads the lesson words aloud, joins them with the slides, and writes the video, picture and captions.

python3 scripts/bootcamp/video.py <work folder> <model.onnx> <voices.bin> [lesson]
Needs ffmpeg, kokoro-onnx, soundfile and Pillow. The voice is a computer voice (Kokoro, Apache 2.0).
"""
import json, subprocess, sys
import onnxruntime as ort
from pathlib import Path
import numpy as np, soundfile as sf
from PIL import Image
from kokoro_onnx import Kokoro
from kokoro_onnx.tokenizer import Tokenizer

ROOT = Path(__file__).resolve().parents[2]
work, model, voices = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
only = sys.argv[4] if len(sys.argv) > 4 else None
data = json.loads((ROOT / "src/content/real-estate-bootcamp.json").read_text())
out = ROOT / "public/bootcamp/real-estate"; out.mkdir(parents=True, exist_ok=True)
opt = ort.SessionOptions(); opt.intra_op_num_threads = 1  # four lessons can run side by side
tts, tok, SR, FPS, GAP = Kokoro.from_session(ort.InferenceSession(model, opt, providers=["CPUExecutionProvider"]), voices), Tokenizer(), 24000, 15, 0.45

SAY = {"flameph.org": "flame P H dot org", "FLAME PH": "Flame P H", "PRC": "P R C", "PKS": "P K S", "DHSUD": "D H S U D", "OFWs": "O F W's", "IDs": "I Dees", "payslip": "pay slip", "Dr. ": "Doctor "}
SOUND = {"mˈæpaɪlz": "mɑpˈiːlɛs", "dʒˈɑːlɪbɚ": "dʒˈoʊlɪbɛɹ", "pˈæɡˈaɪbɪɡ": "pɑɡˈiːbɪɡ", "mˈæsɪdə": "mɑsˈeɪdə"}

def speak(text):
    for a, b in SAY.items(): text = text.replace(a, b)
    ph = tok.phonemize(text, "en-us")
    for a, b in SOUND.items(): ph = ph.replace(a, b)
    for left in ("æpaɪlz", "æɡˈaɪ"): assert left not in ph, ph
    a, _ = tts.create(ph, voice="af_heart", speed=0.88, is_phonemes=True)
    return a.astype(np.float32)

def stamp(t): return f"{int(t // 3600):02}:{int(t % 3600 // 60):02}:{t % 60:06.3f}"

def cues(beats, key):
    lines = ["WEBVTT", ""]
    for t0, t1, b in beats:
        # Long sentences are split in two or more captions, timed by their length.
        words, parts, cur = b[key].split(), [], ""
        n = max(1, -(-len(b[key]) // 78)); size = len(b[key]) / n
        for w in words:
            if cur and len(cur) + len(w) / 2 > size and len(parts) < n - 1: parts.append(cur); cur = w
            else: cur = f"{cur} {w}".strip()
        parts.append(cur); tot = sum(map(len, parts)); t = t0
        for p in parts:
            e = t + (t1 - t0) * len(p) / tot; lines += [f"{stamp(t)} --> {stamp(e)}", p, ""]; t = e
    return "\n".join(lines)

times = {}
for i, l in enumerate(data["lessons"]):
    if only and l["slug"] != only: continue
    d = work / l["slug"]
    title = l["title"].replace(":", ",")
    beats = [{"en": f"Lesson {i + 1}. {title}.", "tl": f"Lesson {i + 1}. {l['fil']}."}] + [b for s in l["scenes"] for b in s["beats"]]
    starts = set(np.cumsum([1] + [len(s["beats"]) for s in l["scenes"]]).tolist())  # a new slide begins here: a longer pause before it
    audio, marks, holds, t = [], [], [], 0.0
    for k, b in enumerate(beats):
        a = speak(b["en"]); gap = GAP + (0.5 if k + 1 in starts else 0)
        n = int(round((len(a) / SR + gap) * FPS)); a = np.pad(a, (0, max(0, int(n / FPS * SR) - len(a))))[: int(n / FPS * SR)]
        marks.append((t, t + n / FPS - 0.1, b)); audio.append(a); holds.append(n); t += n / FPS
    holds.append(int(4 * FPS)); audio.append(np.zeros(4 * SR, np.float32)); t += 4
    sf.write(d / "a.wav", np.concatenate(audio), SR)
    frames = [np.asarray(Image.open(d / f"{k:02}.png").convert("RGB"), np.float32) for k in range(len(holds))]
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1280x720", "-r", str(FPS), "-i", "-", "-i", str(d / "a.wav"),
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "44100", "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-tune", "stillimage", "-g", "75", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "72k", "-ac", "1", "-movflags", "+faststart", str(out / f"{l['slug']}.mp4")], stdin=subprocess.PIPE)
    prev = None
    for f, n in zip(frames, holds):
        fade = 5 if prev is not None else 0
        for j in range(fade): ff.stdin.write((prev + (f - prev) * ((j + 1) / (fade + 1))).astype(np.uint8).tobytes())
        still = f.astype(np.uint8).tobytes()
        for _ in range(n - fade): ff.stdin.write(still)
        prev = f
    ff.stdin.close(); assert ff.wait() == 0
    Image.open(d / "00.png").convert("RGB").resize((960, 540), Image.LANCZOS).save(out / f"{l['slug']}.webp", quality=80)
    (out / f"{l['slug']}.en.vtt").write_text(cues(marks, "en")); (out / f"{l['slug']}.fil.vtt").write_text(cues(marks, "tl"))
    times[l["slug"]] = round(t); print(l["slug"], round(t), flush=True)
(work / f"times-{only or 'all'}.json").write_text(json.dumps(times))

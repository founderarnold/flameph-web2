#!/usr/bin/env python3
"""
Background sounds for member stories (owner, 22 Dec 2026), made from scratch by FLAME PH with this script:
no samples, no recordings and no music by anyone else, so every member may use them freely in their stories.
The sounds are dedicated to the public domain (CC0 1.0); see public/sounds/stories/LICENSE.txt.

Run:  python3 scripts/make-story-sounds.py   (needs numpy and ffmpeg with libmp3lame)
Writes public/sounds/stories/<id>.mp3: mono, 64 kb/s, about 20 seconds each, made to loop smoothly.
The list of names and moods the app shows is in src/lib/story-sounds.ts; keep the ids the same in both.
"""
import os
import subprocess
import numpy as np

SR = 32000
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "sounds", "stories")
rng = np.random.default_rng(2026)

NOTE = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def hz(name, octave):
    return 440.0 * 2 ** ((NOTE[name] + 12 * (octave + 1) - 69) / 12)


def chord(root, octave, kind="maj"):
    steps = {"maj": [0, 4, 7], "min": [0, 3, 7], "maj7": [0, 4, 7, 11], "min7": [0, 3, 7, 10], "dom7": [0, 4, 7, 10], "sus2": [0, 2, 7], "add9": [0, 4, 7, 14]}[kind]
    base = hz(root, octave)
    return [base * 2 ** (s / 12) for s in steps]


def env(n, a=0.005, d=0.3, s=0.0, r=0.05, hold=None):
    """Attack, then exponential decay to the sustain level, with a short release at the end (seconds)."""
    t = np.arange(n) / SR
    e = np.where(t < a, t / max(a, 1e-4), s + (1 - s) * np.exp(-(t - a) / max(d, 1e-4)))
    rn = int(r * SR)
    if rn and rn < n:
        e[-rn:] *= np.linspace(1, 0, rn)
    return e


def tone(f, dur, partials=((1, 1.0),), a=0.005, d=0.3, s=0.0, r=0.05, detune=0.0, vib=0.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    ph_mod = vib * np.sin(2 * np.pi * 5.2 * t) if vib else 0
    for mult, amp in partials:
        for dt in ((-detune, detune) if detune else (0.0,)):
            out += amp * np.sin(2 * np.pi * f * mult * (1 + dt) * t + ph_mod)
    return out * env(n, a, d, s, r)


def lowpass(x, cutoff):
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)
    spec *= 1 / np.sqrt(1 + (freqs / cutoff) ** 4)
    return np.fft.irfft(spec, len(x))


def highpass(x, cutoff):
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)
    spec *= 1 - 1 / np.sqrt(1 + (freqs / cutoff) ** 4)
    return np.fft.irfft(spec, len(x))


class Track:
    def __init__(self, bpm, bars, beats=4):
        self.bpm = bpm
        self.beat = 60.0 / bpm
        self.n = int(round(bars * beats * self.beat * SR))
        self.parts = {}

    def add(self, part, sound, at_beat, gain=1.0):
        buf = self.parts.setdefault(part, np.zeros(self.n))
        i = int(at_beat * self.beat * SR) % self.n
        m = len(sound)
        end = i + m
        if end <= self.n:
            buf[i:end] += gain * sound
        else:  # wrap round so the loop joins without a gap
            k = self.n - i
            buf[i:] += gain * sound[:k]
            rest = sound[k:]
            buf[: len(rest)] += gain * rest[: self.n]

    def mix(self, levels, filters=None):
        out = np.zeros(self.n)
        for part, buf in self.parts.items():
            if filters and part in filters:
                kind, fc = filters[part]
                buf = lowpass(buf, fc) if kind == "lp" else highpass(buf, fc)
            out += levels.get(part, 1.0) * buf
        return out


# ---- instruments ----
def marimba(f, dur=0.6):
    return tone(f, dur, ((1, 1.0), (4, 0.25), (10, 0.05)), a=0.002, d=0.22, r=0.05)


def pluck(f, dur=0.9):
    return tone(f, dur, ((1, 1.0), (2, 0.5), (3, 0.3), (4, 0.15), (5, 0.08)), a=0.002, d=0.25, r=0.1)


def epiano(f, dur=1.6):
    return tone(f, dur, ((1, 1.0), (2, 0.35), (3, 0.08), (7, 0.03)), a=0.004, d=0.9, s=0.1, r=0.3, vib=0.002)


def piano(f, dur=2.4):
    return tone(f, dur, ((1, 1.0), (2, 0.45), (3, 0.22), (4, 0.12), (5, 0.06), (6, 0.03)), a=0.003, d=0.8, s=0.05, r=0.4)


def pad(f, dur):
    parts = tuple((k, 0.6 / k) for k in range(1, 8))
    return tone(f, dur, parts, a=min(1.2, dur / 3), d=10, s=1.0, r=min(1.2, dur / 3), detune=0.004)


def bell(f, dur=2.5):
    return tone(f, dur, ((1, 1.0), (2.76, 0.4), (5.4, 0.2), (8.9, 0.08)), a=0.002, d=0.9, r=0.3)


def saw(f, dur, a=0.01, d=0.2, s=0.6, r=0.05):
    parts = tuple((k, 1.0 / k) for k in range(1, 14) if f * k < SR / 2.5)
    return tone(f, dur, parts, a=a, d=d, s=s, r=r)


def brass(f, dur):
    parts = tuple((k, 1.0 / k ** 1.2) for k in range(1, 12) if f * k < SR / 2.5)
    return tone(f, dur, parts, a=0.04, d=0.3, s=0.7, r=0.08, vib=0.004)


def bass(f, dur):
    return tone(f, dur, ((1, 1.0), (2, 0.35), (3, 0.1)), a=0.005, d=0.35, s=0.5, r=0.04)


def kick(dur=0.35):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = 45 + 110 * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)


def snare(dur=0.22):
    n = int(dur * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    noise = np.diff(noise, prepend=0) * 0.5
    return (0.7 * noise + 0.5 * np.sin(2 * np.pi * 190 * t)) * np.exp(-t * 22)


def hat(dur=0.06, open_=False):
    n = int((0.25 if open_ else dur) * SR)
    t = np.arange(n) / SR
    noise = np.diff(np.diff(rng.standard_normal(n), prepend=0), prepend=0) * 0.12
    return noise * np.exp(-t * (14 if open_ else 70))


def shaker(dur=0.09):
    n = int(dur * SR)
    t = np.arange(n) / SR
    noise = np.diff(rng.standard_normal(n), prepend=0) * 0.2
    return noise * np.sin(np.pi * t / dur) ** 2


def clap():
    n = int(0.25 * SR)
    t = np.arange(n) / SR
    noise = np.diff(rng.standard_normal(n), prepend=0) * 0.5
    burst = sum(np.exp(-np.clip(t - k * 0.011, 0, None) * 90) * (t >= k * 0.011) for k in range(3))
    return noise * burst * 0.6


def crackle(n):
    out = np.zeros(n)
    idx = rng.integers(0, n, size=n // 900)
    out[idx] = rng.uniform(-1, 1, size=len(idx))
    return highpass(out, 1500) * 0.6 + rng.standard_normal(n) * 0.004


# ---- the tracks ----
def drums_basic(tr, bars, swing=0.0, kick_pat=(0, 2), snare_pat=(1, 3), hats=8, hat_gain=0.5):
    for b in range(bars):
        for k in kick_pat:
            tr.add("drums", kick(), b * 4 + k, 0.9)
        for s in snare_pat:
            tr.add("drums", snare(), b * 4 + s, 0.55)
        for h in range(hats):
            step = 4 / hats
            off = swing * step if h % 2 else 0
            tr.add("hats", hat(), b * 4 + h * step + off, hat_gain * (1 if h % 2 == 0 else 0.7))


def sunrise_palengke():
    tr = Track(112, 10)
    prog = [("C", "maj"), ("G", "maj"), ("A", "min"), ("F", "maj")]
    for b in range(10):
        root, kind = prog[b % 4]
        notes = chord(root, 4, kind)
        pattern = [0, 1, 2, 1, 0, 2, 1, 2]
        for i, p in enumerate(pattern):
            tr.add("lead", marimba(notes[p] * (2 if i == 5 else 1)), b * 4 + i * 0.5, 0.5)
        tr.add("bass", bass(notes[0] / 4, 0.9), b * 4, 0.7)
        tr.add("bass", bass(notes[0] / 4, 0.4), b * 4 + 2.5, 0.5)
        tr.add("bass", bass(notes[2] / 4, 0.9), b * 4 + 3, 0.5)
        for s in range(8):
            tr.add("hats", shaker(), b * 4 + s * 0.5 + 0.25, 0.5)
        tr.add("drums", kick(), b * 4, 0.8)
        tr.add("drums", kick(), b * 4 + 2, 0.7)
        tr.add("drums", clap(), b * 4 + 1, 0.4)
        tr.add("drums", clap(), b * 4 + 3, 0.4)
    return tr.mix({"lead": 1.0, "bass": 0.9, "hats": 0.5, "drums": 0.8})


def jeepney_groove():
    tr = Track(100, 8)
    prog = [("D", "min7"), ("G", "dom7")]
    line = [0, None, 0, 12, None, 10, 7, None, 0, None, 3, None, 5, 7, None, 10]
    for b in range(8):
        root, kind = prog[(b // 2) % 2]
        base = hz(root, 2)
        for i, st in enumerate(line):
            if st is not None:
                tr.add("bass", bass(base * 2 ** (st / 12), 0.22), b * 4 + i * 0.25, 0.8)
        for beat in (0.5, 1.75, 2.5, 3.75):
            for f in chord(root, 4, kind):
                tr.add("stab", saw(f, 0.18, a=0.003, d=0.08, s=0.2), b * 4 + beat, 0.12)
        tr.add("drums", kick(), b * 4, 0.9)
        tr.add("drums", kick(), b * 4 + 1.75, 0.6)
        tr.add("drums", kick(), b * 4 + 2.5, 0.8)
        tr.add("drums", snare(), b * 4 + 1, 0.6)
        tr.add("drums", snare(), b * 4 + 3, 0.6)
        for h in range(16):
            tr.add("hats", hat(open_=(h % 8 == 6)), b * 4 + h * 0.25, 0.35 if h % 2 else 0.55)
    return tr.mix({"bass": 0.9, "stab": 0.9, "drums": 0.85, "hats": 0.5}, {"stab": ("lp", 2400)})


def island_breeze():
    tr = Track(92, 8)
    prog = [("F", "maj"), ("C", "maj"), ("D", "min"), ("Bb", "maj")]
    strum = [0, 1, 1.5, 2.5, 3]
    for b in range(8):
        root, kind = prog[b % 4]
        notes = chord(root, 4, kind) + [chord(root, 5, kind)[0]]
        for j, s in enumerate(strum):
            for k, f in enumerate(notes if j % 2 == 0 else notes[::-1]):
                tr.add("uke", pluck(f, 0.8), b * 4 + s + k * 0.018, 0.22 * (1 if j == 0 else 0.7))
        tr.add("bass", bass(notes[0] / 4, 1.4), b * 4, 0.6)
        tr.add("bass", bass(notes[2] / 4, 1.4), b * 4 + 2, 0.45)
        for s in range(8):
            tr.add("hats", shaker(), b * 4 + s * 0.5, 0.45 if s % 2 else 0.25)
        if b % 2 == 1:
            tr.add("lead", bell(notes[2] * 2, 1.8), b * 4 + 3, 0.12)
    return tr.mix({"uke": 1.0, "bass": 0.8, "hats": 0.45, "lead": 0.8}, {"uke": ("lp", 3800)})


def kapihan_lofi():
    tr = Track(80, 6)
    prog = [("D", "min7"), ("G", "dom7"), ("C", "maj7")]
    for b in range(6):
        root, kind = prog[b % 3]
        for k, f in enumerate(chord(root, 3, kind)):
            tr.add("keys", epiano(f, 2.8), b * 4 + k * 0.02, 0.28)
            tr.add("keys", epiano(f, 1.2), b * 4 + 2.5 + k * 0.02, 0.16)
        tr.add("bass", bass(hz(root, 2), 1.6), b * 4, 0.7)
        tr.add("bass", bass(hz(root, 2) * 1.5, 0.6), b * 4 + 2.5, 0.5)
        tr.add("drums", kick(), b * 4, 0.75)
        tr.add("drums", kick(), b * 4 + 2.33, 0.55)
        tr.add("drums", snare(), b * 4 + 1, 0.35)
        tr.add("drums", snare(), b * 4 + 3, 0.35)
        for h in range(8):
            tr.add("hats", hat(), b * 4 + h * 0.5 + (0.17 if h % 2 else 0), 0.3)
    mix = tr.mix({"keys": 1.0, "bass": 0.8, "drums": 0.7, "hats": 0.4}, {"keys": ("lp", 2000), "drums": ("lp", 5000)})
    return mix + crackle(len(mix))


def calm_bay():
    tr = Track(64, 5)
    prog = [("A", "add9"), ("F", "maj7"), ("C", "add9"), ("G", "sus2"), ("A", "add9")]
    beat = tr.beat
    for b in range(5):
        root, kind = prog[b]
        for f in chord(root, 3, kind):
            tr.add("pad", pad(f, 4.6 * beat), b * 4 - 0.4, 0.12)
        for i, st in enumerate((0, 7, 12, 14) if b % 2 == 0 else (12, 7, 4, 0)):
            tr.add("bell", bell(hz(root, 5) * 2 ** (st / 12), 3.0), b * 4 + i * 1.0 + 0.5, 0.12)
    return tr.mix({"pad": 1.0, "bell": 0.8}, {"pad": ("lp", 1600)})


def hustle_mode():
    tr = Track(124, 10)
    prog = [("A", "min"), ("F", "maj"), ("C", "maj"), ("G", "maj")]
    for b in range(10):
        root, kind = prog[b % 4]
        notes = chord(root, 4, kind)
        for i in range(8):
            tr.add("bass", saw(hz(root, 2), 0.2, a=0.003, d=0.1, s=0.3), b * 4 + i * 0.5, 0.35)
        for i in range(16):
            tr.add("arp", saw(notes[i % 3] * (2 if i % 4 == 3 else 1), 0.12, a=0.002, d=0.05, s=0.1), b * 4 + i * 0.25, 0.1)
        for k in range(4):
            tr.add("drums", kick(), b * 4 + k, 0.95)
            tr.add("hats", hat(open_=True), b * 4 + k + 0.5, 0.35)
        tr.add("drums", clap(), b * 4 + 1, 0.5)
        tr.add("drums", clap(), b * 4 + 3, 0.5)
    return tr.mix({"bass": 1.0, "arp": 0.9, "drums": 0.9, "hats": 0.5}, {"bass": ("lp", 700), "arp": ("lp", 3000)})


def fiesta_bright():
    tr = Track(120, 10)
    prog = [("Bb", "maj"), ("Eb", "maj"), ("F", "maj"), ("Bb", "maj")]
    tune = [(0, 0, 1), (1, 4, 0.5), (1.5, 7, 0.5), (2, 12, 1.5), (3.5, 11, 0.5)]
    for b in range(10):
        root, kind = prog[b % 4]
        base = hz(root, 4)
        for at, st, d in tune:
            tr.add("brass", brass(base * 2 ** (st / 12), d * tr.beat), b * 4 + at, 0.22)
        for f in chord(root, 3, kind):
            tr.add("brass", brass(f, 0.25), b * 4 + 1.5, 0.1)
            tr.add("brass", brass(f, 0.25), b * 4 + 3.5, 0.1)
        tr.add("bass", bass(hz(root, 2), 0.45), b * 4, 0.8)
        tr.add("bass", bass(hz(root, 2) * 1.5, 0.45), b * 4 + 1, 0.6)
        tr.add("bass", bass(hz(root, 2), 0.45), b * 4 + 2, 0.8)
        tr.add("bass", bass(hz(root, 2) * 1.5, 0.45), b * 4 + 3, 0.6)
        tr.add("drums", kick(), b * 4, 0.8)
        tr.add("drums", kick(), b * 4 + 2, 0.8)
        tr.add("drums", snare(), b * 4 + 1, 0.55)
        tr.add("drums", snare(), b * 4 + 3, 0.55)
        for s in range(8):
            tr.add("hats", shaker(), b * 4 + s * 0.5 + 0.25, 0.5)
    return tr.mix({"brass": 1.0, "bass": 0.8, "drums": 0.8, "hats": 0.5}, {"brass": ("lp", 3200)})


def bayanihan_rise():
    tr = Track(76, 6)
    prog = [("C", "maj"), ("A", "min"), ("F", "maj"), ("G", "maj"), ("F", "maj"), ("G", "sus2")]
    for b in range(6):
        root, kind = prog[b]
        notes = chord(root, 4, kind)
        for i in range(8):
            tr.add("piano", piano(notes[[0, 1, 2, 1][i % 4]] * (2 if i in (3, 7) else 1), 1.6), b * 4 + i * 0.5, 0.2)
        tr.add("piano", piano(hz(root, 2), 3.2), b * 4, 0.35)
        for f in chord(root, 3, kind):
            tr.add("pad", pad(f, 4.2 * tr.beat), b * 4 - 0.1, 0.06)
        if b >= 2:
            tr.add("drums", kick(), b * 4, 0.6)
            tr.add("drums", kick(), b * 4 + 2, 0.5)
            tr.add("drums", snare(), b * 4 + 3, 0.25)
    return tr.mix({"piano": 1.0, "pad": 1.0, "drums": 0.6}, {"pad": ("lp", 1400), "piano": ("lp", 4500)})


TRACKS = {
    "sunrise-palengke": sunrise_palengke,
    "jeepney-groove": jeepney_groove,
    "island-breeze": island_breeze,
    "kapihan-lofi": kapihan_lofi,
    "calm-bay": calm_bay,
    "hustle-mode": hustle_mode,
    "fiesta-bright": fiesta_bright,
    "bayanihan-rise": bayanihan_rise,
}


def finish(x):
    x = x - np.mean(x)
    x = np.tanh(1.4 * x / (np.max(np.abs(x)) + 1e-9)) / np.tanh(1.4)
    return (x * 0.85 * 32767).astype(np.int16)


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, make in TRACKS.items():
        pcm = finish(make())
        path = os.path.join(OUT, f"{name}.mp3")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-",
                        "-codec:a", "libmp3lame", "-b:a", "64k", "-metadata", f"title={name}", "-metadata", "artist=FLAME PH",
                        "-metadata", "copyright=CC0 1.0 Public Domain", path], input=pcm.tobytes(), check=True)
        print(f"{name}: {len(pcm) / SR:.1f}s, {os.path.getsize(path) // 1024} KB")


if __name__ == "__main__":
    main()

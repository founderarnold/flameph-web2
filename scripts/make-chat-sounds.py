"""Makes the FLAME PH chat sounds (owner asked 22 Dec 2026 for a unique, free-to-use message sound).

Both sounds are drawn from plain sine waves by this script, so they are FLAME PH's own work: no sample, no library,
no third-party licence. They are released under CC0 1.0 (public domain) so every FLAME PH ecosystem site may use them.

  flame-message.mp3  "Flame spark": a tiny crackle, then three bright bell notes going up (A5, E6, A6) that ring out.
  flame-sent.mp3     "Swoosh pop": a short soft rising pop when your own message is sent.
  flame-ring.mp3     "Flame ring" (calls, 24 Dec 2026): two bright bell trills, then a pause; loops every 3 seconds.
  flame-ringback.mp3 The "ringing" tone the caller hears: 425 Hz for 1 second, then 3 seconds of quiet; loops.

Run: python3 scripts/make-chat-sounds.py  (needs numpy and ffmpeg). Writes public/sounds/.
"""
import os, subprocess, tempfile, wave
import numpy as np

RATE = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "sounds")


def bell(freq, dur, start, total, level):
    t = np.arange(int(dur * RATE)) / RATE
    env = np.minimum(1, t / 0.004) * np.exp(-t * 7.5)
    tone = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * freq * 2.01 * t) * np.exp(-t * 14) \
        + 0.12 * np.sin(2 * np.pi * freq * 3.98 * t) * np.exp(-t * 22)
    out = np.zeros(total)
    i = int(start * RATE)
    k = min(len(t), total - i)
    out[i:i + k] += (level * env * tone)[:k]
    return out


def message():
    total = int(0.85 * RATE)
    s = np.zeros(total)
    rng = np.random.default_rng(7)
    n = int(0.05 * RATE)  # the "spark": a short filtered crackle
    crackle = rng.standard_normal(n) * np.exp(-np.arange(n) / RATE * 90)
    crackle = np.convolve(crackle, np.ones(6) / 6, mode="same") * 0.18
    s[:n] += crackle
    s += bell(880.0, 0.25, 0.015, total, 0.45)
    s += bell(1318.5, 0.25, 0.085, total, 0.45)
    s += bell(1760.0, 0.75, 0.155, total, 0.55)
    return s


def sent():
    dur = 0.16
    t = np.arange(int(dur * RATE)) / RATE
    f = 420 + 520 * (t / dur) ** 0.6
    phase = 2 * np.pi * np.cumsum(f) / RATE
    env = np.minimum(1, t / 0.006) * np.exp(-t * 26)
    return 0.5 * env * np.sin(phase)


def ring():
    total = int(3.0 * RATE)
    s = np.zeros(total)
    for burst in (0.0, 0.9):
        for k in range(8):  # a trill of alternating notes, like a bell phone
            s += bell(1318.5 if k % 2 == 0 else 987.8, 0.18, burst + k * 0.075, total, 0.5)
    return s


def ringback():
    total = int(4.0 * RATE)
    t = np.arange(int(1.0 * RATE)) / RATE
    env = np.minimum(1, t / 0.02) * np.minimum(1, (1.0 - t) / 0.02)
    s = np.zeros(total)
    s[:len(t)] = 0.35 * env * np.sin(2 * np.pi * 425 * t)
    return s


def save(name, s, peak=0.85):
    s = s / max(1e-9, np.abs(s).max()) * peak
    pcm = (s * 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        with wave.open(tmp.name, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pcm.tobytes())
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp.name, "-codec:a", "libmp3lame", "-b:a", "96k",
                        "-metadata", "title=" + name, "-metadata", "copyright=FLAME PH, CC0 1.0",
                        os.path.join(OUT, name + ".mp3")], check=True)
    os.unlink(tmp.name)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    save("flame-message", message())
    save("flame-sent", sent())
    save("flame-ring", ring())
    save("flame-ringback", ringback(), peak=0.4)

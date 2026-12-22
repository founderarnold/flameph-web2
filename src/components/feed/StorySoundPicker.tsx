"use client";
import { useEffect, useRef, useState } from "react";
import { STORY_SOUNDS, STORY_SOUND_KEYS, storySoundUrl, type StorySound } from "@/lib/story-sounds";

/**
 * "Story sound" in the composer (owner, 22 Dec 2026): pick one of FLAME PH's own background sounds for the story this
 * post's photo or video makes. Each has a ▶ button to hear it first. Free to use: FLAME PH made them (public domain).
 */
export function StorySoundPicker({ initial = "", open: startOpen = false }: { initial?: string; open?: boolean }) {
  const [pick, setPick] = useState<string>(initial);
  const [playing, setPlaying] = useState<StorySound | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);

  const listen = (k: StorySound) => {
    if (!audio.current) { audio.current = new Audio(); audio.current.onended = () => setPlaying(null); }
    const a = audio.current;
    if (playing === k) { a.pause(); setPlaying(null); return; }
    a.src = storySoundUrl(k);
    a.currentTime = 0;
    a.play().then(() => setPlaying(k), () => setPlaying(null));
  };

  return (
    <details data-composer="story-sound" className="rounded-xl border border-line p-3" open={startOpen || Boolean(initial)}>
      <summary className="cursor-pointer font-semibold">
        <span aria-hidden>♪ </span>Story sound <span className="font-normal text-muted">(optional){pick && STORY_SOUNDS[pick as StorySound] ? `: ${STORY_SOUNDS[pick as StorySound].title}` : ""}</span>
      </summary>
      <p className="mt-1 text-sm text-muted">Plays while members view your photo or video as a story. All sounds are made by FLAME PH and free to use.</p>
      <fieldset className="mt-2">
        <legend className="sr-only">Story sound</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${pick === "" ? "border-primary bg-primary-soft" : "border-line"}`}>
            <input type="radio" name="story_sound" value="" checked={pick === ""} onChange={() => setPick("")} className="size-4" />
            <span className="font-semibold">No sound</span>
          </label>
          {STORY_SOUND_KEYS.map((k) => (
            <div key={k} className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-1 text-sm ${pick === k ? "border-primary bg-primary-soft" : "border-line"}`}>
              <label className="flex flex-1 cursor-pointer items-center gap-2">
                <input type="radio" name="story_sound" value={k} checked={pick === k} onChange={() => setPick(k)} className="size-4" />
                <span><span className="block font-semibold">{STORY_SOUNDS[k].title}</span><span className="block text-xs text-muted">{STORY_SOUNDS[k].mood}</span></span>
              </label>
              <button type="button" onClick={() => listen(k)} aria-pressed={playing === k} aria-label={`${playing === k ? "Stop" : "Play"} ${STORY_SOUNDS[k].title}`}
                className="btn btn-ghost size-11 shrink-0 rounded-full p-0 text-lg">{playing === k ? "■" : "▶"}</button>
            </div>
          ))}
        </div>
      </fieldset>
    </details>
  );
}

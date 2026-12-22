// Background sounds for member stories (owner, 22 Dec 2026: "add list of free to use background sounds for stories").
// Made from scratch by FLAME PH (scripts/make-story-sounds.py), public domain (CC0), so members can use them freely.
// Plain rules only (no server imports), so the composer, the viewer, the stories API and the tests can share them.

export const STORY_SOUNDS = {
  "sunrise-palengke": { title: "Sunrise Palengke", mood: "Bright and happy" },
  "jeepney-groove": { title: "Jeepney Groove", mood: "Funky and fun" },
  "island-breeze": { title: "Island Breeze", mood: "Easy, beachy strum" },
  "kapihan-lofi": { title: "Kapihan Lo-fi", mood: "Chill coffee break" },
  "calm-bay": { title: "Calm Bay", mood: "Soft and peaceful" },
  "hustle-mode": { title: "Hustle Mode", mood: "Energetic, on the grind" },
  "fiesta-bright": { title: "Fiesta Bright", mood: "Celebration, big news" },
  "bayanihan-rise": { title: "Bayanihan Rise", mood: "Hopeful and inspiring" },
} as const;

export type StorySound = keyof typeof STORY_SOUNDS;
export const STORY_SOUND_KEYS = Object.keys(STORY_SOUNDS) as StorySound[];
export const isStorySound = (v: unknown): v is StorySound => typeof v === "string" && v in STORY_SOUNDS;

/** Where the sound file is: same-site on flameph.org, the full address for the other FLAME PH sites. */
export const storySoundUrl = (id: StorySound, absolute = false) => `${absolute ? "https://www.flameph.org" : ""}/sounds/stories/${id}.mp3`;

/** What the viewer needs to play a story's sound (null when the story has none). */
export function storySound(v: unknown, absolute = false): { id: StorySound; title: string; url: string } | null {
  return isStorySound(v) ? { id: v, title: STORY_SOUNDS[v].title, url: storySoundUrl(v, absolute) } : null;
}

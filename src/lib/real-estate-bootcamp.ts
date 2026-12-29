// The Real Estate Bootcamp in FLAME PH Academy (owner, 29 Dec 2026). The words of every lesson are in
// src/content/real-estate-bootcamp.json; the videos and captions in public/bootcamp are made from that same file
// (scripts/bootcamp), so the page and the video always say the same. Never add pay amounts.
import data from "@/content/real-estate-bootcamp.json";
import { VIDEO_SECONDS } from "@/content/real-estate-bootcamp-times";

export const BOOTCAMP_PATH = "/academy/real-estate-bootcamp";
/** One finished course, saved like every other Academy course (member_milestones). */
export const BOOTCAMP_KEY = "course:real-estate-bootcamp";
/** Watched lessons are remembered on the phone or computer; only finishing is saved in the account. */
export const PROGRESS_KEY = "flameph:real-estate-bootcamp";

type Beat = { en: string; tl: string; b?: string; b2?: string };
export type Lesson = { slug: string; title: string; fil: string; about: string; todo: string[][]; scenes: { h: string; no?: boolean; beats: Beat[] }[] };
export const LESSONS = data.lessons as Lesson[];
export const RULES_CHECKED = data.checked;
export const SLUGS = LESSONS.map((l) => l.slug);

export const lessonPath = (slug: string) => `${BOOTCAMP_PATH}/${slug}`;
export const media = (slug: string) => `/bootcamp/real-estate/${slug}`;
/** "2 min" */
export const minutes = (slug: string) => `${Math.max(1, Math.round((VIDEO_SECONDS[slug] ?? 60) / 60))} min`;
export const totalMinutes = Math.round(SLUGS.reduce((n, s) => n + (VIDEO_SECONDS[s] ?? 60), 0) / 60);

/** Only real lessons, each once, from whatever is saved on the device. */
export function readProgress(saved: string | null): string[] {
  try { const v: unknown = JSON.parse(saved ?? "[]"); return Array.isArray(v) ? SLUGS.filter((s) => v.includes(s)) : []; } catch { return []; }
}
/** The first lesson not watched yet, or null when all are done. */
export const nextLesson = (done: string[]) => SLUGS.find((s) => !done.includes(s)) ?? null;

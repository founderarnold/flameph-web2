// The Real Estate Bootcamp in FLAME PH Academy (owner, 29 Dec 2026). The words of every lesson are in
// src/content/real-estate-bootcamp.json; the videos and captions in public/bootcamp are made from that same file
// (scripts/bootcamp), so the page and the video always say the same. Never add pay amounts.
// After them come the YouTube videos of Mapiles Realty (real-estate-bootcamp-mapiles.json). The questions for every
// lesson are in real-estate-bootcamp-quiz.json: [English, Filipino, [right answer, wrong, wrong], why].
import data from "@/content/real-estate-bootcamp.json";
import mapiles from "@/content/real-estate-bootcamp-mapiles.json";
import quiz from "@/content/real-estate-bootcamp-quiz.json";
import { VIDEO_SECONDS } from "@/content/real-estate-bootcamp-times";

export const BOOTCAMP_PATH = "/academy/real-estate-bootcamp";
/** One finished course, saved like every other Academy course (member_milestones). */
export const BOOTCAMP_KEY = "course:real-estate-bootcamp";
/** Watched lessons are remembered on the phone or computer; only finishing is saved in the account. */
export const PROGRESS_KEY = "flameph:real-estate-bootcamp";

type Beat = { en: string; tl: string; b?: string; b2?: string };
export type Lesson = { slug: string; title: string; fil: string; about: string; todo: string[][]; scenes?: { h: string; no?: boolean; beats: Beat[] }[]; youtube?: string; seconds?: number; image?: string; note?: string };
export const STARTER = data.lessons as Lesson[];
export const MAPILES = mapiles.lessons as Lesson[];
export const MAPILES_SOURCE = mapiles.source;
export const LESSONS: Lesson[] = [...STARTER, ...MAPILES];
export const RULES_CHECKED = data.checked;
export const SLUGS = LESSONS.map((l) => l.slug);

export const lessonPath = (slug: string) => `${BOOTCAMP_PATH}/${slug}`;
export const media = (slug: string) => `/bootcamp/real-estate/${slug}`;
/** The picture on a lesson card. */
export const picture = (l: Lesson) => l.image && l.youtube ? `/real-estate/${l.image}.webp` : `${media(l.slug)}.webp`;
const seconds = (l: Lesson) => l.seconds ?? VIDEO_SECONDS[l.slug] ?? 60;
/** "2 min" */
export const minutes = (l: Lesson) => `${Math.max(1, Math.round(seconds(l) / 60))} min`;
export const totalMinutes = Math.round(LESSONS.reduce((n, l) => n + seconds(l), 0) / 60);

export type Question = { en: string; tl: string; options: string[]; answer: number; why: string };
/** The questions of a lesson. The right answer is written first in the file, so it is moved here to a mixed but fixed place. */
export function questions(slug: string): Question[] {
  return ((quiz as unknown as Record<string, [string, string, string[], string][]>)[slug] ?? []).map(([en, tl, all, why], i) => {
    const answer = (slug.length + i * 2) % all.length, options = all.slice(1);
    options.splice(answer, 0, all[0]);
    return { en, tl, options, answer, why };
  });
}

/** Only real lessons, each once, from whatever is saved on the device. */
export function readProgress(saved: string | null): string[] {
  try { const v: unknown = JSON.parse(saved ?? "[]"); return Array.isArray(v) ? SLUGS.filter((s) => v.includes(s)) : []; } catch { return []; }
}
/** The first lesson not watched yet, or null when all are done. */
export const nextLesson = (done: string[]) => SLUGS.find((s) => !done.includes(s)) ?? null;

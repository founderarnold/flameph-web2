import words from "@/messages/chat-words.json";
import type { ChatLang } from "@/lib/chat-translate";

// Chat screens (FLAME PH Chat, Phase 6): English, Filipino (Taglish) or Bisaya, chosen on the chat screen and kept in
// the "chat_lang" cookie. src/messages/chat-words.json is MarketplacePH's chat word file (its English and Filipino
// chat.* words, plus Taglish-friendly Filipino and Bisaya) and is the same file on all four sites.

export type ChatWords = Record<string, string>;
export type ChatT = (key: string, vars?: Record<string, string | number>) => string;
const W = words as unknown as { en: ChatWords; fil: ChatWords; ceb: ChatWords };

/** One language's chat words (each language has every word; a test checks it). */
export const chatWords = (lang: ChatLang): ChatWords => W[lang];

/** t() over a word list: the word, or the English one, or the key itself; fills {name}-style holes. */
export function makeChatT(list: ChatWords): ChatT {
  return (key, vars) => {
    let s = list[key] ?? W.en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
}

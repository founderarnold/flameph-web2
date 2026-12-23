import "server-only";
import { cookies } from "next/headers";
import { chatLangFromCookies, type ChatLang } from "@/lib/chat-translate";
import { chatWords, makeChatT, type ChatT, type ChatWords } from "@/lib/chat-words";

/** The member's chat language on this device (the chat_lang cookie, or the site's FIL/EN switch), its words and t(). */
export async function getChatWords(): Promise<{ lang: ChatLang; words: ChatWords; t: ChatT }> {
  const jar = await cookies();
  const lang = chatLangFromCookies((n) => jar.get(n)?.value);
  const words = chatWords(lang);
  return { lang, words, t: makeChatT(words) };
}

/** Translate is on when the site has a Google key (Vercel setting GOOGLE_TRANSLATE_API_KEY). Business chats only. */
export const translateConfigured = () => Boolean(process.env.GOOGLE_TRANSLATE_API_KEY);

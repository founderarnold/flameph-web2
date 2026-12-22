// Payment-scam warning for chat (FLAME PH Chat, Phase 1). The most common scam on MSME marketplaces is a "seller" who
// asks for payment outside the official order: a GCash or Maya number, a bank account, or "bayad muna". When a message
// someone ELSE sent looks like that, the chat shows a short warning under it. Nothing is blocked or reported; the
// member decides. Plain function, no network, so the same rule runs on the server, in the browser and in tests.

const MOBILE = /(?:^|[^\d])(?:\+?63|0)[\s-]?9\d{2}[\s-]?\d{3}[\s-]?\d{4}(?!\d)/; // 0917 123 4567, +63 917-123-4567
const LONG_NUMBER = /(?:^|[^\d])\d(?:[\s-]?\d){9,15}(?!\d)/;                     // 10 to 16 digits: a bank account or card
const MONEY_WORDS = /\b(g-?cash|maya|paymaya|gotyme|bdo|bpi|metrobank|landbank|unionbank|security\s?bank|palawan|cebuana|western\s?union|remit+ance|bank\s?(?:account|transfer|details)|account\s?(?:number|no\.?|name)|acct\.?\s?(?:no\.?|number))\b/i;
const PAY_FIRST = /\b(bayad\s?muna|pay\s?first|pay\s?in\s?advance|advance\s?payment|full\s?payment\s?first|down\s?-?payment|reservation\s?fee|send\s?(?:the\s?)?payment|padala\s?(?:muna|na\s?lang)|deposit\s?(?:first|muna))\b/i;
const SECRETS = /\b(otp|one[\s-]?time\s?(?:pin|password|code)|verification\s?code|pin\s?code|cvv)\b|\b(?:send|give|share|ibigay|ipadala|i-send|pasa)\b.{0,30}\bpassword\b/i;

export type ScamHint = "secret" | "payment" | null;

/**
 * "secret" when the message asks for a code, PIN or password (always a warning sign);
 * "payment" when it pairs a wallet, bank or "pay first" phrase with a number, or says "pay first" outright;
 * null otherwise.
 */
export function scamHint(text: string | null | undefined): ScamHint {
  const t = (text ?? "").slice(0, 4000);
  if (!t) return null;
  if (SECRETS.test(t)) return "secret";
  const hasNumber = MOBILE.test(t) || LONG_NUMBER.test(t);
  if (PAY_FIRST.test(t)) return "payment";
  if (MONEY_WORDS.test(t) && hasNumber) return "payment";
  return null;
}

export const SCAM_TEXT: Record<Exclude<ScamHint, null>, string> = {
  payment: "Be careful: pay only through an official order, quote or record on a FLAME PH site. Never send money to a number or account given in chat unless you have checked who it belongs to.",
  secret: "Never share a one-time code (OTP), PIN, CVV or password with anyone. FLAME PH and real businesses never ask for these in chat.",
};

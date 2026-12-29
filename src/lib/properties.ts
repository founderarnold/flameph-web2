// The property pilot (0083): Mapiles Realty Corporate H properties on /real-estate-for-msmes/properties.
// No imports, so the browser, the server and the tests share the same rules. The database checks the important ones again.

export const PROPERTIES_PATH = "/real-estate-for-msmes/properties";
export const propertyPath = (code: string) => `${PROPERTIES_PATH}/${code}`;
export const PROPERTY_CODE = /^RE-\d{4,6}$/;

export type Offer = "lease" | "sale";
export const OFFERS: Record<Offer, string> = { lease: "For lease", sale: "For sale" };
export type PropertyStatus = "draft" | "live" | "closed" | "hidden";
export const PROPERTY_STATUS: Record<PropertyStatus, string> = { draft: "Draft", live: "On the website", closed: "No longer available", hidden: "Hidden" };

export type Property = {
  id: string; code: string; title: string; property_type: string; offer: Offer; price: number | null; price_on: string | null;
  province: string; city: string; area: string | null; floor_sqm: number | null; lot_sqm: number | null; description: string;
  /** Also holds `source` (its mapiles.ai page), `source_ref` (the Mapiles agent it comes from), `kind` (Mapiles' own word for it) and, for a property that follows mapiles.ai, `source_hash`. */
  facts: Record<string, string>; photos: string[]; status: PropertyStatus; checked_on: string | null; published_at: string | null;
};
/** The columns a visitor may read. The office note and who edited the row are not among them. */
export const PROPERTY_COLS = "id, code, title, property_type, offer, price, price_on, province, city, area, floor_sqm, lot_sqm, description, facts, photos, status, checked_on, published_at";

/** "House and lot" for a Mapiles property, else the kind of property the admin chose. */
export const kindText = (p: Pick<Property, "property_type" | "facts">) => p.facts?.kind || p.property_type;
/** It is compared with its mapiles.ai page every day. */
export const followsMapiles = (p: Pick<Property, "facts">) => Boolean(p.facts?.source_hash);

/** "Bedrooms: 3" and "Bathrooms: 2", as mapiles.ai descriptions write them. Only a plain number counts. */
export function roomsIn(description: string): Record<string, string> {
  const n = (label: string) => description.match(new RegExp(`^${label}: (\\d{1,2}(?:\\.5)?)\\s*$`, "m"))?.[1];
  return Object.fromEntries(Object.entries({ bedrooms: n("Bedrooms"), bathrooms: n("Bathrooms") }).filter((e): e is [string, string] => e[1] != null));
}

/** What a small business asks before it visits. Empty ones are not shown. */
export const PROPERTY_FACTS: { key: string; label: string; example: string }[] = [
  { key: "move_in", label: "Cost to move in", example: "2 months deposit + 1 month advance" },
  { key: "min_term", label: "Shortest lease", example: "1 year" },
  { key: "dues", label: "Monthly dues", example: "₱2,000 association dues" },
  { key: "available", label: "Available from", example: "Right away" },
  { key: "power", label: "Electricity", example: "Own meter, 3-phase possible" },
  { key: "water", label: "Water, drainage and exhaust", example: "Own water meter, grease trap allowed" },
  { key: "access", label: "Truck access and parking", example: "Elf truck can enter, 2 parking slots" },
  { key: "ceiling", label: "Ceiling height", example: "4 meters" },
  { key: "zoning", label: "Allowed use (zoning)", example: "Commercial, to be confirmed with the city" },
  { key: "nearby", label: "What is nearby", example: "Beside the public market, near two schools" },
];
/** What a property page, the side-by-side view and the poster list, in the same order and words. */
export const propertyFacts = (p: Pick<Property, "property_type" | "floor_sqm" | "lot_sqm" | "facts">): [string, string][] => [
  ["Kind of property", kindText(p)],
  ...(p.floor_sqm ? [["Floor area", sqm(p.floor_sqm)] as [string, string]] : []),
  ...(p.lot_sqm ? [["Lot area", sqm(p.lot_sqm)] as [string, string]] : []),
  ...PROPERTY_FACTS.filter((f) => p.facts?.[f.key]).map((f) => [f.label, p.facts[f.key]] as [string, string]),
];
export const FACT_MAX = 200;
export const PHOTOS_MAX = 8;

/** Today's date in the Philippines, as 2026-12-28. */
export const manilaToday = (now = new Date()) => new Date(now.getTime() + 8 * 3600e3).toISOString().slice(0, 10);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isDate = (v: unknown): v is string => typeof v === "string" && DATE.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "28 Dec 2026" */
export const dayText = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

/** After this many days without a check, the page says so and stops offering Share. */
export const CHECK_DAYS = 30;
export const needsCheck = (checkedOn: string | null, today = manilaToday()) =>
  !checkedOn || Date.parse(today) - Date.parse(checkedOn) > CHECK_DAYS * 864e5;

export const pesos = (n: number) => `₱${n.toLocaleString("en-PH", { maximumFractionDigits: 2 })}`;
export const priceText = (p: Pick<Property, "price" | "offer">) =>
  p.price ? `${pesos(Number(p.price))}${p.offer === "lease" ? " a month" : ""}` : "Ask for the price";
export const sqm = (n: number) => `${Number(n).toLocaleString("en-PH", { maximumFractionDigits: 2 })} sqm`;
export const placeText = (p: Pick<Property, "area" | "city" | "province">) => [p.area, p.city, p.province].filter(Boolean).join(", ");

// ---- Looking for a property -------------------------------------------------------------------------------------

export type PropertyFilter = { q: string; type: string; offer: Offer | ""; province: string; max: number | null };
export const PER_PAGE = 24;
const plain = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function readFilter(sp: Record<string, string | string[] | undefined>): PropertyFilter {
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim().slice(0, 80) : "");
  const max = Number(s("max").replace(/[₱,\s]/g, ""));
  const offer = s("offer");
  return { q: s("q"), type: s("type"), offer: offer === "lease" || offer === "sale" ? offer : "", province: s("province"), max: Number.isFinite(max) && max > 0 ? max : null };
}
/** A property without a posted price stays in the list: the person can still ask. */
export const matches = (p: Property, f: PropertyFilter) =>
  (!f.q || plain(f.q).split(/\s+/).every((w) => plain(`${p.code} ${p.title} ${placeText(p)} ${kindText(p)} ${p.facts?.developer ?? ""}`).includes(w)))
  && (!f.type || kindText(p) === f.type || p.property_type === f.type) && (!f.offer || p.offer === f.offer) && (!f.province || p.province === f.province)
  && (!f.max || p.price == null || Number(p.price) <= f.max);

/** One page of a list, and the page numbers around it. */
export function pageOf<T>(list: T[], page: unknown, size = PER_PAGE) {
  const pages = Math.max(1, Math.ceil(list.length / size)), at = Math.min(pages, Math.max(1, Math.floor(Number(page)) || 1));
  return { items: list.slice((at - 1) * size, at * size), at, pages };
}
/** The same list address with other answers. Empty ones are left out. */
export function listHref(f: PropertyFilter, page = 1, path = PROPERTIES_PATH): string {
  const q = new URLSearchParams(Object.entries({ q: f.q, offer: f.offer, type: f.type, province: f.province, max: f.max ? String(f.max) : "", page: page > 1 ? String(page) : "" }).filter(([, v]) => v));
  return `${path}${q.size ? `?${q}` : ""}`;
}

// ---- Inquire in chat --------------------------------------------------------------------------------------------

export const QUESTION_MAX = 1000;
/** Quick questions fill the box. Nothing is sent until the person presses Send. */
export const quickQuestions = (offer: Offer): string[] => [
  "Is this still available?",
  offer === "lease" ? "How much do I need to move in?" : "What payment terms are possible?",
  "Can I visit this week?",
  "Is my kind of business allowed here? My business is ",
];
export const REPORT_START = "I think something here is wrong or outdated: ";

/** The first chat message: which property, the question in the person's own words, and the link (left out for accounts that can't send links yet). */
export const inquiryText = (question: string, p: Pick<Property, "code" | "title">, url?: string) =>
  `About ${p.code}, ${p.title}\n\n${question.trim()}${url ? `\n\n${url}` : ""}`;

/** With the broker's recorded details, each caption also carries the affiliate marketing note and the PRC license. */
export const propertyCaptions = (p: Property, note?: (lang: "tl" | "en") => string) => [
  { lang: "tl" as const, text: `Baka ito na ang hinahanap mong pwesto: ${p.title}, ${p.city}. ${OFFERS[p.offer]}, ${priceText(p)}. Tingnan ang photos at magtanong sa Mapiles Realty Corporate H.${note ? `\n\n${note("tl")}` : ""}` },
  { lang: "en" as const, text: `This might be the place you are looking for: ${p.title}, ${p.city}. ${OFFERS[p.offer]}, ${priceText(p)}. See the photos and ask Mapiles Realty Corporate H.${note ? `\n\n${note("en")}` : ""}` },
];

// ---- Broker details (settings row "real_estate_partner") ----------------------------------------------------------

export type Partner = {
  /** The Mapiles business page on flameph.org that answers the chats. */
  business_id: string | null; business_name: string;
  broker_name: string; prc_no: string; dhsud_no: string;
  /** Who at Mapiles confirmed these details, and when. Never shown to visitors. */
  confirmed_by: string; confirmed_on: string; valid_until: string;
  /** Who at Mapiles allowed copying its properties and photos from mapiles.ai, and when that was recorded. Never shown to visitors. */
  copy_by: string; copy_on: string;
};
export function readPartner(v: unknown): Partner {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string).trim().slice(0, 160) : "");
  const id = s("business_id");
  return {
    business_id: /^[0-9a-f-]{36}$/i.test(id) ? id : null, business_name: s("business_name"),
    broker_name: s("broker_name"), prc_no: s("prc_no"), dhsud_no: s("dhsud_no"),
    confirmed_by: s("confirmed_by"), confirmed_on: s("confirmed_on"), valid_until: s("valid_until"),
    copy_by: s("copy_by"), copy_on: s("copy_on"),
  };
}
/** Properties show only while the broker's details are complete, confirmed and not expired. The database uses the same rule to publish. */
export const partnerReady = (p: Partner, today = manilaToday()) =>
  Boolean(p.broker_name && p.prc_no && isDate(p.confirmed_on) && isDate(p.valid_until) && p.valid_until >= today);

/** mapiles.ai's own rules say its pages can't be copied without permission, so copying waits until someone records it. */
export const copyAllowed = (p: Partner) => Boolean(p.copy_by && isDate(p.copy_on));

// ---- MarketplacePH ----------------------------------------------------------------------------------------------

export const PRESELL_NOTE = "Pre-selling. Ask for the project's DHSUD License to Sell number before you pay anything.";
/** The description used when an approved partner copies a live property to a MarketplacePH storefront (at most 5,000 letters there). */
export function storefrontText(p: Omit<Property, "id" | "photos" | "status" | "checked_on" | "published_at">, partner: Pick<Partner, "broker_name" | "prc_no" | "dhsud_no">, by?: { text: string | null; agent: string | null; path: string }): string {
  const facts = [
    p.floor_sqm ? `Floor area: ${sqm(p.floor_sqm)}` : "", p.lot_sqm ? `Lot area: ${sqm(p.lot_sqm)}` : "",
    p.price && p.price_on ? `Price as of ${dayText(p.price_on)}. It may change.` : "",
    p.facts?.presell ? PRESELL_NOTE : "",
    ...PROPERTY_FACTS.filter((f) => p.facts?.[f.key]).map((f) => `${f.label}: ${p.facts[f.key]}`),
  ].filter(Boolean).join("\n");
  const end = [
    `Handled by Mapiles Realty Corporate H. Licensed broker: ${partner.broker_name}, PRC license no. ${partner.prc_no}${partner.dhsud_no ? `, DHSUD registration no. ${partner.dhsud_no}` : ""}.`,
    `This post is for affiliate marketing of Mapiles Realty.${by?.text ? ` Posted by: ${by.text}.` : ""}${by?.agent ? ` Property from Mapiles agent code ${by.agent}.` : ""}`,
    "Never pay a reservation or deposit before you visit and see the papers.",
    `Full details: https://www.flameph.org${by?.path ?? propertyPath(p.code)}`,
  ].join("\n");
  return [p.description.slice(0, Math.max(0, 5000 - facts.length - end.length - 4)).trim(), facts, end].filter(Boolean).join("\n\n");
}

// ---- Admin form -------------------------------------------------------------------------------------------------

export type PropertyInput = Pick<Property, "title" | "property_type" | "offer" | "price" | "price_on" | "province" | "city" | "area" | "floor_sqm" | "lot_sqm" | "description" | "facts" | "checked_on"> & { admin_note: string | null };
export const PROPERTY_PROBLEMS: Record<string, string> = {
  title: "Please write a title of 5 to 120 letters.",
  type: "Please choose the kind of property.",
  offer: "Please choose for lease or for sale.",
  place: "Please choose the province and the city.",
  number: "Price and sizes must be plain numbers above zero, like 25000.",
  date_in_future: "The dates can't be in the future.",
  upload: "A photo didn't upload. Use JPG, PNG or WebP photos, and add a few at a time.",
  too_many_photos: `A property can have up to ${PHOTOS_MAX} photos. Remove some first.`,
  needs_photo: "Add at least one photo before putting it on the website.",
  needs_description: "Write a short description (at least 20 letters) before putting it on the website.",
  needs_check: "Fill in the date Mapiles last checked this property before putting it on the website.",
  needs_price_date: "A price needs the date it was given.",
  needs_broker: "Fill in the broker details first. Mapiles must confirm them, and they must not be expired.",
  partner: "Please fill in the broker's name, PRC number, who confirmed, the date confirmed and the valid-until date.",
  business: "That business isn't on the public directory of flameph.org yet, so it can't answer chats.",
  mapiles_permission: "Mapiles Realty must allow copying from mapiles.ai first. Tick the box and write who allowed it.",
  mapiles_link: "That isn't a mapiles.ai property link. Open the property on mapiles.ai, copy its address, and paste it here.",
  agent_code: "That isn't a Mapiles agent code. Paste the agent's mapiles.ai affiliate link, or type the number after ref=.",
  mapiles_twice: "That mapiles.ai property was already copied. This is it.",
  mapiles_down: "mapiles.ai didn't answer. Please try again in a few minutes.",
  mapiles_missing: "mapiles.ai says that property is not there. Check the link.",
  mapiles_sold: "mapiles.ai says this property is already sold, so it was not copied.",
  mapiles_incomplete: "That page has no title, place, or for sale or rent. Please add the property by hand.",
  mapiles_limit: "You sent 30 properties today, the most for one day. Please continue tomorrow.",
  license_to_sell: "Tick that Mapiles confirmed the License to Sell of these developers. Nothing was changed.",
  mapiles_partner: "Only admins and accredited Mapiles sales members can do this.",
  mapiles_nothing: "We found no mapiles.ai property link in that. Copy the address of the property page and paste it here.",
  not_found: "We couldn't find that property.",
  unavailable: "Properties open after the next database update. Nothing was saved.",
  failed: "That didn't save. Please try again.",
};
/** Database message to one of the problems above. */
export const propertyProblem = (message?: string | null): string => {
  const m = message ?? "";
  return Object.keys(PROPERTY_PROBLEMS).find((k) => k.includes("_") && m.includes(k))
    ?? (/schema cache|does not exist|Could not find/.test(m) ? "unavailable" : "failed");
};

export function cleanProperty(raw: Record<string, unknown>, types: readonly string[], today = manilaToday()): { ok: true; value: PropertyInput } | { ok: false; problem: string } {
  const s = (k: string, max: number) => (typeof raw[k] === "string" ? (raw[k] as string).replace(/[^\S\n]+/g, " ").trim().slice(0, max) : "");
  const bad = (problem: string) => ({ ok: false as const, problem });
  let numberProblem = false;
  const n = (k: string) => {
    const t = s(k, 20).replace(/[₱,\s]/g, "");
    if (!t) return null;
    const v = Number(t);
    if (!Number.isFinite(v) || v <= 0 || v >= 1e10) { numberProblem = true; return null; }
    return Math.round(v * 100) / 100;
  };
  const title = s("title", 121);
  if (title.length < 5 || title.length > 120) return bad("title");
  const property_type = s("property_type", 60);
  if (!types.includes(property_type)) return bad("type");
  const offer = s("offer", 10);
  if (offer !== "lease" && offer !== "sale") return bad("offer");
  const province = s("province", 80), city = s("city", 80);
  if (province.length < 2 || city.length < 2) return bad("place");
  const price = n("price"), floor_sqm = n("floor_sqm"), lot_sqm = n("lot_sqm");
  if (numberProblem) return bad("number");
  const date = (k: string) => { const v = s(k, 10); return isDate(v) ? v : null; };
  const price_on = price ? date("price_on") : null, checked_on = date("checked_on");
  if ((price_on && price_on > today) || (checked_on && checked_on > today)) return bad("date_in_future");
  const facts: Record<string, string> = {};
  for (const f of PROPERTY_FACTS) { const v = s(`fact_${f.key}`, FACT_MAX); if (v) facts[f.key] = v; }
  return { ok: true, value: { title, property_type, offer, price, price_on, province, city, area: s("area", 120) || null, floor_sqm, lot_sqm, description: s("description", 4000), facts, checked_on, admin_note: s("admin_note", 1000) || null } };
}

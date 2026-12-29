// "Paste a mapiles.ai link": reads ONE property page of mapiles.ai and turns it into a draft for the property form.
// No imports, so the server and the tests share the same rules. Fetching and saving are in mapiles-copy-server.ts.
// Everything found here is a draft: a person checks it before it goes on the website, and whatever does not agree on the
// page is listed for them instead of being guessed. License numbers on the page are never copied.

const PAGE = /(?:^|[\s"'(<])(?:https?:\/\/)?(?:www\.)?mapiles\.ai\/properties\/([a-z0-9][a-z0-9-]{1,200})\/?(?=$|[\s?#"')<>,.!])/i;

/** The clean address of the property in what was pasted (a link, or a message with a link in it), else null. */
export function mapilesLink(text: unknown): string | null {
  const slug = typeof text === "string" ? text.slice(0, 2000).match(PAGE)?.[1].toLowerCase() : undefined;
  return slug && slug !== "brokerage" ? `https://mapiles.ai/properties/${slug}` : null;
}

export const LINKS_MAX = 10;
/** Every different property link in a pasted text, in its order, at most ten. The agent code in a link stays with it. */
export function linksIn(text: unknown): string[] {
  const all = typeof text === "string" ? text.slice(0, 20000).match(/[^\s,;<>"]*mapiles\.ai\/[^\s,;<>"]+/gi) ?? [] : [];
  return all.filter((x, i) => { const l = mapilesLink(x); return l && all.findIndex((y) => mapilesLink(y) === l) === i; }).slice(0, LINKS_MAX);
}
/** The same page through one agent's affiliate link, the way mapiles.ai writes it. */
export const mapilesFor = (url: string, code?: string | null) => (code && /^\d{6,12}$/.test(code) ? `${url}?ref=${code}` : url);

/** A photo in Mapiles' own photo folders, else null. The server fetches nothing else. */
export function mapilesPhoto(src: string): string | null {
  return /^https:\/\/(mapiles\.ai|mapilesai\.b-cdn\.net)\/uploads\/photos\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(jpe?g|jfif|png|webp|avif)$/i.test(src) ? src : null;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (all, e: string) => {
  if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? all;
  const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
});
/** HTML to plain text, one line per <br>. */
const lines = (html: string) => decode(html.replace(/\s+/g, " ").replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n").replace(/<[^>]*>/g, " "))
  .replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const line = (html: string) => lines(html).replace(/\s+/g, " ").trim();
const amount = (s: string) => { const n = Number(s.replace(/,/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };

export type MapilesPage = {
  title: string; price: number | null; description: string; sample: string; photos: string[];
  /** "Property Details" as written: Property Type, Offer Type, Province, City / Town… */
  details: Record<string, string>;
  /** Lot area, floor area, bedrooms, baths and garage as written. */
  sizes: { lot: number | null; floor: number | null; beds: string; baths: string; garage: string };
};

export function readMapiles(html: string): MapilesPage | null {
  const title = html.match(/<h1[^>]*class="[^"]*property-t\b[^"]*"[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
  if (!title) return null;
  const price = html.match(/class="property-price-badge"[^>]*>\s*<span[^>]*>([^<]*)/i)?.[1].replace(/[^\d.]/g, "") ?? "";
  const between = (from: RegExp, to: RegExp) => {
    const start = html.search(from);
    if (start < 0) return "";
    const rest = html.slice(start).replace(from, "");
    const end = rest.search(to);
    return end < 0 ? "" : rest.slice(0, end);
  };
  const description = lines(between(/<h2[^>]*>\s*Description\s*<\/h2>/i, /<hr|<!--|<h2/i));
  const sample = lines(between(/<h2[^>]*>\s*Sample Computation\s*<\/h2>/i, /<h2|<!--/i));
  const details: Record<string, string> = {};
  for (const [, k, v] of html.matchAll(/<span class="fw-semibold">([^<]{2,40}):<\/span>([\s\S]*?)<\/(?:div|li)>/gi)) {
    const key = line(k), value = line(v);
    if (value && !/^n\/?a$/i.test(value) && !(key in details)) details[key] = value.slice(0, 400);
  }
  const marks = [...html.matchAll(/class="property-highlight-label"[^>]*>([\s\S]*?)<\/div>/gi)].map((m) => line(m[1]));
  const mark = (re: RegExp) => marks.map((m) => m.match(re)?.[1]).find(Boolean) ?? "";
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const src = (tag: string) => { const s = decode(tag.match(/\bsrc="([^"]+)"/i)?.[1] ?? ""); return mapilesPhoto(s.startsWith("/") ? `https://mapiles.ai${s}` : s); };
  let found = imgs.filter((t) => /class="[^"]*\bgallery-thumb\b(?!-)/i.test(t)).map(src);
  if (!found.some(Boolean)) found = imgs.filter((t) => /id="mainPhoto"/i.test(t)).map(src);
  return {
    title: line(title), price: amount(price), description, sample, details,
    photos: [...new Set(found.filter((x): x is string => Boolean(x)))].slice(0, 8),
    sizes: { lot: amount(mark(/^L\.?A\.?\s*([\d,.]+)/i)), floor: amount(mark(/^F\.?A\.?\s*([\d,.]+)/i)), beds: mark(/^Bedrooms?\s*(\d+)/i), baths: mark(/^Baths?\s*(\d+)/i), garage: mark(/^Garage\s*(\d+)/i) },
  };
}

/** The names flameph.org uses for places. Passed in so this file stays free of imports. */
export type Places = { province: (name: string) => string | null; city: (province: string, name: string) => string | null; towns: (province: string) => readonly string[] };
export type MapilesDraft = { problem: "mapiles_sold" | "mapiles_incomplete"; raw?: undefined; notes?: undefined } | { problem?: undefined; raw: Record<string, string>; notes: string[]; presell: boolean; check: boolean };

function kindOf(type: string, words: string): string | null {
  const t = type.toLowerCase();
  if (/parking/.test(t)) return "Other";
  if (/warehouse/.test(t)) return "Warehouse";
  if (/house|condo|apartment|unfinished/.test(t)) return "Residential property";
  if (/raw ?land|farm|agri/.test(t)) return /farm|agri/.test(`${t} ${words}`) ? "Agricultural property" : "Raw land";
  if (/^(residential )?lot/.test(t)) return /commercial/.test(words) ? "Commercial lot" : "Residential property";
  if (/office/.test(t)) return "Office";
  if (/commercial lot/.test(t)) return "Commercial lot";
  return /commercial/.test(t) ? "Commercial space" : null;
}

const PRIVATE = /(?:\+?63|0)[\s-]?9\d{2}[\s-]?\d{3}[\s-]?\d{4}|\(0\d{1,2}\)\s*\d{3,4}[\s-]?\d{4}|[\w.+-]+@[\w-]+\.[\w.-]+|(?:https?:\/\/|www\.)\S+/gi;
const LOT_NO = /\b(?:blk|block)\.?\s*\d+\w?\s*,?\s*(?:&\s*)?lots?\.?\s*\d+\w?/gi;
/** Phones, emails, links and exact lot numbers stay out: visitors ask in chat, and the exact address is given there. */
function cleanDescription(text: string): { text: string; removed: boolean } {
  let removed = false;
  const kept = text.split("\n").map((l) => {
    if (l.search(PRIVATE) < 0 && l.search(LOT_NO) < 0) return l;
    removed = true;
    if (l.search(PRIVATE) >= 0 && l.length <= 120) return null;
    const left = l.replace(PRIVATE, "").replace(LOT_NO, "").replace(/\s{2,}/g, " ").trim();
    return /[a-z0-9]/i.test(left) ? left : null;
  }).filter((l): l is string => l !== null);
  return { text: kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(), removed };
}

const peso = (n: number) => `₱${n.toLocaleString("en-PH", { maximumFractionDigits: 2 })}`;
/** Other full prices written on the page (per-sqm prices, downpayments and loan amounts are not). */
function otherPrices(text: string, price: number): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(/\b(?:total contract price|selling price|price|tcp)\s*:?\s*(?:₱|php|p)?\s*([\d][\d,]*(?:\.\d+)?)\s*(m\b|million)?(\s*(?:\/|per)\s*sq)?/gi)) {
    const n = amount(m[1]);
    if (!n || m[3]) continue;
    const v = m[2] ? n * 1e6 : n;
    if (Math.abs(v - price) / price > 0.01) out.add(v);
  }
  return [...out].slice(0, 3);
}

/** The values for the property form, and what the person must check. Nothing is made up: a missing value stays empty. */
export function mapilesDraft(page: MapilesPage, url: string, places: Places, today: string): MapilesDraft {
  const d = page.details, offerText = d["Offer Type"] ?? "";
  if (/sold/i.test(offerText)) return { problem: "mapiles_sold" };
  const offer = /rent|lease/i.test(offerText) ? "lease" : /sale/i.test(offerText) ? "sale" : null;
  const title = page.title.slice(0, 120).trim();
  const provinceText = d.Province ?? "", cityText = d["City / Town"] ?? "";
  if (!offer || title.length < 5 || provinceText.length < 2 || cityText.length < 2) return { problem: "mapiles_incomplete" };
  const notes: string[] = [];
  // `check`: the page contradicts itself or misses something, so a person must look before it is posted.
  let check = false;
  const ask = (note: string) => { notes.push(note); check = true; };

  const kind = kindOf(d["Property Type"] ?? "", `${title} ${page.description}`.toLowerCase());
  if (!kind) ask(`Choose the kind of property. The page says "${(d["Property Type"] ?? "nothing").slice(0, 60)}".`);

  const province = places.province(provinceText) ?? provinceText.slice(0, 80);
  const city = places.city(province, cityText) ?? cityText.slice(0, 80);
  if (!places.towns(province).includes(city)) ask(`Choose the province and city again. The page says "${cityText.slice(0, 60)}, ${provinceText.slice(0, 60)}".`);
  const bare = (t: string) => t.toLowerCase().replace(/\bcity\b/g, "").trim();
  const address = ` ${(d.Location ?? "").toLowerCase().replace(/[^a-zñ0-9]+/g, " ")} `;
  const said = (t: string) => address.includes(` ${bare(t)} `);
  if (address.trim() && !said(city)) {
    const other = places.towns(province).filter((t) => t !== city && bare(t) !== bare(province) && said(t));
    if (other.length) ask(`The page says ${city}, but its address says ${other.slice(0, 2).join(" or ")}. Check which city is right.`);
  }

  let price = page.price;
  const home = /house|town|condo|apartment/i.test(d["Property Type"] ?? "");
  if (offer === "sale" && price && price < 1e5) {
    ask(`The page says ${peso(price)}. That is too low for the whole property, so it was left empty. It may be the price per sqm. Ask Mapiles.`);
    price = null;
  } else if (offer === "lease" && price && price >= (home ? 3e5 : 1e6)) {
    ask(`The page says For Rent, but the price is ${peso(price)}. It was left empty. Ask Mapiles for the monthly price.`);
    price = null;
  } else if (!price) notes.push("The page has no price. Leave it empty to show \"Ask for the price\", or ask Mapiles.");
  else {
    const other = otherPrices(`${page.description}\n${page.sample}`, price);
    if (other.length) ask(`The page shows ${peso(price)}, but also ${other.map(peso).join(" and ")}. Ask Mapiles which price is right.`);
  }
  if (offer === "lease" && /for sale/i.test(`${title} ${page.description}`)) ask("The page says For Rent, but the words say FOR SALE. Check which is right.");

  const about = cleanDescription(page.description);
  if (about.removed) notes.push("Phone numbers, emails, links or lot numbers in the description were left out. People ask in chat instead.");
  const saleType = d["Sale Type"] ?? "";
  const presell = /pre-?\s?selling/i.test(saleType);
  if (presell) notes.push("This is pre-selling. Ask Mapiles for the developer's License to Sell before you post it.");
  if (!page.photos.length) ask("No photos were found on the page. Add them below.");

  const { sizes: z } = page;
  const more = [
    ["Project", d.Project], ["Model", d.Model], ["Developer", d.Developer], ["Unit type", d["Unit Type"]], ["Bedrooms", z.beds], ["Bathrooms", z.baths],
    ["Finish", d["Finish Type"]], ["Selling as", /brokerage/i.test(saleType) ? "" : saleType], ["Amenities", d.Amenities],
  ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
  const room = 4000 - more.length - 2;
  return {
    notes, presell, check,
    raw: {
      title, property_type: kind ?? "Other", offer, price: price ? String(price) : "", price_on: price ? today : "", province, city, area: (d.Project ?? "").slice(0, 120),
      floor_sqm: z.floor ? String(z.floor) : "", lot_sqm: z.lot ? String(z.lot) : "",
      description: [about.text.slice(0, Math.max(0, room)).trim(), more].filter(Boolean).join("\n\n").slice(0, 4000),
      ...(z.garage && z.garage !== "0" ? { fact_access: `Garage for ${z.garage}` } : {}),
      ...(/ready/i.test(saleType) ? { fact_available: "Ready for occupancy" } : /pre-?\s?selling/i.test(saleType) ? { fact_available: "Pre-selling, not yet turned over" } : {}),
      admin_note: mapilesNote(url, today, notes),
    },
  };
}

/** For the office only: where it came from, when, and what to check. At most 1,000 letters (the database's limit). */
export const mapilesNote = (url: string, today: string, notes: string[]) =>
  [`Copied from ${url} on ${today}.`, ...(notes.length ? ["Please check:", ...notes.map((n) => `- ${n}`)] : [])].join("\n").slice(0, 1000);

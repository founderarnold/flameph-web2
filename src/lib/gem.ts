import { LEVEL_GEMS } from "@/lib/ecosystem-points";

/**
 * The gem for a rewards level as an SVG picture (a data: link), so the same icon works on web pages and inside the
 * downloadable digital ID picture. Bronze and Silver are metal coins, Gold to Black Diamond are cut gems.
 */
export function gemSvg(level: string): string {
  const c = LEVEL_GEMS[level] ?? LEVEL_GEMS.Bronze;
  const id = level.replace(/\W/g, "");
  const metal = level === "Bronze" || level === "Silver";
  const body = metal
    ? `<defs><radialGradient id="m${id}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="${c.light}"/><stop offset=".55" stop-color="${c.mid}"/><stop offset="1" stop-color="${c.dark}"/></radialGradient></defs>
<circle cx="32" cy="32" r="28" fill="url(#m${id})" stroke="${c.dark}" stroke-width="2"/>
<circle cx="32" cy="32" r="20" fill="none" stroke="${c.light}" stroke-opacity=".7" stroke-width="2"/>
<path d="M32 18l4.1 8.6 9.4 1.2-6.9 6.5 1.8 9.3L32 39l-8.4 4.6 1.8-9.3-6.9-6.5 9.4-1.2z" fill="${c.light}" fill-opacity=".9" stroke="${c.dark}" stroke-width="1.2"/>`
    : `<defs><linearGradient id="g${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.light}"/><stop offset=".5" stop-color="${c.mid}"/><stop offset="1" stop-color="${c.dark}"/></linearGradient></defs>
<path d="M14 10h36l12 16-30 34L2 26z" fill="url(#g${id})" stroke="${c.dark}" stroke-width="2" stroke-linejoin="round"/>
<path d="M2 26h60M14 10l8 16 10 34M50 10l-8 16-10 34M22 26l10-16 10 16" fill="none" stroke="${c.light}" stroke-opacity=".85" stroke-width="1.6" stroke-linejoin="round"/>
<path d="M18 13l-5 9" stroke="#fff" stroke-opacity=".9" stroke-width="2.5" stroke-linecap="round"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">${body}</svg>`;
  return `data:image/svg+xml;base64,${typeof Buffer !== "undefined" ? Buffer.from(svg).toString("base64") : btoa(svg)}`;
}

/** "Diamond Gem", "Bronze Level": how the level reads on the digital ID. */
export const levelTitle = (level: string) => (level === "Bronze" || level === "Silver" || level === "Gold" || level === "Platinum" ? `${level} Level` : `${level} Gem`);

const svgData = (body: string, bg: string) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="12" fill="${bg}"/>${body}</svg>`;
  return `data:image/svg+xml;base64,${typeof Buffer !== "undefined" ? Buffer.from(svg).toString("base64") : btoa(svg)}`;
};
const W = `fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"`;

/** Small round icons for the digital ID (website, Facebook page, mobile, place, active). */
export const ID_ICONS = {
  web: svgData(`<g ${W}><circle cx="12" cy="12" r="6.5"/><path d="M5.5 12h13M12 5.5c2 2 2 11 0 13M12 5.5c-2 2-2 11 0 13"/></g>`, "#0b2263"),
  fb: svgData(`<path d="M13.2 19v-6h2l.3-2.4h-2.3V9.1c0-.7.2-1.2 1.2-1.2h1.2V5.8a16 16 0 0 0-1.8-.1c-1.8 0-3 1.1-3 3.1v1.8h-2V13h2v6z" fill="#fff"/>`, "#1877f2"),
  tel: svgData(`<path d="M9 6.5l1.6 3.2-1.3 1.2a8 8 0 0 0 3.8 3.8l1.2-1.3 3.2 1.6-.6 2.2c-5.7.4-10.3-4.2-9.9-9.9z" fill="#fff"/>`, "#16834a"),
  pin: svgData(`<path d="M12 18.5s-4.8-4.6-4.8-8a4.8 4.8 0 0 1 9.6 0c0 3.4-4.8 8-4.8 8z" fill="#fff"/><circle cx="12" cy="10.4" r="1.8" fill="#c63d0c"/>`, "#c63d0c"),
  check: svgData(`<path d="M7.5 12.3l3 3 6-6.3" fill="none" stroke="#16834a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`, "#ffffff"),
} as const;

/** Host name from "www.flameph.org", "https://www.flameph.org/", or "www.flameph.org:443". */
function hostOf(value: string): string {
  const v = value.trim().toLowerCase();
  if (!v) return "";
  try {
    return new URL(v.includes("://") ? v : `https://${v}`).hostname;
  } catch {
    return "";
  }
}

/** The same site with and without "www.", which both open the live site. */
function withWww(host: string): string[] {
  if (!host.includes(".") || /^[\d.]+$/.test(host)) return [host];
  return host.startsWith("www.") ? [host, host.slice(4)] : [host, `www.${host}`];
}

/** Hosts whose security checks are accepted: the explicit list, else the site's own address. */
export function allowedTurnstileHosts(explicit: string | undefined, siteUrl: string | undefined): string[] {
  const listed = (explicit ?? "").split(",").map(hostOf).filter(Boolean);
  const hosts = listed.length ? listed : [hostOf(siteUrl ?? "")].filter(Boolean);
  return [...new Set(hosts.flatMap(withWww))];
}

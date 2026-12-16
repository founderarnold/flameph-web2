// Sponsors, kiosks and ad placements: on / off switches (migration 0046, settings row "sponsor_pilot").
// Every switch is OFF unless an admin turns it on. The database checks the same switches (sponsor_flag()), so a page
// that forgets to check cannot show or accept anything while a switch is off.
// The attendee pilot keeps its own switch from 0045 (settings "workshop_pilot".enabled); it is read here too so one
// screen can show all Workshop Pilot switches together. No server-only imports here (used by tests).

/** Ad placements this release knows, in the order of the guide's placement map. */
export const AD_PLACEMENTS = {
  home_sponsor_spotlight: { label: "Homepage: Workshop Sponsor Spotlight", where: "/ (one slot below the FLAME PH Spotlight)", stage: 1 },
  event_meet_sponsors: { label: "Event page: Meet the Sponsors", where: "event detail, after details and the register button", stage: 1 },
  chapter_locality: { label: "Chapter and locality pages", where: "/chapters and chapter pages, matched to the page's place", stage: 1 },
  events_list_block: { label: "Workshops and Events & Expos lists", where: "/workshops and /expos-summits, below the events list", stage: 2 },
  directory_slot: { label: "Business Directory slot", where: "labelled slot outside organic results (only if approved later)", stage: 2 },
} as const;
export type AdPlacement = keyof typeof AD_PLACEMENTS;
export const AD_PLACEMENT_KEYS = Object.keys(AD_PLACEMENTS) as AdPlacement[];

export const SPONSOR_SWITCHES = {
  sponsor_onboarding: "Sponsor onboarding (apply for an event, or get notified when an event opens in my area)",
  kiosks: "Kiosks (coordinators add venue-approved booths to events)",
  campaigns: "Campaign builder (sponsors and advertisers make ad cards from their public listing)",
  reports: "Sponsor and advertiser reports (views, clicks, kiosk QR scans)",
  public_feed: "Ecosystem feed: cards an admin shared by hand, for other FLAME PH sites and the social media team",
  notices: "Sponsor notices go to the real sponsor (off = test only: a copy goes to the staff member who pressed the button)",
} as const;
export type SponsorSwitch = keyof typeof SPONSOR_SWITCHES;

export type SponsorFlags = { version: number; placements: Record<AdPlacement, boolean> } & Record<SponsorSwitch, boolean>;

export const DEFAULT_SPONSOR_FLAGS: SponsorFlags = {
  version: 1,
  sponsor_onboarding: false,
  kiosks: false,
  campaigns: false,
  reports: false,
  public_feed: false,
  notices: false,
  placements: { home_sponsor_spotlight: false, event_meet_sponsors: false, chapter_locality: false, events_list_block: false, directory_slot: false },
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** Only a real `true` turns a switch on. Anything else (missing, "true", 1, null) stays off. */
const on = (v: unknown) => v === true;

/** Read the stored row safely: unknown keys are ignored, missing or odd values are off. */
export function sponsorFlags(v: unknown): SponsorFlags {
  const raw = isObj(v) ? v : {};
  const rawPlacements = isObj(raw.placements) ? raw.placements : {};
  const out = { ...DEFAULT_SPONSOR_FLAGS, placements: { ...DEFAULT_SPONSOR_FLAGS.placements } };
  for (const k of Object.keys(SPONSOR_SWITCHES) as SponsorSwitch[]) out[k] = on(raw[k]);
  for (const k of AD_PLACEMENT_KEYS) out.placements[k] = on(rawPlacements[k]);
  out.version = typeof raw.version === "number" ? raw.version : 1;
  return out;
}

/** Is this placement on? Same rule as the database (sponsor_flag('placements.<key>')). */
export const placementOn = (flags: SponsorFlags, p: AdPlacement) => flags.placements[p];

/** One list of every Workshop Pilot switch for the admin screen, attendee pilot first. */
export function allPilotSwitches(workshopPilot: unknown, sponsorPilot: unknown) {
  const f = sponsorFlags(sponsorPilot);
  const attendee = isObj(workshopPilot) && on(workshopPilot.enabled);
  return [
    { key: "workshop_pilot.enabled", label: "Attendee pilot (I want to attend, area counts, seats and waitlist)", on: attendee },
    ...(Object.keys(SPONSOR_SWITCHES) as SponsorSwitch[]).map((k) => ({ key: `sponsor_pilot.${k}`, label: SPONSOR_SWITCHES[k], on: f[k] })),
    ...AD_PLACEMENT_KEYS.map((k) => ({ key: `sponsor_pilot.placements.${k}`, label: `Ad placement: ${AD_PLACEMENTS[k].label}`, on: f.placements[k] })),
  ];
}

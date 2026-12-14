// Pilot areas a campaign may target (Workshop Pilot Phase 6): regions, provinces and every city / municipality in the
// pilot regions, as form values ("region:…", "province:…", "city:…") with plain labels. Built on the server and passed
// to the builder, so the full list of Philippine places is never sent to the browser.
import { PILOT_CITIES, PILOT_REGIONS } from "@/lib/workshops";
import { PROVINCES } from "@/lib/ph-geo";

export type AreaOption = { value: string; label: string; group: string };

export const AREA_OPTIONS: AreaOption[] = [
  ...PILOT_REGIONS.map((r) => ({ value: `region:${r.code}`, label: `All of ${r.label}`, group: "Whole region" })),
  ...PROVINCES.filter((p) => PILOT_REGIONS.some((r) => r.code === p.region))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ value: `province:${p.code}`, label: `All of ${p.name}`, group: "Whole province" })),
  ...PILOT_CITIES.map((c) => ({ value: `city:${c.code}`, label: c.label, group: "City or municipality" })),
];

const byValue = new Map(AREA_OPTIONS.map((a) => [a.value, a.label]));
export const areaLabel = (value: string) => byValue.get(value) ?? value;

/** One placement row's area, in words ("City of Imus, Cavite", "All of Laguna", "Anywhere in the pilot"). */
export const placementAreaLabel = (r: { region_code: string | null; province_code: string | null; city_code: string | null }) =>
  r.city_code ? areaLabel(`city:${r.city_code}`) : r.province_code ? areaLabel(`province:${r.province_code}`) : r.region_code ? areaLabel(`region:${r.region_code}`) : "Anywhere the place appears";

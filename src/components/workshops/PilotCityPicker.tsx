"use client";
import { useState } from "react";
import type { PilotCity } from "@/lib/workshops";

/**
 * Region, then province, then city or municipality, for the pilot regions only. Sends the official city code ("city").
 * The page passes the city list (from src/lib/workshops.ts on the server), so the full national list stays off the phone.
 */
export function PilotCityPicker({ cities: all, regions, start, idPrefix = "wk", name = "city" }: {
  cities: PilotCity[]; regions: readonly { code: string; label: string }[]; start?: string | null; idPrefix?: string; name?: string;
}) {
  const first = all.find((c) => c.code === start);
  const [region, setRegion] = useState<string>(first?.region ?? "");
  const [province, setProvince] = useState<string>(first?.province ?? "");
  const [city, setCity] = useState<string>(first?.code ?? "");
  const provinces = region ? [...new Set(all.filter((c) => c.region === region).map((c) => c.province))].sort() : [];
  // Metro Manila is one "province": skip that step for NCR.
  const ncr = region === "1300000000";
  const prov = ncr ? "Metro Manila" : province;
  const cities = all.filter((c) => c.region === region && c.province === prov);
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <div>
        <label htmlFor={`${idPrefix}-region`} className="label">Region <span className="text-flame-strong" aria-hidden>*</span></label>
        <select id={`${idPrefix}-region`} className="input" required value={region} onChange={(e) => { setRegion(e.target.value); setProvince(""); setCity(""); }}>
          <option value="">Choose…</option>
          {regions.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-province`} className="label">Province</label>
        <select id={`${idPrefix}-province`} className="input" required={!ncr} disabled={!region || ncr} value={ncr ? "" : province} onChange={(e) => { setProvince(e.target.value); setCity(""); }}>
          <option value="">{ncr ? "Not needed for NCR" : "Choose…"}</option>
          {!ncr && provinces.map((p) => <option key={p}>{p}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-city`} className="label">City or municipality <span className="text-flame-strong" aria-hidden>*</span></label>
        <select id={`${idPrefix}-city`} name={name} className="input" required disabled={!prov} value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">Choose…</option>
          {cities.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </div>
    </div>
  );
}

import Link from "next/link";
import { Avatar, CountBadge } from "@/components/ui";
import { IconCart, IconChat, IconFile, IconUsers } from "@/components/icons";
import { LEVEL_GEMS, levelPercent, pointLevel, pointUnlocks } from "@/lib/ecosystem-points";
import { gemSvg } from "@/lib/gem";

/** "Magandang umaga" before noon, "hapon" until 6 PM, then "gabi", by Manila time. */
export function greeting(now = new Date()): string {
  const h = Number(now.toLocaleString("en-US", { timeZone: "Asia/Manila", hour: "numeric", hour12: false })) % 24;
  return h < 12 ? "Magandang umaga" : h < 18 ? "Magandang hapon" : "Magandang gabi";
}

const fmt = (n: number) => Math.max(0, Math.floor(n)).toLocaleString("en-PH");

/** Quick actions. Inbox and Home already sit in the bottom bar, so these are the other things members open most. */
const ACTIONS = [
  { key: "messages", href: "/messages", Icon: IconChat, label: "Messages" },
  { key: "requests", href: "/requests", Icon: IconFile, label: "Requests" },
  { key: "friends", href: "/friends#requests", Icon: IconUsers, label: "Friends" },
  { key: "group", href: "/group-order", Icon: IconCart, label: "Group buy" },
] as const;

export type HelloProps = {
  first?: string; name: string; avatar: string | null;
  earned: number; balance: number; week: number;
  unread: number; requests: number; friendRequests: number;
};

/**
 * "My FLAME PH", the top of the signed-in Home (owner, 22 Dec 2026, replacing the 14 Dec greeting box whose four big
 * buttons repeated the top and bottom bars). Like the profile-strength card under your name on LinkedIn and a game's
 * "X more to the next level": the member's photo ringed in their level's gem colour, their points, a bar to the next
 * level, this week's points and the next Plus unlock, then a slim row of quick actions with live counts.
 */
export function HomeHello({ first, name, avatar, earned, balance, week, unread, requests, friendRequests }: HelloProps) {
  const level = pointLevel(earned);
  const pct = levelPercent(earned);
  const gem = LEVEL_GEMS[level.name] ?? LEVEL_GEMS.Bronze;
  const unlock = pointUnlocks(earned).find((u) => !u.unlocked) ?? null;
  const count = { messages: unread, requests, friends: friendRequests, group: 0 } as const;
  return (
    <section aria-labelledby="home-hello-h" data-home="hello" className="overflow-hidden rounded-2xl border border-line bg-card shadow-md">
      <div className="bg-gradient-to-br from-primary via-[#0a3fa8] to-[#1d5fd6] p-4 text-white sm:p-5">
        <div className="flex items-center gap-3">
          <Link href="/account" prefetch={false} aria-label="My profile" className="relative shrink-0 rounded-full p-[3px]" style={{ background: `linear-gradient(135deg, ${gem.light}, ${gem.mid}, ${gem.dark})` }} data-home-avatar>
            <span className="block rounded-full bg-white p-[2px]"><Avatar name={name || first || "FLAME PH"} src={avatar} size={44} /></span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={gemSvg(level.name)} alt="" width={22} height={22} className="absolute -bottom-1 -right-1 drop-shadow" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold leading-tight text-white/85">{greeting()},</p>
            <h2 id="home-hello-h" className="line-clamp-2 break-words text-lg font-extrabold leading-tight min-[400px]:text-xl">{first || "Ka-FLAME"}! <span aria-hidden>🔥</span></h2>
          </div>
          <Link href="/account/rewards" prefetch={false} className="shrink-0 rounded-xl bg-white px-2.5 py-1.5 text-center text-primary shadow-sm hover:bg-white/90" data-home-points aria-label={`${fmt(balance)} points. See rewards`}>
            <span className="block font-display text-lg font-extrabold leading-tight tabular-nums">{fmt(balance)}</span>
            <span className="block text-[11px] font-bold uppercase tracking-wide">points</span>
          </Link>
        </div>

        <Link href="/account/rewards" prefetch={false} className="mt-3 block rounded-xl bg-white/12 p-3 ring-1 ring-white/20 transition hover:bg-white/18 focus-visible:outline-2 focus-visible:outline-white" data-home-level>
          <span className="flex items-center justify-between gap-2 text-sm">
            <span className="font-bold">{level.name} level</span>
            <span className="text-white/85">Level {level.step} of {level.of}</span>
          </span>
          <span className="mt-2 block h-2.5 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-label={level.next ? `Progress to ${level.next}` : "Top level reached"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <span className="block h-full rounded-full bg-gradient-to-r from-[#f2c230] to-[#ff8a3d]" style={{ width: `${Math.max(4, pct)}%` }} />
          </span>
          <span className="mt-2 flex items-center gap-1.5 text-[15px]">
            {level.next ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={gemSvg(level.next)} alt="" width={18} height={18} />
                <span><b className="tabular-nums">{fmt(level.toNext)} more points</b> to {level.next}</span>
              </>
            ) : <span><b>Top level reached.</b> Salamat, Ka-FLAME!</span>}
          </span>
          <span className="mt-2 flex flex-wrap gap-1.5 text-[13px] font-semibold">
            <span className="rounded-full bg-white/15 px-2.5 py-1" data-home-week>{week > 0 ? `+${fmt(week)} this week` : "Earn your first points this week"}</span>
            {unlock && <span className="rounded-full bg-white/15 px-2.5 py-1" data-home-unlock>{unlock.name} in {fmt(unlock.toGo)}</span>}
          </span>
        </Link>
      </div>

      <ul className="grid grid-cols-4" aria-label="Quick actions">
        {ACTIONS.map(({ key, href, Icon, label }) => (
          <li key={key}>
            <Link prefetch={false} href={href} data-home-action={key}
              className="relative flex min-h-16 flex-col items-center justify-center gap-1 px-1 py-2.5 text-center text-[12px] font-semibold leading-tight hover:bg-bg-soft focus-visible:outline-2 focus-visible:outline-primary"
              aria-label={count[key] ? `${label}, ${count[key]} new` : label}>
              <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-primary-soft text-primary [&_svg]:h-5 [&_svg]:w-5"><Icon /></span>
              <span aria-hidden>{label}</span>
              {count[key] > 0 && <span aria-hidden className="absolute right-[calc(50%-1.6rem)] top-1.5"><CountBadge count={count[key]} label="new" /></span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

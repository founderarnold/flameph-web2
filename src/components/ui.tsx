import Link from "next/link";
import { cloneElement, isValidElement } from "react";
import { StatusBadge, type Status } from "./StatusBadge";
import { HeroArtwork } from "./HeroArtwork";

/** `path`: the page's address. It picks the picture and shows "Share this page" above the footer (PageShareBar) unless `share` is false. */
export function PageHero({ title, fil, intro, status, children, path, share = true }: {
  title: string; fil?: string; intro?: React.ReactNode; status?: Status; children?: React.ReactNode; share?: boolean; path?: string;
}) {
  return (
    <section className="border-b border-line bg-bg-warm" {...(path && share ? { "data-page-share": "true", "data-share-path": path, "data-share-title": title } : {})}>
      <div className="container-x grid items-center gap-8 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(300px,430px)] lg:gap-12 lg:py-14">
        <div>
          {status && <StatusBadge status={status} className="mb-3" />}
          {fil && <p className="font-display text-base font-bold text-flame-strong">{fil}</p>}
          <h1 className="mt-1 max-w-3xl text-3xl font-extrabold text-primary sm:text-4xl lg:text-5xl">{title}</h1>
          {intro && <div className="mt-4 max-w-2xl text-lg text-muted">{intro}</div>}
          {children && <div className="mt-6 flex flex-wrap gap-3">{children}</div>}
        </div>
        {path && <HeroArtwork path={path} />}
      </div>
    </section>
  );
}

export function Section({ title, fil, intro, children, className = "", id }: { title?: string; fil?: string; intro?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`container-x py-10 lg:py-14 ${className}`}>
      {fil && <p className="font-display font-bold text-flame-strong">{fil}</p>}
      {title && <h2 className="text-2xl font-extrabold sm:text-3xl">{title}</h2>}
      {intro && <div className="mt-2 max-w-2xl text-muted">{intro}</div>}
      <div className={title || intro ? "mt-6" : ""}>{children}</div>
    </section>
  );
}

export function EmptyState({ title, text, cta }: { title: string; text?: string; cta?: { href: string; label: string } }) {
  return (
    <div className="card flex flex-col items-start gap-3 border-dashed bg-bg-soft p-6 sm:p-8">
      <svg aria-hidden width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="text-flame"><path d="M12 3c1 3 4 4.5 4 8.5A4 4 0 018 11.5C8 9 10 8 10 6c1.5 1 2 2 2 2s0-3 0-5zM6 21h12" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <p className="text-lg font-bold">{title}</p>
      {text && <p className="text-muted">{text}</p>}
      {cta && <Link href={cta.href} className="btn btn-primary">{cta.label}</Link>}
    </div>
  );
}

export function FeatureCard({ title, text, status, href, icon, external }: { title: string; text: string; status?: Status; href?: string; icon?: React.ReactNode; external?: boolean }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        {icon && <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">{icon}</span>}
        {status && <StatusBadge status={status} />}
      </div>
      <h3 className="mt-3 text-lg font-bold">{title}</h3>
      <p className="mt-1 text-[15px] text-muted">{text}</p>
    </>
  );
  return href ? external ? (
    <a href={href} target="_blank" rel="noopener" className="card block p-5 transition-colors hover:border-primary">{body}</a>
  ) : (
    <Link href={href} className="card block p-5 transition-colors hover:border-primary">{body}</Link>
  ) : (
    <div className="card p-5">{body}</div>
  );
}

export function Grid({ children, cols = 3 }: { children: React.ReactNode; cols?: 2 | 3 | 4 }) {
  const c = cols === 2 ? "sm:grid-cols-2" : cols === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3";
  return <div className={`grid grid-cols-1 gap-4 ${c}`}>{children}</div>;
}

/** Up to two letters for a name, in any language: "mac william soriano" -> "MW", "李开鑫" -> "李", "" -> "?".
 *  (Before 22 Dec 2026 only words starting with A-Z counted, so lower-case and non-Latin names showed a blank circle.) */
export function initialsOf(name: string): string {
  const words = (name || "").replace(/^(Dr\.|Mr\.|Ms\.|Mrs\.|Engr\.|Atty\.)\s*/i, "").split(/[\s,]+/)
    .filter((w) => /^\p{L}/u.test(w) && !/^(ECE|MBA|CPA|PhD|Jr\.?|Sr\.?)$/i.test(w));
  const letters = words.slice(0, 2).map((w) => Array.from(w)[0]!.toLocaleUpperCase("en-PH")).join("");
  return letters || "?";
}

/** One of six FLAME colours per name, so members without a photo are easier to tell apart. White text passes AA on each. */
const INITIAL_COLOURS = ["#003289", "#c63d0c", "#0f766e", "#6d28d9", "#a16207", "#be123c"];
export function initialsColour(name: string): string {
  let h = 0;
  for (const ch of name || "") h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return INITIAL_COLOURS[h % INITIAL_COLOURS.length]!;
}

export function Initials({ name, size = 72 }: { name: string; size?: number }) {
  return (
    <span aria-hidden style={{ width: size, height: size, background: initialsColour(name), fontSize: Math.max(12, Math.round(size * 0.38)) }}
      className="grid shrink-0 place-items-center rounded-full font-display font-extrabold leading-none text-white">
      {initialsOf(name)}
    </span>
  );
}

export function Notice({ children, tone = "warn" }: { children: React.ReactNode; tone?: "warn" | "info" | "ok" | "danger" }) {
  const cls = tone === "ok" ? "bg-ok-soft text-ok" : tone === "info" ? "bg-primary-soft text-primary" : tone === "danger" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn";
  return <div className={`rounded-xl px-4 py-3 text-[15px] font-medium ${cls}`}>{children}</div>;
}

export function VerifyWithAgency({ agencies }: { agencies: { name: string; url: string }[] }) {
  return (
    <Notice tone="info">
      Paki-verify sa official agency bago mag-decide:{" "}
      {agencies.map((a, i) => (
        <span key={a.name}>{i > 0 && " · "}<a className="underline" href={a.url} target="_blank" rel="noopener">{a.name}</a></span>
      ))}
    </Notice>
  );
}

/* ---------------------------------------------------------------------------
 * Member layer design system (Phase 1). These build on the existing classes in
 * globals.css (.btn, .card, .input, .label) so there is one design language.
 * Documented in docs/DESIGN_SYSTEM.md; previewed at /admin/design-system.
 * ------------------------------------------------------------------------- */

export type ButtonVariant = "primary" | "flame" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export function buttonClass({ variant = "primary", size = "md", block = false, className = "" }: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; className?: string } = {}) {
  return ["btn", "btn-ds", `btn-${variant}`, size !== "md" && `btn-${size}`, block && "btn-block", className].filter(Boolean).join(" ");
}

type ButtonProps = { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; loading?: boolean; className?: string; children: React.ReactNode };

/** One button for the member layer. Pass `href` for a link that looks like a button. `loading` keeps the label and marks it busy. */
export function Button({ variant, size, block, loading = false, className, children, href, external, ...rest }: ButtonProps & { href?: string; external?: boolean } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">) {
  const cls = buttonClass({ variant, size, block, className });
  const inner = <>{loading && <span aria-hidden className="btn-spinner" />}{children}</>;
  if (href) {
    return external
      ? <a href={href} target="_blank" rel="noopener" className={cls}>{inner}<span className="sr-only"> (opens in a new tab)</span></a>
      : <Link href={href} className={cls}>{inner}</Link>;
  }
  return <button type="button" {...rest} className={cls} aria-busy={loading || undefined} disabled={rest.disabled || loading}>{inner}</button>;
}

/** Label + one control + optional help and error text, wired together for screen readers. */
export function Field({ id, label, help, error, required, children }: { id: string; label: React.ReactNode; help?: React.ReactNode; error?: React.ReactNode; required?: boolean; children: React.ReactElement<Record<string, unknown>> }) {
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(" ") || undefined;
  const control = isValidElement(children)
    ? cloneElement(children, { id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined, required: required || undefined })
    : children;
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}{required && <span aria-hidden className="text-danger"> *</span>}</label>
      {control}
      {help && <p id={helpId} className="field-help">{help}</p>}
      {error && <p id={errorId} className="field-error" role="alert">{error}</p>}
    </div>
  );
}

/** On/off switch built on a native checkbox (keyboard and form friendly). Off unless `defaultChecked` is set, as consent rules require. */
export function Switch({ name, label, description, defaultChecked = false, disabled, value = "on", checked, onChange }: { name: string; label: React.ReactNode; description?: React.ReactNode; defaultChecked?: boolean; disabled?: boolean; value?: string; checked?: boolean; onChange?: (on: boolean) => void }) {
  const id = `switch-${name}`;
  // Controlled when `checked` is given (client forms); otherwise a plain form field that starts off.
  const state = checked === undefined ? { defaultChecked } : { checked, onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange?.(e.target.checked) };
  return (
    <label htmlFor={id} className="switch-row">
      <span>
        <span className="block font-semibold">{label}</span>
        {description && <span id={`${id}-desc`} className="field-help block">{description}</span>}
      </span>
      <input id={id} name={name} value={value} type="checkbox" role="switch" className="switch" {...state} disabled={disabled} aria-describedby={description ? `${id}-desc` : undefined} />
    </label>
  );
}

/** Unread counter (Messages, notifications). Hidden at zero; shows 99+ above 99; always has a spoken label. */
export function CountBadge({ count, label }: { count: number; label: string }) {
  if (!count || count < 1) return null;
  return <span className="count-badge"><span aria-hidden>{count > 99 ? "99+" : count}</span><span className="sr-only">{count} {label}</span></span>;
}

/** Small dot for "there is something new", e.g. unseen posts on Home. The label is read aloud; the dot is not the only signal. */
export function UnseenDot({ label = "New posts" }: { label?: string }) {
  return <span className="unseen-dot"><span className="sr-only">{label}</span></span>;
}

/** Member picture, or their initials when there is no photo. Reuses Initials. */
export function Avatar({ name, src, size = 40 }: { name: string; src?: string | null; size?: number }) {
  if (!src) return <Initials name={name} size={size} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="ds-avatar" style={{ width: size, height: size }}><img src={src} alt="" loading="lazy" /></span>;
}

/** Pill for filters and tags. Pass `pressed` for a toggle filter. */
export function Chip({ children, pressed, onClickHref }: { children: React.ReactNode; pressed?: boolean; onClickHref?: string }) {
  return onClickHref
    ? <Link href={onClickHref} className="chip" aria-current={pressed ? "true" : undefined}>{children}</Link>
    : <span className="chip">{children}</span>;
}

/** Loading placeholder that matches the shape of the content it stands in for. */
export function Skeleton({ className = "h-4 w-full", label }: { className?: string; label?: string }) {
  return <div className={`skeleton ${className}`} role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

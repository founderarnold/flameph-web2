// "Add FLAME PH to my home screen" (owner, 16 Dec 2026). Chrome on Android offers its install box only once per page load,
// often before the phone menu has even loaded, so RegisterSW (mounted on every page) keeps that offer here for later.

export type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

type W = Window & { __fpInstall?: InstallEvent | null; __fpInstalled?: boolean };

export const INSTALL_READY = "fp-install-ready";

/** Called once by RegisterSW: keeps Chrome's install offer and notes when the app gets installed. */
export function captureInstallPrompt() {
  const w = window as W;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // our own button asks instead of Chrome's small bar
    w.__fpInstall = e as InstallEvent;
    window.dispatchEvent(new Event(INSTALL_READY));
  });
  window.addEventListener("appinstalled", () => {
    w.__fpInstall = null; w.__fpInstalled = true;
    window.dispatchEvent(new Event(INSTALL_READY));
  });
}

export const savedInstallPrompt = () => (typeof window === "undefined" ? null : (window as W).__fpInstall ?? null);
export const justInstalled = () => typeof window !== "undefined" && (window as W).__fpInstalled === true;
export const clearInstallPrompt = () => { (window as W).__fpInstall = null; };

/** Opened from the home-screen icon already. */
export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export type Device = "iphone-safari" | "iphone-other" | "android" | "inapp" | "desktop";

/** Which steps to show. In-app browsers (Messenger, Facebook, Instagram, TikTok) can't add to the home screen. */
export function deviceKind(ua = navigator.userAgent): Device {
  if (/FBAN|FBAV|FB_IAB|Messenger|Instagram|Line\/|TikTok|musical_ly/i.test(ua)) return "inapp";
  const ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) ? "iphone-other" : "iphone-safari";
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

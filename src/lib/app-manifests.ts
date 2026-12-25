import type { MetadataRoute } from "next";

/** Installable app (Phase 11): "Add to Home screen" on Android and iPhone, opens full screen like an app. */
const ICONS: MetadataRoute.Manifest["icons"] = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
  { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

/**
 * Phase 7 Step 12: on chat.flameph.org the same icons install as "FLAME PH CHAT", which opens straight into the chats.
 * It is the same site (same sign-in, same chats); only the name and start page differ.
 */
export function chatAppManifest(): MetadataRoute.Manifest {
  return {
    id: "/?app=chat",
    name: "FLAME PH CHAT",
    short_name: "FLAME CHAT",
    description: "Your FLAME PH chats and calls, full screen. Same sign-in, same chats as flameph.org.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "en-PH",
    categories: ["social", "business"],
    background_color: "#ffffff",
    theme_color: "#003289",
    icons: ICONS,
    shortcuts: [
      { name: "Chats", url: "/", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Calls", url: "/calls", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}

/** flameph.org (Phase 11). */
export function mainManifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FLAME PH",
    short_name: "FLAME PH",
    description: "Founders and Leaders Advancing MSME Ecosystem in the Philippines",
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "en-PH",
    categories: ["business", "social"],
    background_color: "#ffffff",
    theme_color: "#003289",
    icons: ICONS,
    shortcuts: [
      { name: "Home feed", url: "/home", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "New post", url: "/new-post", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Messages", url: "/messages", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}

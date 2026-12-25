import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { isChatHost } from "@/lib/chat-app";
import { chatAppManifest, mainManifest } from "@/lib/app-manifests";

/** Installable app: "FLAME PH" on flameph.org, "FLAME PH CHAT" on chat.flameph.org (Phase 7 Step 12). */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  return isChatHost((await headers()).get("host")) ? chatAppManifest() : mainManifest();
}

"use client";
// Opened by a tap on Call in FLAME PH WeCare: the call starts as soon as this chat's call box is there. The database
// answers "yes" once, only to the person who tapped, and for two minutes (take_care_call, 0089). So a link that someone
// else sends can never start a call, and neither can a reload. On "no" the page keeps its normal Call buttons.
import { useEffect, useRef } from "react";
import { useCallDock } from "@/lib/call-dock";
import { START_CALL_EVENT, type StartCallDetail } from "@/lib/calls";
import { createClient } from "@/lib/supabase/browser";

export function CareCallStart({ conversationId }: { conversationId: string }) {
  const { slots, active } = useCallDock();
  const asked = useRef(false);
  const ready = Boolean(slots[conversationId]) && active === null;
  useEffect(() => {
    if (!ready || asked.current) return;
    asked.current = true;
    void (async () => {
      const { data } = (await createClient()?.rpc("take_care_call", { p_conversation: conversationId })) ?? { data: null };
      if (data === true) window.dispatchEvent(new CustomEvent<StartCallDetail>(START_CALL_EVENT, { detail: { conversationId, kind: "voice" } }));
    })();
  }, [ready, conversationId]);
  return null;
}

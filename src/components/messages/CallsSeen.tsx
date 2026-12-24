"use client";
import { useEffect } from "react";
import { markCallsSeen } from "@/components/messages/IncomingCalls";

/** Opening the call history counts as seeing the missed calls (the "You missed a call" bar goes away). */
export function CallsSeen() {
  useEffect(() => { markCallsSeen(); }, []);
  return null;
}

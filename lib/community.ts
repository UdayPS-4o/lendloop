"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { todayIn } from "@/convex/lib/dates";

/** The community this deployment serves (public info; cached by Convex). */
export function useCommunity() {
  return useQuery(api.community.publicInfo);
}

/** "Today" on the community's clock — the same day the server uses for booking rules. */
export function communityToday(timeZone: string | undefined) {
  return todayIn(timeZone ?? "UTC");
}

const INVITE_KEY = "lendloop.invite";

/** Invite codes survive the sign-up round trip (Clerk may open a new tab to verify email). */
export const invite = {
  save(code: string) {
    try {
      localStorage.setItem(INVITE_KEY, code.trim().toLowerCase().slice(0, 32));
    } catch {}
  },
  read(): string | null {
    try {
      return localStorage.getItem(INVITE_KEY);
    } catch {
      return null;
    }
  },
  clear() {
    try {
      localStorage.removeItem(INVITE_KEY);
    } catch {}
  },
};

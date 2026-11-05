import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { alertWebhookUrl } from "./lib/alerts";

const TIMEOUT_MS = 10_000;

/**
 * Post a newly opened alert to the admins' chat. Slack reads `text`, Discord
 * reads `content`; each ignores the other. Alert messages carry counts, kinds
 * and workflow names, never personal data, and the link goes to the
 * (admin-only) Automation page rather than to anything specific.
 *
 * Best effort: one try, logged on failure. The alert itself is already in the
 * control room, so a chat outage loses nothing.
 */
export const postToChat = internalAction({
  args: { kind: v.string(), message: v.string() },
  returns: v.null(),
  handler: async (_ctx, { kind, message }) => {
    const url = alertWebhookUrl();
    if (!url) return null;
    const app = process.env.APP_URL?.replace(/\/+$/, "");
    const text = `LendLoop alert (${kind}): ${message}`.slice(0, 1500) + (app ? `\n${app}/admin` : "");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, content: text }),
        signal: controller.signal,
      });
      if (!res.ok) console.warn(JSON.stringify({ level: "warn", msg: "chat alert rejected", kind, status: res.status }));
    } catch (e) {
      console.warn(JSON.stringify({ level: "warn", msg: "chat alert failed", kind, error: controller.signal.aborted ? "timeout" : (e as Error).message }));
    } finally {
      clearTimeout(timer);
    }
    return null;
  },
});

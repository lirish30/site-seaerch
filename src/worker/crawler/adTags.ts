import type { HTMLElement } from "node-html-parser";
import { AD_TAG_LABEL, type AdTag } from "../adTagTypes";

export type { AdTag };
export { AD_TAG_LABEL };

// An installed tag is not evidence of running ads, and GA4 (G-...) / Tag Manager (GTM-...) alone say nothing about ads: only these two families count.
const MAX_SCRIPTS = 200;
const MAX_SCRIPT_CHARS = 20_000;
const FBQ_INIT = /\bfbq\(\s*["']init["']/;
const GADS_ID = /["']AW-\d+["']/;

function tagFromUrl(raw: string): AdTag | null {
  const m = raw.trim().match(/^(?:https?:)?\/\/([^/?#:@]+)(?::\d+)?([^?#]*)(\?[^#]*)?/i);
  if (!m) return null;
  const host = m[1].toLowerCase(), path = m[2], query = m[3] ?? "";
  if (host === "connect.facebook.net") return "meta_pixel";
  if ((host === "www.facebook.com" || host === "facebook.com") && /^\/tr\/?$/i.test(path)) return "meta_pixel";
  if (host === "googleadservices.com" || host.endsWith(".googleadservices.com") || host === "googleads.g.doubleclick.net") return "google_ads";
  if ((host === "www.googletagmanager.com" || host === "googletagmanager.com") && /^\/gtag\/js$/i.test(path) && /[?&]id=AW-/i.test(query)) return "google_ads";
  return null;
}

// The main parse (script:false) discards script text, so inline code is read from the raw html: one linear indexOf pass, bounded in count and length.
function inlineScripts(html: string): string[] {
  const lower = html.toLowerCase(), out: string[] = [];
  for (let at = lower.indexOf("<script"); at >= 0 && out.length < MAX_SCRIPTS; at = lower.indexOf("<script", at + 7)) {
    const next = lower[at + 7];
    if (next !== undefined && next !== ">" && next !== "/" && !/\s/.test(next)) continue;
    const open = lower.indexOf(">", at + 7);
    if (open < 0) break;
    const close = lower.indexOf("</script", open + 1);
    const end = close < 0 ? lower.length : close;
    out.push(html.slice(open + 1, Math.min(end, open + 1 + MAX_SCRIPT_CHARS)));
    if (close < 0) break;
    at = close;
  }
  return out;
}

export function detectAdTags(root: HTMLElement, html: string): AdTag[] {
  const found = new Set<AdTag>();
  for (const el of root.querySelectorAll("script[src],img[src]")) {
    const tag = tagFromUrl(el.getAttribute("src") ?? "");
    if (tag) found.add(tag);
  }
  if (found.size < 2) {
    for (const body of inlineScripts(html)) {
      if (FBQ_INIT.test(body) || body.includes("fbevents.js")) found.add("meta_pixel");
      if (GADS_ID.test(body)) found.add("google_ads");
    }
  }
  return (["google_ads", "meta_pixel"] as const).filter((t) => found.has(t));
}

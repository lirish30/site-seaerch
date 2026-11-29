import type { HTMLElement } from "node-html-parser";
import { AD_TAG_LABEL, type AdTag } from "../adTagTypes";

export type { AdTag };
export { AD_TAG_LABEL };

// An installed tag is not evidence of running ads, and GA4 (G-...) / Tag Manager (GTM-...) alone say nothing about ads: only these two families count.
export const MAX_SCRIPTS = 200;
export const MAX_SCRIPT_CHARS = 20_000;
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

const SCRIPT_OPEN = /<script(?=[\s>/]|$)/gi;
const SCRIPT_CLOSE = /<\/script/gi;
// The name must start at a separator so data-type= and x-type= are not mistaken for type=.
const TYPE_ATTR = /(?:^|[\s/])type\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
// Data, not code. Deliberately not text/plain: consent managers park real pixels there until the visitor opts in.
const DATA_TYPES = new Set(["application/ld+json", "application/json", "text/template"]);
const GTAG_CALL = /\bgtag(?:_report_conversion)?\s*\(/;

interface InlineScript { body: string; data: boolean }

// The main parse (script:false) discards script text, so inline code is read from the raw html: one linear pass, bounded in count and length.
// Case-insensitive regexes run on the original string (toLowerCase() can change its length and misalign every later index), and scripts that
// sit inside <!-- comments --> are skipped.
function inlineScripts(html: string): InlineScript[] {
  const out: InlineScript[] = [];
  let pos = 0, comment = html.indexOf("<!--"), m: RegExpExecArray | null = null;
  while (out.length < MAX_SCRIPTS) {
    // Keep the script match across skipped comments: re-searching from pos for every comment rescans the rest of the page each time.
    if (!m || m.index < pos) {
      SCRIPT_OPEN.lastIndex = pos;
      m = SCRIPT_OPEN.exec(html);
      if (!m) break;
    }
    if (comment >= 0 && comment < pos) comment = html.indexOf("<!--", pos);
    if (comment >= 0 && comment < m.index) {
      // Search from comment + 2 so the empty comments <!--> and <!---> count as closed.
      const end = html.indexOf("-->", comment + 2);
      if (end < 0) break;
      pos = end + 3;
      continue;
    }
    const open = html.indexOf(">", m.index + 7);
    if (open < 0) break;
    const t = TYPE_ATTR.exec(html.slice(m.index + 7, open));
    const type = (t?.[1] ?? t?.[2] ?? t?.[3] ?? "").split(";")[0].trim().toLowerCase();
    SCRIPT_CLOSE.lastIndex = open + 1;
    const c = SCRIPT_CLOSE.exec(html);
    const end = c ? c.index : html.length;
    out.push({ body: html.slice(open + 1, Math.min(end, open + 1 + MAX_SCRIPT_CHARS)), data: DATA_TYPES.has(type) });
    if (!c) break;
    pos = c.index;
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
    for (const { body, data } of inlineScripts(html)) {
      if (data) continue;
      if (FBQ_INIT.test(body) || body.includes("fbevents.js")) found.add("meta_pixel");
      // A quoted AW-123 alone also matches product SKUs and data blobs: it only counts next to a gtag call.
      if (GADS_ID.test(body) && GTAG_CALL.test(body)) found.add("google_ads");
    }
  }
  return (["google_ads", "meta_pixel"] as const).filter((t) => found.has(t));
}

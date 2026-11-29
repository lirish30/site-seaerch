import { AD_TAG_LABEL, type AdTag } from "../worker/adTagTypes";
import { isSocialOnlyHost } from "../worker/socialHosts";
import { safeHttpUrl } from "./links";
import type { Business } from "./types";

// Public ad-library search pages. If a site changes its URL shape, fix it here.
const GOOGLE_ADS_BASE = "https://adstransparency.google.com/";
const GOOGLE_PARAMS = { region: "US" };
const META_ADS_BASE = "https://www.facebook.com/ads/library/";
const META_PARAMS = { active_status: "active", ad_type: "all", country: "US", search_type: "keyword_unordered" };
const META_QUERY_PARAM = "q";
const GOOGLE_DOMAIN_PARAM = "domain";

/** Shown wherever ad tags are shown: a tag is installed code, not proof of what is live. */
export const AD_TAG_NOTE = "Tags on the site. Doesn't prove ads are running now.";

function searchUrl(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

/** Ad-library searches for a lead: Google by bare domain (null without a usable website, or when the website is a social/listing page whose domain says nothing about the business), Meta by business name. */
export function adLibraryLinks(b: Pick<Business, "name" | "website_url">): { google: string | null; meta: string } {
  const safe = safeHttpUrl(b.website_url);
  const host = safe ? new URL(safe).hostname.toLowerCase().replace(/^www\./, "") : null;
  const domain = host && !isSocialOnlyHost(host) ? host : null;
  return {
    google: domain ? searchUrl(GOOGLE_ADS_BASE, { ...GOOGLE_PARAMS, [GOOGLE_DOMAIN_PARAM]: domain }) : null,
    meta: searchUrl(META_ADS_BASE, { ...META_PARAMS, [META_QUERY_PARAM]: b.name }),
  };
}

/** Visible text for the ad tags found on a site; null when the site wasn't checked or has none. */
export function adTagSummary(tags: AdTag[] | null): string | null {
  if (!tags || tags.length === 0) return null;
  return tags.map((t) => AD_TAG_LABEL[t]).join(", ");
}

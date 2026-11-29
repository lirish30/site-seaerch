// Shared by the crawler and the client, so it must stay dependency-free (no node-html-parser).
export type AdTag = "google_ads" | "meta_pixel";

export const AD_TAG_LABEL: Record<AdTag, string> = { google_ads: "Google Ads", meta_pixel: "Meta Pixel" };

import { env } from "cloudflare:test";
import { createSearch } from "../../src/worker/db/searches";
import { upsertBusiness } from "../../src/worker/db/businesses";
import { insertAudit } from "../../src/worker/db/audits";
import type { Offer, PageKind } from "../../src/worker/types";
import type { BusinessModel, Evidence, PageCapture, PageSnapshot, RankedItem, Recommendation } from "../../src/worker/cro/types";

export async function seedBusiness(o: { websiteUrl?: string | null; name?: string } = {}) {
  const s = await createSearch(env.DB, { location: "Boise", businessType: "plumber", radiusKm: 10, maxResults: 5 });
  return upsertBusiness(env.DB, { placeId: crypto.randomUUID(), name: o.name ?? "Ace Plumbing", category: "Plumber",
    address: "12 Main St, Boise, ID 83702", phone: "(208) 555-1234",
    websiteUrl: o.websiteUrl === undefined ? "https://ace.com" : o.websiteUrl, mapsUrl: null, rating: 4.6, reviewCount: 38 }, s.id);
}

export const box = (x = 0, y = 0, w = 120, h = 40) => ({ x, y, w, h });

export function snapshot(o: Partial<PageSnapshot> = {}): PageSnapshot {
  return {
    url: "https://ace.com/", title: "Ace Plumbing", viewport: { w: 1440, h: 900 },
    h1: ["Welcome to Our Website"], heroText: "Welcome to Our Website. Quality service at competitive prices.",
    ctas: [], nav: [], stickyHeader: false, telLinks: [], headerPhoneText: null, mailtoCount: 0,
    forms: [], trust: { reviewWidget: null, testimonialCount: 0, attributedTestimonials: 0, badgeCount: 0, guaranteeText: null, yearsText: null },
    scripts: [], globals: [], overflowX: false, smallTextPct: 0,
    text: "Welcome to Our Website Quality service at competitive prices. We are a family business. Call (208) 555-1234. 12 Main St, Boise",
    ...o,
  };
}

/** A page as the browser would hand it back (the four screenshots are tiny stand-ins). */
export const capture = (url: string, o: Partial<PageCapture> = {}): PageCapture => ({
  ok: true, finalUrl: url, desktop: snapshot({ url }), mobile: snapshot({ url, viewport: { w: 390, h: 844 } }),
  desktopJpeg: new Uint8Array([1]), mobileJpeg: new Uint8Array([2]), desktopTopJpeg: new Uint8Array([3]), mobileTopJpeg: new Uint8Array([4]),
  axe: null, consoleErrors: [], failedRequests: [], requestHosts: [], flow: null, ...o,
});

export const model = (o: Partial<BusinessModel> = {}): BusinessModel => ({
  model: "lead_gen_phone", secondary_model: null, primary_conversion: "Quote request or phone call",
  micro_conversions: ["Tap to call", "Start quote form"], customer_jobs: ["Fix a burst pipe today"],
  deal_value_band: { low: 300, high: 1500, rationale: "Repair work", evidence_ids: [] },
  sales_cycle: { label: "Same day to 1 week", rationale: "Urgent repairs" },
  traffic_tier: "low", confidence: "medium", ...o,
});

export const ev = (id: string, o: Partial<Evidence> = {}): Evidence => ({
  id, page: "https://ace.com/", pageKind: "home", family: "cta", fact: `fact ${id}`, ...o,
});

export const rec = (o: Partial<Recommendation> = {}): Recommendation => ({
  title: "Add a quote button to the header", observation: "The header has no button", change: "Add a 'Get a Quote' button",
  why: "Visitors look top-right for the next step", area: "header_nav", mode: "fix", impact: "high", effort: "low",
  evidence_ids: ["E1"], catalog_id: "header_cta", we_can_do_it: "Quick fix: I'll add it", ...o,
});

export const ranked = (o: Partial<RankedItem> = {}): RankedItem => ({ ...rec(o), rank: 1, horizon: 30, pxl_score: 4, ...o });

export function seedLeadAudit(businessId: string, siteLinks: Partial<Record<PageKind, string>> = {}, offer: Offer = "seo_basics") {
  return insertAudit(env.DB, { business_id: businessId, site_status: "ok", partial: false, pagespeed_mobile: 60, lcp_ms: null, cls: null, mobile_friendly: true,
    https: true, has_title: true, has_meta_description: true, has_contact_form: true, copyright_year: null, latest_content_date: null, broken_link_count: 0,
    score: 40, offer, findings: [{ code: "no_https", category: "technical", severity: "critical", points: 15, evidence: "Not secure", recommendation: "Add HTTPS", source: "rule" }],
    raw_r2_key: null, health_score: 60, niche: "trades", category_scores: {}, ai_review: null, screenshots: { desktop: null, mobile: null }, site_links: siteLinks,
    ad_tags: null, platform: null, seo_score: null, accessibility_score: null, mail_warning: null });
}

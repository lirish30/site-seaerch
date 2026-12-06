import { env } from "cloudflare:test";
import { describe, it, expect } from "vitest";
import { createSearch, getSearch, incrementProcessed } from "../src/worker/db/searches";
import { upsertBusiness, updateLead, listBusinessesForSearch } from "../src/worker/db/businesses";
import { insertAudit, latestAudit } from "../src/worker/db/audits";
import { replaceContacts, listContacts } from "../src/worker/db/contacts";
import { getSettings, saveSettings } from "../src/worker/db/settings";
import { recordUsage, monthUsage } from "../src/worker/db/usage";
import type { Listing } from "../src/worker/types";

const listing = (o: Partial<Listing> = {}): Listing => ({
  placeId: "p1", name: "Ace Plumbing", category: "Plumber", address: "1 Main St", phone: "555",
  websiteUrl: "https://aceplumbing.com/", mapsUrl: null, rating: 4.5, reviewCount: 10, ...o,
});

describe("db", () => {
  it("creates a search and increments progress", async () => {
    const s = await createSearch(env.DB, { location: "Boise, ID", businessType: "plumber", radiusKm: 15, maxResults: 50 });
    await incrementProcessed(env.DB, s.id);
    expect((await getSearch(env.DB, s.id))!.processed_count).toBe(1);
  });

  it("createSearch defaults new_only to 0 and round-trips newOnly", async () => {
    const i = { location: "Boise, ID", businessType: "plumber", radiusKm: 15, maxResults: 50 };
    expect((await createSearch(env.DB, i)).new_only).toBe(0);
    expect((await createSearch(env.DB, i, { newOnly: false })).new_only).toBe(0);
    const s = await createSearch(env.DB, i, { newOnly: true });
    expect(s.new_only).toBe(1);
    expect((await getSearch(env.DB, s.id))!.new_only).toBe(1);
  });

  it("dedupes businesses by place_id and links to both searches", async () => {
    const s1 = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const s2 = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const a = await upsertBusiness(env.DB, listing(), s1.id);
    const b = await upsertBusiness(env.DB, listing(), s2.id);
    expect(b.id).toBe(a.id);
    expect(await listBusinessesForSearch(env.DB, s2.id, { hideSkipped: false })).toHaveLength(1);
  });

  it("dedupes by website domain when place_id is missing, ignoring www and path", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const a = await upsertBusiness(env.DB, listing({ placeId: null, websiteUrl: "http://www.dom-x.com/home" }), s.id);
    const b = await upsertBusiness(env.DB, listing({ placeId: null, websiteUrl: "https://dom-x.com" }), s.id);
    expect(b.id).toBe(a.id);
  });

  it("never merges listings with different place_ids that share a social/platform host", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const a = await upsertBusiness(env.DB, listing({ placeId: "fb-1", name: "Joe's", websiteUrl: "https://facebook.com/joes" }), s.id);
    const b = await upsertBusiness(env.DB, listing({ placeId: "fb-2", name: "Ann's", websiteUrl: "https://www.facebook.com/anns" }), s.id);
    expect(b.id).not.toBe(a.id);
    expect(b.name).toBe("Ann's");
    expect(a.domain).toBeNull();
    expect(b.domain).toBeNull();
  });

  it("does not store or match a domain for social hosts even without place_id", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const a = await upsertBusiness(env.DB, listing({ placeId: null, name: "Y1", websiteUrl: "https://yelp.com/biz/y1" }), s.id);
    const b = await upsertBusiness(env.DB, listing({ placeId: null, name: "Y2", websiteUrl: "https://yelp.com/biz/y2" }), s.id);
    expect(b.id).not.toBe(a.id);
    expect(a.domain).toBeNull();
  });

  it("keeps two listings with different place_ids but the same real domain separate", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const a = await upsertBusiness(env.DB, listing({ placeId: "chain-1", name: "Chain East", websiteUrl: "https://chain-co.com" }), s.id);
    const b = await upsertBusiness(env.DB, listing({ placeId: "chain-2", name: "Chain West", websiteUrl: "https://chain-co.com/west" }), s.id);
    expect(b.id).not.toBe(a.id);
    expect(a.name).toBe("Chain East");
  });

  it("a listing with a place_id merges into a domain match that has no place_id", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const a = await upsertBusiness(env.DB, listing({ placeId: null, websiteUrl: "https://dom-np.com" }), s.id);
    const b = await upsertBusiness(env.DB, listing({ placeId: "p-np", websiteUrl: "https://dom-np.com" }), s.id);
    expect(b.id).toBe(a.id);
    expect(b.place_id).toBe("p-np");
  });

  // Bright Data ids look like "0x54aeff4c:0x23720b81"; Google Places ids look like "ChIJ...". The same business has one of each,
  // so a lead found via Bright Data must not come back as a duplicate (and be contacted twice) once Places serves the search.
  it("merges a Places id into a business first stored with a Bright Data id when the domain matches", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const a = await upsertBusiness(env.DB, listing({ placeId: "0x54aeff4cb0b24461:0x23720b81e2bed658", websiteUrl: "https://xprov.com" }), s.id);
    const b = await upsertBusiness(env.DB, listing({ placeId: "ChIJ-xprov", websiteUrl: "https://xprov.com" }), s.id);
    expect(b.id).toBe(a.id);
    expect(b.place_id).toBe("0x54aeff4cb0b24461:0x23720b81e2bed658"); // keeps the original id
    expect((await upsertBusiness(env.DB, listing({ placeId: "ChIJ-xprov", websiteUrl: "https://xprov.com" }), s.id)).id).toBe(a.id);
  });

  it("still keeps two Places ids on one domain separate, and two Bright Data ids too", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const p1 = await upsertBusiness(env.DB, listing({ placeId: "ChIJ-b1", websiteUrl: "https://xchain.com" }), s.id);
    const p2 = await upsertBusiness(env.DB, listing({ placeId: "ChIJ-b2", websiteUrl: "https://xchain.com" }), s.id);
    expect(p2.id).not.toBe(p1.id);
    const d1 = await upsertBusiness(env.DB, listing({ placeId: "0x1:0x1", websiteUrl: "https://xchain2.com" }), s.id);
    const d2 = await upsertBusiness(env.DB, listing({ placeId: "0x2:0x2", websiteUrl: "https://xchain2.com" }), s.id);
    expect(d2.id).not.toBe(d1.id);
  });

  it("re-upsert does not reset lead status; skip hides from search list", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const a = await upsertBusiness(env.DB, listing({ placeId: "p-skip" }), s.id);
    await updateLead(env.DB, a.id, { leadStatus: "skip" });
    const again = await upsertBusiness(env.DB, listing({ placeId: "p-skip" }), s.id);
    expect(again.lead_status).toBe("skip");
    expect(await listBusinessesForSearch(env.DB, s.id, { hideSkipped: true })).toHaveLength(0);
  });

  it("marks contacted_at when status becomes contacted", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const a = await upsertBusiness(env.DB, listing({ placeId: "p-c" }), s.id);
    const u = await updateLead(env.DB, a.id, { leadStatus: "contacted" });
    expect(u.contacted_at).not.toBeNull();
  });

  it("stores audits with findings JSON and returns latest", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const b = await upsertBusiness(env.DB, listing({ placeId: "p-a" }), s.id);
    await insertAudit(env.DB, {
      business_id: b.id, site_status: "ok", partial: false, pagespeed_mobile: 40, lcp_ms: 5000, cls: 0.1,
      mobile_friendly: true, https: true, has_title: true, has_meta_description: false, has_contact_form: true,
      copyright_year: 2019, latest_content_date: null, broken_link_count: 0, ad_tags: null, platform: "wix", seo_score: 55, accessibility_score: 0, score: 41, offer: "performance",
      // v1-shaped finding, as stored by audits written before audit v2.
      findings: [{ code: "slow_mobile", group: "speed", severity: "high", points: 25, evidence: "x" } as any], raw_r2_key: null, mail_warning: "No mail records",
      health_score: null, niche: null, category_scores: {}, ai_review: null, screenshots: { desktop: null, mobile: null }, site_links: {},
    });
    const a = await latestAudit(env.DB, b.id);
    expect(a!.findings[0].code).toBe("slow_mobile");
    expect(a!.findings[0]).toMatchObject({ category: "speed", severity: "critical", source: "rule" });
    expect(a!.partial).toBe(false);
    expect(a!.platform).toBe("wix");
    expect(a!.seo_score).toBe(55);
    expect(a!.accessibility_score).toBe(0);
    expect(a!.mail_warning).toBe("No mail records");
  });

  it("stores a null platform", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const b = await upsertBusiness(env.DB, listing({ placeId: "p-np" }), s.id);
    await insertAudit(env.DB, {
      business_id: b.id, site_status: "no_website", partial: false, pagespeed_mobile: null, lcp_ms: null, cls: null,
      mobile_friendly: null, https: null, has_title: null, has_meta_description: null, has_contact_form: null,
      copyright_year: null, latest_content_date: null, broken_link_count: null, ad_tags: null, platform: null, seo_score: null, accessibility_score: null, score: 100, offer: "new_site",
      findings: [], raw_r2_key: null, mail_warning: null, health_score: null, niche: null, category_scores: {}, ai_review: null, screenshots: { desktop: null, mobile: null }, site_links: {},
    });
    const a = (await latestAudit(env.DB, b.id))!;
    expect(a.platform).toBeNull();
    expect(a.mail_warning).toBeNull();
    expect([a.seo_score, a.accessibility_score]).toEqual([null, null]);
  });

  it("stores ad tags as JSON: a list round-trips, an empty list stays [] and not null, and an uncrawled site is null", async () => {
    const s = await createSearch(env.DB, { location: "A", businessType: "b", radiusKm: 1, maxResults: 5 });
    const base = {
      site_status: "ok" as const, partial: false, pagespeed_mobile: null, lcp_ms: null, cls: null, mobile_friendly: null, https: null, has_title: null,
      has_meta_description: null, has_contact_form: null, copyright_year: null, latest_content_date: null, broken_link_count: null, platform: null,
      seo_score: null, accessibility_score: null, score: 10, offer: "new_site" as const, findings: [], raw_r2_key: null, mail_warning: null,
      health_score: null, niche: null, category_scores: {}, ai_review: null, screenshots: { desktop: null, mobile: null }, site_links: {},
    };
    for (const [id, tags, raw] of [["p-at1", ["google_ads", "meta_pixel"], '["google_ads","meta_pixel"]'], ["p-at2", [], "[]"], ["p-at3", null, null]] as const) {
      const b = await upsertBusiness(env.DB, listing({ placeId: id }), s.id);
      await insertAudit(env.DB, { ...base, business_id: b.id, ad_tags: tags as any });
      expect((await latestAudit(env.DB, b.id))!.ad_tags).toEqual(tags);
      expect((await env.DB.prepare(`SELECT ad_tags FROM audits WHERE business_id = ?`).bind(b.id).first<{ ad_tags: string | null }>())!.ad_tags).toBe(raw);
    }
  });

  it("replaces contacts", async () => {
    await replaceContacts(env.DB, "biz1", [{ type: "email", value: "a@b.com", source_url: null, person_name: null, role: null, confidence: 0.9 }]);
    await replaceContacts(env.DB, "biz1", [{ type: "phone", value: "555", source_url: null, person_name: null, role: null, confidence: 0.5 }]);
    const c = await listContacts(env.DB, "biz1");
    expect(c.map((x) => x.type)).toEqual(["phone"]);
  });

  it("saves settings and sums usage per month", async () => {
    await saveSettings(env.DB, { your_name: "Logan" });
    expect((await getSettings(env.DB)).your_name).toBe("Logan");
    await recordUsage(env.DB, "claude", 1, 0.01);
    await recordUsage(env.DB, "claude", 2, 0.02);
    const month = new Date().toISOString().slice(0, 7);
    const rows = await monthUsage(env.DB, month);
    expect(rows.find((r) => r.service === "claude")!.units).toBe(3);
  });
});

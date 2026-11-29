import { describe, it, expect } from "vitest";
import { adLibraryLinks, adTagSummary, AD_TAG_NOTE } from "../src/client/adLinks";

describe("adLibraryLinks", () => {
  it("google link searches by bare domain", () => {
    const { google } = adLibraryLinks({ name: "Acme Plumbing", website_url: "https://www.acme-plumbing.com/contact" });
    const url = new URL(google!);
    expect(url.origin).toBe("https://adstransparency.google.com");
    expect(url.searchParams.get("domain")).toBe("acme-plumbing.com");
    expect(url.searchParams.get("region")).toBe("US");
    expect(google).not.toContain("www.");
    expect(google).not.toContain("contact");
  });

  it("google link is null with no website or an unusable url", () => {
    for (const website_url of [null, "", "not a url"]) {
      expect(adLibraryLinks({ name: "Acme", website_url }).google).toBeNull();
    }
  });

  it("google link is null when the website is a social or listing page, but meta still links", () => {
    for (const website_url of ["https://www.facebook.com/acmeplumbing", "https://instagram.com/acme", "https://acme.business.site", "https://sites.google.com/view/acme"]) {
      const l = adLibraryLinks({ name: "Acme", website_url });
      expect(l.google, website_url).toBeNull();
      expect(new URL(l.meta).searchParams.get("q")).toBe("Acme");
    }
    expect(adLibraryLinks({ name: "Acme", website_url: "https://acme-plumbing.com" }).google).not.toBeNull();
  });

  it("meta link searches by business name", () => {
    const { meta } = adLibraryLinks({ name: "Acme Plumbing", website_url: null });
    const url = new URL(meta);
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/ads/library/");
    expect(url.searchParams.get("q")).toBe("Acme Plumbing");
    expect(url.searchParams.get("country")).toBe("US");
    expect(url.searchParams.get("active_status")).toBe("active");
    expect(url.searchParams.get("ad_type")).toBe("all");
    expect(url.searchParams.get("search_type")).toBe("keyword_unordered");
  });

  it("meta link encodes awkward names", () => {
    const name = "Bob's A&B #1 Café";
    const { meta } = adLibraryLinks({ name, website_url: null });
    expect(new URL(meta).searchParams.get("q")).toBe(name);
  });

  it("meta link still works with no website", () => {
    expect(adLibraryLinks({ name: "Acme", website_url: null }).meta).not.toBe("");
  });
});

describe("adTagSummary", () => {
  it("is null when the site was not checked or has no tags", () => {
    expect(adTagSummary(null)).toBeNull();
    expect(adTagSummary([])).toBeNull();
  });

  it("joins tag labels in the order given", () => {
    expect(adTagSummary(["meta_pixel"])).toBe("Meta Pixel");
    expect(adTagSummary(["google_ads", "meta_pixel"])).toBe("Google Ads, Meta Pixel");
    expect(adTagSummary(["meta_pixel", "google_ads"])).toBe("Meta Pixel, Google Ads");
  });
});

describe("AD_TAG_NOTE", () => {
  it("is the single shared sentence", () => {
    expect(AD_TAG_NOTE).toBe("Tags on the site. Doesn't prove ads are running now.");
  });
});

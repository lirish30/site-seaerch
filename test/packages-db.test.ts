import { env } from "cloudflare:test";
import { describe, it, expect } from "vitest";
import { CURRENCY, refuseCurrency } from "../src/worker/sales/currency";
import { PackageInputError, getPackage, listCurrentPackages, publishStandardPrice, savePackage, snapshotOf } from "../src/worker/db/packages";

describe("package catalog", () => {
  it("the Siteline plan is the only package on sale", async () => {
    const rows = await listCurrentPackages(env.DB);
    expect(rows.filter((p) => p.active && p.publicOffer).map((p) => p.key)).toEqual(["siteline_plan"]);
    expect(rows[0]).toMatchObject({ key: "siteline_plan", version: 1, kind: "monthly", priceCents: 12900, setupCents: 0, termMonths: null, founding: true, wordpressOnly: false, fromPrice: false });
    expect(rows[0].includes.join(" ")).toMatch(/one roadmap step/i);
  });
  it("old packages are hidden by a new version, never deleted or changed", async () => {
    expect(await getPackage(env.DB, "quick_fix", 1)).toMatchObject({ priceCents: 79700, active: true, publicOffer: true });
    expect(await getPackage(env.DB, "quick_fix")).toMatchObject({ version: 2, priceCents: 79700, active: false, publicOffer: false, founding: false });
  });
  it("the founding price cannot be edited; other fields can", async () => {
    await expect(savePackage(env.DB, "siteline_plan", { priceCents: 19900 })).rejects.toBeInstanceOf(PackageInputError);
    expect(await savePackage(env.DB, "siteline_plan", { summary: "New words" })).toMatchObject({ version: 2, priceCents: 12900, founding: true });
  });
  it("publishStandardPrice publishes $199 once", async () => {
    const p = await publishStandardPrice(env.DB);
    expect(p).toMatchObject({ key: "siteline_plan", priceCents: 19900, founding: false });
    expect((await publishStandardPrice(env.DB)).version).toBe(p.version);
    expect((await getPackage(env.DB, "siteline_plan", 1))!.priceCents).toBe(12900);
  });

  it("no seeded summary or inclusion carries a price: prices come from the price columns only", async () => {
    const rows = (await env.DB.prepare(`SELECT key, summary, includes FROM packages WHERE version = 1`).all<{ key: string; summary: string; includes: string }>()).results;
    expect(rows).toHaveLength(13);
    for (const r of rows) {
      const texts = [r.summary, ...(JSON.parse(r.includes) as string[])];
      expect(refuseCurrency(texts, new Set()), r.key).toBeNull();
      for (const t of texts) expect(t, `${r.key}: ${t}`).not.toMatch(CURRENCY);
    }
    expect(rows.find((r) => r.key === "care")!.summary).toBe("Keeps the site updated, backed up and watched.");
  });

  it("savePackage inserts the next version and listCurrentPackages returns it", async () => {
    const saved = await savePackage(env.DB, "quick_fix", { priceCents: 89700, summary: "Top audit problems, fixed." });
    expect(saved).toMatchObject({ key: "quick_fix", version: 3, priceCents: 89700, summary: "Top audit problems, fixed." });
    const current = (await listCurrentPackages(env.DB)).find((p) => p.key === "quick_fix")!;
    expect(current.version).toBe(3);
    expect(current.priceCents).toBe(89700);
    expect(current.name).toBe("Quick Fix");
    const rows = await env.DB.prepare(`SELECT version FROM packages WHERE key = 'quick_fix' ORDER BY version`).all<{ version: number }>();
    expect(rows.results.map((r) => r.version)).toEqual([1, 2, 3]);
  });

  it("getPackage with an old version still returns the old price", async () => {
    await savePackage(env.DB, "care", { priceCents: 13900 });
    expect((await getPackage(env.DB, "care", 1))?.priceCents).toBe(12900);
    expect((await getPackage(env.DB, "care"))?.priceCents).toBe(13900);
    expect(await getPackage(env.DB, "care", 99)).toBeNull();
    const snap = snapshotOf((await getPackage(env.DB, "care", 1))!);
    expect(snap).toEqual({ key: "care", version: 1, name: "Care", kind: "monthly", priceCents: 12900, setupCents: 0, termMonths: null, fromPrice: false });
  });

  it("savePackage rejects a negative or non-integer price", async () => {
    await expect(savePackage(env.DB, "care_plus", { priceCents: -1 })).rejects.toBeInstanceOf(PackageInputError);
    await expect(savePackage(env.DB, "care_plus", { priceCents: 249.5 })).rejects.toBeInstanceOf(PackageInputError);
    await expect(savePackage(env.DB, "care_plus", { setupCents: -5 })).rejects.toBeInstanceOf(PackageInputError);
    await expect(savePackage(env.DB, "care_plus", { termMonths: 0 })).rejects.toBeInstanceOf(PackageInputError);
    const v = await env.DB.prepare(`SELECT COUNT(*) AS n FROM packages WHERE key = 'care_plus'`).first<{ n: number }>();
    expect(v?.n).toBe(2);
  });
});

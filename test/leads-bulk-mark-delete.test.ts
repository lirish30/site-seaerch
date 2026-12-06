import { env, SELF } from "cloudflare:test";
import { describe, it, expect, beforeAll } from "vitest";
import { createSearch } from "../src/worker/db/searches";
import { upsertBusiness, getBusiness } from "../src/worker/db/businesses";
import { leadSuppression } from "../src/worker/db/suppression";
import { listActivity } from "../src/worker/db/activity";

let cookie = "";
const api = (path: string, init: RequestInit = {}) =>
  SELF.fetch(`https://x${path}`, { ...init, headers: { cookie, "content-type": "application/json", ...(init.headers ?? {}) } });
const post = (path: string, body: unknown) => api(path, { method: "POST", body: JSON.stringify(body) });

beforeAll(async () => {
  const r = await SELF.fetch("https://x/api/login", { method: "POST", body: JSON.stringify({ password: "test-pass" }), headers: { "content-type": "application/json" } });
  cookie = r.headers.get("set-cookie")!.split(";")[0];
});

let searchId = "";
async function lead(name: string, o: { site?: string | null; starred?: boolean } = {}) {
  if (!searchId) searchId = (await createSearch(env.DB, { location: "Boise", businessType: "gym", radiusKm: 10, maxResults: 5 })).id;
  const b = await upsertBusiness(env.DB, { placeId: crypto.randomUUID(), name, category: null, address: null, phone: null, websiteUrl: o.site ?? null, mapsUrl: null, rating: null, reviewCount: null }, searchId);
  if (o.starred) await env.DB.prepare(`UPDATE businesses SET starred_at = ? WHERE id = ?`).bind("2026-01-01T00:00:00.000Z", b.id).run();
  return b.id;
}

describe("POST /api/leads/bulk/suppress (Mark as)", () => {
  it("marks every lead, logs one suppressed activity row each, and the suppression list now matches them", async () => {
    const a = await lead("A", { site: "https://alpha-gym-test.com" }), b = await lead("B", { site: "https://beta-gym-test.com" });
    const r = await post("/api/leads/bulk/suppress", { ids: [a, b], reason: "competitor" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ updated: 2, skipped: 0 });
    for (const id of [a, b]) {
      expect((await leadSuppression(env.DB, (await getBusiness(env.DB, id))!))?.reason).toBe("competitor");
      expect((await listActivity(env.DB, id)).filter((x) => x.kind === "suppressed")).toHaveLength(1);
    }
  });
  it("leaves alone a lead already marked, one with no website or place ID to match, and an unknown id", async () => {
    const done = await lead("Done", { site: "https://done-gym-test.com" });
    await post("/api/leads/bulk/suppress", { ids: [done], reason: "client" });
    const noSite = await lead("NoSite");
    await env.DB.prepare(`UPDATE businesses SET place_id = NULL WHERE id = ?`).bind(noSite).run();
    const r = await post("/api/leads/bulk/suppress", { ids: [done, noSite, "nope"], reason: "competitor" });
    expect(await r.json()).toEqual({ updated: 0, skipped: 3 });
    // The first mark keeps its own reason.
    expect((await leadSuppression(env.DB, (await getBusiness(env.DB, done))!))?.reason).toBe("client");
  });
  it("rejects a bad reason, no ids and more than 200 ids", async () => {
    const a = await lead("A2", { site: "https://a2-gym-test.com" });
    expect((await post("/api/leads/bulk/suppress", { ids: [a], reason: "bogus" })).status).toBe(400);
    expect((await post("/api/leads/bulk/suppress", { ids: [], reason: "other" })).status).toBe(400);
    expect((await post("/api/leads/bulk/suppress", { ids: Array.from({ length: 201 }, (_, i) => `x${i}`), reason: "other" })).status).toBe(400);
  });
});

describe("POST /api/leads/bulk/delete", () => {
  it("deletes the leads and counts what it deleted", async () => {
    const a = await lead("Del A"), b = await lead("Del B");
    const r = await post("/api/leads/bulk/delete", { ids: [a, b] });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ deleted: 2, skipped: 0, keptStarred: 0, keptRecords: 0 });
    expect(await getBusiness(env.DB, a)).toBeNull();
    expect(await getBusiness(env.DB, b)).toBeNull();
  });
  it("keeps starred leads and counts unknown ids as skipped", async () => {
    const star = await lead("Starred", { starred: true }), plain = await lead("Plain");
    const r = await post("/api/leads/bulk/delete", { ids: [star, plain, "nope"] });
    expect(await r.json()).toEqual({ deleted: 1, skipped: 2, keptStarred: 1, keptRecords: 0 });
    expect(await getBusiness(env.DB, star)).not.toBeNull();
    expect(await getBusiness(env.DB, plain)).toBeNull();
  });
  it("rejects no ids and more than 200 ids", async () => {
    expect((await post("/api/leads/bulk/delete", { ids: [] })).status).toBe(400);
    expect((await post("/api/leads/bulk/delete", { ids: Array.from({ length: 201 }, (_, i) => `x${i}`) })).status).toBe(400);
  });
});

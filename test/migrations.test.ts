import { describe, it, expect } from "vitest";
import { env } from "cloudflare:workers";
describe("migrations", () => {
  it("audits.ad_tags exists and an audit written without it reads back null", async () => {
    const cols = await env.DB.prepare(`PRAGMA table_info(audits)`).all<{ name: string }>();
    expect(cols.results.map((c) => c.name)).toContain("ad_tags");
    await env.DB.prepare(`INSERT INTO audits (id, business_id, created_at, site_status, score, offer, findings) VALUES ('mig-a', 'mig-b', '2026-01-01T00:00:00Z', 'ok', 1, 'new_site', '[]')`).run();
    expect((await env.DB.prepare(`SELECT ad_tags FROM audits WHERE id = 'mig-a'`).first<{ ad_tags: string | null }>())!.ad_tags).toBeNull();
  });

  it("numbers from 0023 on are unique", () => {
    const nums = env.TEST_MIGRATIONS.map((m) => m.name.slice(0, 4)).filter((n) => Number(n) >= 23);
    expect(new Set(nums).size).toBe(nums.length);
  });
});

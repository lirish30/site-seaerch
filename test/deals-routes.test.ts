import { SELF, env } from "cloudflare:test";
import { describe, it, expect, beforeAll } from "vitest";
import { seedBusiness } from "./fixtures/cro";
import { listActivity } from "../src/worker/db/activity";
import { createApproval } from "../src/worker/db/approvals";
import { createDraft } from "../src/worker/db/documents";
import { proposal, seedDeal } from "./fixtures/documents";

let cookie = "";
beforeAll(async () => {
  const r = await SELF.fetch("https://x/api/login", { method: "POST", body: JSON.stringify({ password: "test-pass" }), headers: { "content-type": "application/json" } });
  cookie = r.headers.get("set-cookie")!.split(";")[0];
});
const call = (method: string, path: string, body?: unknown, auth = true) =>
  SELF.fetch(`https://x${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { ...(auth ? { cookie } : {}), "content-type": "application/json" } });

describe("/api/deals", () => {
  it("requires sign-in", async () => {
    expect((await call("GET", "/api/deals", undefined, false)).status).toBe(401);
    expect((await call("POST", "/api/deals/x/move", { to: "lost", lostReason: "x" }, false)).status).toBe(401);
  });

  it("starts a deal from a lead, once, and logs it", async () => {
    const b = await seedBusiness();
    const res = await call("POST", `/api/leads/${b.id}/deal`, { skipCall: true });
    expect(res.status).toBe(201);
    const deal = await res.json<any>();
    expect(deal).toMatchObject({ businessId: b.id, stage: "discovery_done", source: "manual", skipCall: true });
    const again = await call("POST", `/api/leads/${b.id}/deal`, {});
    expect(again.status).toBe(200);
    expect((await again.json<any>()).id).toBe(deal.id);
    expect((await listActivity(env.DB, b.id)).filter((a) => a.kind === "deal_created")).toHaveLength(1);
    expect((await call("POST", "/api/leads/nope/deal", {})).status).toBe(404);
    expect((await call("POST", `/api/leads/${b.id}/deal`, { skipCall: "yes" })).status).toBe(400);
  });

  it("lists deals and reads one", async () => {
    const b = await seedBusiness({ name: "Birch Bakery" });
    const deal = await (await call("POST", `/api/leads/${b.id}/deal`, {})).json<any>();
    const list = await (await call("GET", "/api/deals")).json<any[]>();
    expect(list.find((d) => d.id === deal.id)).toMatchObject({ businessName: "Birch Bakery", stage: "booked" });
    expect(await (await call("GET", `/api/deals/${deal.id}`)).json()).toMatchObject({ id: deal.id, businessId: b.id });
  });

  it("moves a deal forward and logs it; lost needs a reason", async () => {
    const b = await seedBusiness();
    const deal = await (await call("POST", `/api/leads/${b.id}/deal`, {})).json<any>();
    const moved = await call("POST", `/api/deals/${deal.id}/move`, { to: "recommended" });
    expect(moved.status).toBe(200);
    expect(await moved.json()).toMatchObject({ stage: "recommended" });
    expect((await listActivity(env.DB, b.id)).find((a) => a.kind === "deal_moved")!.detail).toContain("recommended");
    expect((await call("POST", `/api/deals/${deal.id}/move`, { to: "lost" })).status).toBe(400);
    const lost = await call("POST", `/api/deals/${deal.id}/move`, { to: "lost", lostReason: "went with a cousin" });
    expect(lost.status).toBe(200);
    expect(await lost.json()).toMatchObject({ stage: "lost", lostReason: "went with a cousin" });
  });

  it("move to an invalid stage is a 409", async () => {
    const b = await seedBusiness();
    const deal = await (await call("POST", `/api/leads/${b.id}/deal`, {})).json<any>();
    await call("POST", `/api/deals/${deal.id}/move`, { to: "recommended" });
    expect((await call("POST", `/api/deals/${deal.id}/move`, { to: "booked" })).status).toBe(409);
    expect((await call("POST", `/api/deals/${deal.id}/move`, { to: "nonsense" })).status).toBe(400);
  });

  it("unknown deal is a 404", async () => {
    expect((await call("GET", "/api/deals/nope")).status).toBe(404);
    expect((await call("POST", "/api/deals/nope/move", { to: "recommended" })).status).toBe(404);
  });
});

describe("PUT /api/deals/:id/roadmap", () => {
  const startDeal = async () => (await (await call("POST", `/api/leads/${(await seedBusiness()).id}/deal`, {})).json<any>());

  it("requires sign-in and a known deal", async () => {
    expect((await call("PUT", "/api/deals/x/roadmap", { steps: ["a"] }, false)).status).toBe(401);
    expect((await call("PUT", "/api/deals/nope/roadmap", { steps: ["a"] })).status).toBe(404);
  });

  it("stores one to six trimmed steps and returns the deal", async () => {
    const deal = await startDeal();
    const res = await call("PUT", `/api/deals/${deal.id}/roadmap`, { steps: ["  Fix the phone number.  ", "Add a page.", "Ask for reviews."] });
    expect(res.status).toBe(200);
    expect((await res.json<any>()).roadmap).toEqual(["Fix the phone number.", "Add a page.", "Ask for reviews."]);
    expect((await (await call("GET", `/api/deals/${deal.id}`)).json<any>()).roadmap).toHaveLength(3);
  });

  it("seven steps, none, a blank one or an over-long one is a 400", async () => {
    const deal = await startDeal();
    const put = (steps: unknown) => call("PUT", `/api/deals/${deal.id}/roadmap`, { steps });
    expect((await put(Array.from({ length: 7 }, (_, i) => `Step ${i}`))).status).toBe(400);
    expect((await put([])).status).toBe(400);
    expect((await put(["ok", "   "])).status).toBe(400);
    expect((await put(["x".repeat(201)])).status).toBe(400);
  });

  it("withdraws a waiting send approval for the deal's draft (the draft holds the old roadmap), and leaves another deal's alone", async () => {
    const pendingSend = async () => {
      const s = await seedDeal();
      const draft = await createDraft(env.DB, { dealId: s.dealId, businessId: s.businessId, optionId: "b", content: proposal() });
      const a = await createApproval(env.DB, { kind: "proposal.send", title: "Send the proposal", preview: "x", payload: { documentId: draft.id }, record_type: "deal", record_id: s.dealId, drafted_by: "logan" });
      return { dealId: s.dealId, approvalId: a.id };
    };
    const status = async (id: string) => (await env.DB.prepare(`SELECT status, decision_note FROM approvals WHERE id = ?`).bind(id).first<{ status: string; decision_note: string | null }>())!;
    const mine = await pendingSend(), other = await pendingSend();
    expect((await call("PUT", `/api/deals/${mine.dealId}/roadmap`, { steps: ["Fix the phone number."] })).status).toBe(200);
    expect(await status(mine.approvalId)).toEqual({ status: "rejected", decision_note: "the roadmap was edited after the proposal was sent for approval" });
    expect((await status(other.approvalId)).status).toBe("pending");
  });

  it("a closed deal is a 409", async () => {
    const deal = await startDeal();
    await call("POST", `/api/deals/${deal.id}/move`, { to: "lost", lostReason: "went quiet" });
    expect((await call("PUT", `/api/deals/${deal.id}/roadmap`, { steps: ["a"] })).status).toBe(409);
  });
});

import { SELF, env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FoundingFullError, getDocument, markSent } from "../src/worker/db/documents";
import { saveRoadmap } from "../src/worker/db/deals";
import { getPackage, publishStandardPrice } from "../src/worker/db/packages";
import { listApprovals } from "../src/worker/db/approvals";
import { approve } from "../src/worker/approvals/decide";
import { canBulkApprove } from "../src/client/approvalsView";
import { createSendApproval } from "../src/worker/approvals/proposalSend";
import { afterSign } from "../src/worker/documents/public";
import { draftProposal, sendProblems } from "../src/worker/documents/service";
import { canonicalJson, sha256Hex } from "../src/worker/documents/hash";
import { newClientToken } from "../src/worker/documents/token";
import type { ProposalContent } from "../src/worker/documents/proposal";
import { setMailDeps } from "../src/worker/mail/deps";
import { FOUNDING_FULL_PROBLEM, foundingSpots } from "../src/worker/plan/founding";
import { proposePriceStep } from "../src/worker/plan/priceStep";
import { PLAN_KEY } from "../src/worker/plan/terms";
import type { Option } from "../src/worker/sales/options";
import { setPdfRendererForTests } from "../src/worker/documents/signed";
import { PLAN_ROADMAP, planProposal, providerSig, readyToSend, seedDeal, seedProposalDeal, stubPdfRenderer } from "./fixtures/documents";

const NOW = new Date("2026-12-01T17:00:00.000Z");
const FUTURE = "2099-01-01T00:00:00.000Z";
const PAST = "2026-11-01T00:00:00.000Z";
const PLAN_OPTIONS: Option[] = [{ id: "a", label: "Siteline plan", tagline: "One step a month.", items: [{ key: PLAN_KEY }], recommended: true }];

// Storage is shared by the tests in this file, and every count here is over all documents: each test starts with none, and the plan at $129.
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM roadmap_steps`), env.DB.prepare(`DELETE FROM document_signatures`), env.DB.prepare(`DELETE FROM document_views`), env.DB.prepare(`DELETE FROM documents`),
    env.DB.prepare(`DELETE FROM approvals`), env.DB.prepare(`DELETE FROM packages WHERE key = ? AND version > 1`).bind(PLAN_KEY),
  ]);
  await readyToSend();
});
afterEach(() => { setMailDeps(null); setPdfRendererForTests(null); });

/** A document stored as it is at the end of its life so far: founding unless told otherwise, on a new deal unless one is given. */
async function seedDoc(status: "draft" | "sent" | "viewed" | "signed" | "void" | "expired", o: {
  founding?: boolean | null; test?: boolean; expiresAt?: string; deal?: { dealId: string; businessId: string }; version?: number;
} = {}) {
  const deal = o.deal ?? (await seedDeal());
  const content = o.founding === null ? { ...planProposal(), plan: null } : planProposal({ founding: o.founding ?? true });
  const id = crypto.randomUUID();
  const sent = status !== "draft";
  await env.DB.prepare(
    `INSERT INTO documents (id, deal_id, business_id, version, status, test, option_id, content, token, sent_at, expires_at, signed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'a', ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, deal.dealId, deal.businessId, o.version ?? 1, status, o.test ? 1 : 0, JSON.stringify(content), sent ? newClientToken() : null,
    sent ? "2026-11-20T00:00:00.000Z" : null, sent ? (o.expiresAt ?? FUTURE) : null, status === "signed" ? "2026-11-21T00:00:00.000Z" : null,
    NOW.toISOString(), NOW.toISOString()).run();
  return { id, ...deal };
}
const seedMany = async (n: number, status: "signed" | "sent", o: { expiresAt?: string } = {}) => { for (let i = 0; i < n; i++) await seedDoc(status, o); };

/** Sends a draft through `markSent` with the founding guard, the way `sealProposal` does. */
async function sendFounding(id: string, content: ProposalContent) {
  const frozen = { ...content, header: { ...content.header, sentOn: NOW.toISOString(), expiresOn: FUTURE } };
  const hash = await sha256Hex(canonicalJson(frozen));
  return markSent(env.DB, id, {
    token: newClientToken(), content: frozen, contentSha256: hash, sentAt: NOW.toISOString(), expiresAt: FUTURE, approvalId: null, provider: providerSig(hash),
    foundingLimit: 10, now: NOW.toISOString(),
  });
}

/** A real plan deal (the Siteline plan option, a roadmap) and its draft proposal, built by the app. */
async function planDraft(name: string) {
  const s = await seedProposalDeal({ name, options: PLAN_OPTIONS });
  await saveRoadmap(env.DB, s.dealId, PLAN_ROADMAP);
  return draftProposal(env, s.dealId, { optionId: "a", edits: {} }, NOW);
}

describe("foundingSpots", () => {
  it("9 signed and 1 unexpired sent leave no spot; an expired sent one changes nothing", async () => {
    await seedMany(9, "signed");
    await seedDoc("sent");
    expect(await foundingSpots(env.DB, NOW)).toEqual({ total: 10, signed: 9, held: 1, left: 0 });
    await seedDoc("sent", { expiresAt: PAST });
    expect(await foundingSpots(env.DB, NOW)).toEqual({ total: 10, signed: 9, held: 1, left: 0 });
  });

  it("counts a viewed document as held, and not drafts, voids, expired ones, $199 plans or proposals made before the plan", async () => {
    await seedDoc("viewed");
    await seedDoc("draft");
    await seedDoc("void");
    await seedDoc("expired");
    await seedDoc("signed", { founding: false });
    await seedDoc("signed", { founding: null });
    expect(await foundingSpots(env.DB, NOW)).toEqual({ total: 10, signed: 0, held: 1, left: 9 });
  });

  it("does not count test documents, or a deal's second version twice", async () => {
    await seedDoc("signed", { test: true });
    await seedDoc("sent", { test: true });
    const first = await seedDoc("signed");
    await seedDoc("sent", { deal: first, version: 2 });
    const other = await seedDoc("expired");
    await seedDoc("sent", { deal: other, version: 2 });
    expect(await foundingSpots(env.DB, NOW)).toEqual({ total: 10, signed: 1, held: 1, left: 8 });
  });

  it("leaves out the excluded document", async () => {
    await seedMany(9, "signed");
    const held = await seedDoc("sent");
    expect((await foundingSpots(env.DB, NOW, { excludeDocumentId: held.id })).left).toBe(1);
  });
});

describe("the send gate", () => {
  it("the problem text is exact", () => {
    expect(FOUNDING_FULL_PROBLEM).toBe("All 10 founding spots are signed or held by sent proposals. Approve the $199 price in Approvals, edit the options so the deal takes the new price, then draft the proposal again.");
  });

  it("sendProblems refuses an 11th founding draft, and not the 10th", async () => {
    const draft = await planDraft("Eleventh Plumbing");
    expect(draft.content.plan?.founding).toBe(true);
    await seedMany(9, "signed");
    expect(await sendProblems(env, draft)).toEqual([]);
    await seedDoc("sent");
    expect(await sendProblems(env, draft)).toEqual([FOUNDING_FULL_PROBLEM]);
  });

  it("a $199 plan draft is never refused for spots", async () => {
    await publishStandardPrice(env.DB);
    const draft = await planDraft("Standard Plumbing");
    expect(draft.content.plan?.founding).toBe(false);
    await seedMany(10, "signed");
    await seedDoc("sent");
    expect(await sendProblems(env, draft)).not.toContain(FOUNDING_FULL_PROBLEM);
  });

  it("markSent with 9 signed and 1 held refuses another founding draft and leaves it a draft", async () => {
    await seedMany(9, "signed");
    await seedDoc("sent");
    const draft = await seedDoc("draft");
    const err = await sendFounding(draft.id, planProposal()).catch((e) => e);
    expect(err).toBeInstanceOf(FoundingFullError);
    expect(err.message).toBe(FOUNDING_FULL_PROBLEM);
    expect((await getDocument(env.DB, draft.id))!.status).toBe("draft");
  });

  it("markSent with 9 signed and none held sends it", async () => {
    await seedMany(9, "signed");
    await seedDoc("sent", { expiresAt: PAST });
    const draft = await seedDoc("draft");
    expect((await sendFounding(draft.id, planProposal())).status).toBe("sent");
  });

  it("two founding drafts sent at the same moment with one spot left: exactly one goes", async () => {
    await seedMany(9, "signed");
    const a = await seedDoc("draft"), b = await seedDoc("draft");
    const results = await Promise.allSettled([sendFounding(a.id, planProposal()), sendFounding(b.id, planProposal())]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toBeInstanceOf(FoundingFullError);
    const statuses = [(await getDocument(env.DB, a.id))!.status, (await getDocument(env.DB, b.id))!.status].sort();
    expect(statuses).toEqual(["draft", "sent"]);
  });

  it("Review Focus 1: two founding proposals approved at the same moment with one spot left", async () => {
    const first = await planDraft("First Plumbing"), second = await planDraft("Second Plumbing");
    await seedMany(9, "signed");
    const [a1, a2] = [await createSendApproval(env, first), await createSendApproval(env, second)];
    const results = await Promise.all([approve(env, a1.id), approve(env, a2.id)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const failed = results.find((r) => !r.ok) as { ok: false; error: string };
    expect(failed.error).toBe(FOUNDING_FULL_PROBLEM);
    const docs = [(await getDocument(env.DB, first.id))!, (await getDocument(env.DB, second.id))!];
    expect(docs.map((d) => d.status).sort()).toEqual(["draft", "sent"]);
    expect(await foundingSpots(env.DB, new Date())).toMatchObject({ signed: 9, held: 1, left: 0 });
    // The loser's approval is back to pending with the founding message on it.
    const pending = await listApprovals(env.DB, { status: "pending" });
    expect(pending.find((x) => x.kind === "proposal.send")?.error).toBe(FOUNDING_FULL_PROBLEM);
  });

  it("a test copy of a founding draft is not held back by the spots", async () => {
    await seedMany(10, "signed");
    const draft = await seedDoc("draft");
    const frozen = { ...planProposal(), header: { ...planProposal().header, sentOn: NOW.toISOString(), expiresOn: FUTURE } };
    const hash = await sha256Hex(canonicalJson(frozen));
    const sent = await markSent(env.DB, draft.id, {
      token: newClientToken(), content: frozen, contentSha256: hash, sentAt: NOW.toISOString(), expiresAt: FUTURE, approvalId: null, provider: providerSig(hash), test: true,
    });
    expect(sent).toMatchObject({ status: "sent", test: true });
  });
});

describe("the $199 price step", () => {
  const pricePending = async () => (await listApprovals(env.DB, { status: "pending" })).filter((a) => a.kind === "plan.price_step");

  it("is not proposed with 9 signed", async () => {
    await seedMany(9, "signed");
    await seedDoc("sent");
    expect(await proposePriceStep(env)).toBeNull();
    expect(await pricePending()).toEqual([]);
  });

  it("is proposed once the 10th signs, once", async () => {
    await seedMany(10, "signed");
    const a = await proposePriceStep(env);
    expect(a).toMatchObject({
      kind: "plan.price_step", status: "pending",
      title: "Publish the Siteline plan at $199 a month",
      preview: "All 10 founding spots are signed. Approving publishes the next version of the Siteline plan at $199 a month. Founding clients keep $129. New deals take $199 from now on. A $129 proposal still in draft cannot be sent.",
    });
    expect((await proposePriceStep(env))!.id).toBe(a!.id);
    const [x, y] = await Promise.all([proposePriceStep(env), proposePriceStep(env)]);
    expect([x!.id, y!.id]).toEqual([a!.id, a!.id]);
    expect(await pricePending()).toHaveLength(1);
    expect(canBulkApprove("plan.price_step")).toBe(false);
  });

  it("approving it publishes $199 as the next version; signed founding documents still read $129", async () => {
    await seedMany(9, "signed");
    const signed = await seedDoc("signed");
    const a = (await proposePriceStep(env))!;
    expect(await approve(env, a.id)).toEqual({ ok: true });
    expect(await getPackage(env.DB, PLAN_KEY)).toMatchObject({ priceCents: 19900, founding: false });
    const doc = (await getDocument(env.DB, signed.id))!;
    expect(doc.content.schedule.recurring[0].monthlyCents).toBe(12900);
    expect(doc.content.plan?.founding).toBe(true);
    // The plan is no longer founding, so nothing is proposed again.
    expect(await proposePriceStep(env)).toBeNull();
  });

  it("approving it when the price is already published (another run got there first) succeeds", async () => {
    await seedMany(10, "signed");
    const a = (await proposePriceStep(env))!;
    await publishStandardPrice(env.DB);
    expect(await approve(env, a.id)).toEqual({ ok: true });
    expect(await getPackage(env.DB, PLAN_KEY)).toMatchObject({ priceCents: 19900, founding: false });
  });

  it("is raised by the 10th signing", async () => {
    await seedMany(9, "signed");
    const tenth = await seedDoc("signed");
    stubPdfRenderer();
    await afterSign(env, (await getDocument(env.DB, tenth.id))!);
    expect(await pricePending()).toHaveLength(1);
  });
});

describe("GET /api/packages/founding", () => {
  it("returns the spots", async () => {
    const login = await SELF.fetch("https://x/api/login", { method: "POST", body: JSON.stringify({ password: "test-pass" }), headers: { "content-type": "application/json" } });
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    await seedMany(2, "signed");
    const res = await SELF.fetch("https://x/api/packages/founding", { headers: { cookie } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ total: 10, signed: 2, held: 0, left: 8 });
    expect((await SELF.fetch("https://x/api/packages/founding")).status).toBe(401);
  });
});

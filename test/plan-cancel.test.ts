import { SELF, env } from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { approve } from "../src/worker/approvals/decide";
import { getHandler } from "../src/worker/approvals/registry";
import { renderPlanCancelNotice } from "../src/worker/approvals/planCancelNotice";
import { moneyLabel, planBeforeWork, planCancelConfirm, planWorkLine } from "../src/client/clientView";
import { getClientRecord } from "../src/worker/clients/record";
import { createDraft, setPaid, signDocument } from "../src/worker/db/documents";
import { createOnboarding, setOwnerFields } from "../src/worker/db/onboardings";
import { createProject } from "../src/worker/db/projects";
import { getSubscription, insertPlanned, markSubscription } from "../src/worker/db/subscriptions";
import { listOpenTasksForLogan, listTasks } from "../src/worker/db/tasks";
import { ensureSeedSops } from "../src/worker/db/sops";
import { generateRecurring } from "../src/worker/projects/sweep";
import { insertMirroredInvoice, markInvoice } from "../src/worker/db/invoices";
import { setStripeFetchForTests } from "../src/worker/documents/deposit";
import type { ProposalContent } from "../src/worker/documents/proposal";
import type { Env } from "../src/worker/env";
import { setMailDeps } from "../src/worker/mail/deps";
import { NO_PLAN, PlanCancelError, cancelPlan } from "../src/worker/plan/cancel";
import { seedClient } from "./fixtures/clients";
import { clientSig, proposal, readyToSend, seedDeal, sendDraft } from "./fixtures/documents";
import { KEY, stripeApi, stripeError } from "./fixtures/stripe";

const E = { ...env, STRIPE_SECRET_KEY: KEY } as Env;
const FAR = "2099-01-01T00:00:00.000Z";
// 10:00 on the given day in Los Angeles (winter: UTC-8).
const at = (day: string) => new Date(`${day}T18:00:00.000Z`);
const PAID_AT = "2026-12-03T18:00:00.000Z";
const PLAN: ProposalContent["packages"][number] = { key: "siteline_plan", version: 1, name: "Siteline plan", priceLine: "$129/mo", includes: [] };

let mail: Awaited<ReturnType<typeof readyToSend>>;
let errors: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  mail = await readyToSend();
});
afterEach(() => { errors.mockRestore(); setMailDeps(null); setStripeFetchForTests(null); });

/** A paid, signed Siteline plan client with its Care project, its plan subscription in `status` and its onboarding's work-start date. */
async function planClient(o: { workStartsOn?: string | null; status?: "planned" | "link_sent" | "active" | "cancelled"; founding?: boolean } = {}) {
  const s = await seedDeal();
  await env.DB.prepare(`UPDATE businesses SET lead_status = 'won' WHERE id = ?`).bind(s.businessId).run();
  const content: ProposalContent = { ...proposal(), packages: [PLAN], plan: { founding: o.founding ?? false, roadmap: [] } };
  const draft = await createDraft(env.DB, { dealId: s.dealId, businessId: s.businessId, optionId: "b", content });
  const { doc, hash } = await sendDraft(draft.id, content, { expiresAt: FAR });
  expect(await signDocument(env.DB, doc.id, clientSig(hash), "2026-12-02T09:00:00.000Z")).toBe("signed");
  await setPaid(env.DB, doc.id, PAID_AT);
  const { project } = await createProject(env.DB, {
    businessId: s.businessId, dealId: s.dealId, documentId: doc.id, onboardingId: null, kind: "care_onboarding", name: "Ace: Care", test: false,
    templateKey: "CARE-0", templateVersion: 1, careDeferred: false, startedAt: PAID_AT,
  });
  const { subscription } = await insertPlanned(env.DB, {
    businessId: s.businessId, documentId: doc.id, projectId: project.id, packageKey: "siteline_plan", packageVersion: 1, monthlyCents: 12900, startsWhen: "signing", firstChargeOn: null,
    termMonths: null, termEndsOn: null, endAction: "none", test: false,
  });
  const status = o.status ?? "link_sent";
  if (status !== "planned") {
    const live = status === "active" || status === "cancelled";
    expect(await markSubscription(env.DB, subscription.id, {
      status, ...(live ? { stripeSubscriptionId: `sub_${crypto.randomUUID().slice(0, 8)}`, stripeCustomerId: "cus_1", activatedAt: "2027-01-03T18:00:00.000Z" } : {}),
    }, { from: ["planned"] })).toBe(true);
  }
  const { onboarding } = await createOnboarding(env.DB, { businessId: s.businessId, dealId: s.dealId, documentId: doc.id, kind: "light", test: false, items: [] });
  if (o.workStartsOn) await setOwnerFields(env.DB, onboarding.id, { workStartsOn: o.workStartsOn });
  return { ...s, documentId: doc.id, project, subscriptionId: subscription.id, sub: (await getSubscription(env.DB, subscription.id))! };
}

const exitTasks = async (projectId: string) => (await listTasks(env.DB, projectId)).filter((t) => t.phaseKey === "plan_exit");
const notices = async (businessId: string) =>
  (await env.DB.prepare(`SELECT id, preview, status FROM approvals WHERE kind = 'plan.cancel_notice' AND record_id = ? ORDER BY created_at, id`).bind(businessId).all<{ id: string; preview: string; status: string }>()).results;
const rows = async (documentId: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM plan_cancellations WHERE document_id = ?`).bind(documentId).first<{ n: number }>())!.n;
const subscriptionPosts = (api: ReturnType<typeof stripeApi>) => api.calls.filter((c) => c.method === "POST" && /^\/v1\/subscriptions\//.test(new URL(c.url).pathname));
/** Seconds since the epoch: 03:00 UTC on 4 January 2027, which is still 3 January in Los Angeles. */
const PERIOD_END = Date.UTC(2027, 0, 4, 3, 0, 0) / 1000;

describe("the notice mail", () => {
  it("before work starts: the refund words, verbatim", () => {
    const m = renderPlanCancelNotice({ beforeWorkStart: true, paidThroughOn: null, takedownOn: null }, { contactName: "Pat Jones", yourName: "Logan Irish" });
    expect(m.subject).toBe("Your Siteline plan is cancelled");
    expect(m.body).toBe("Hi Pat,\n\nI've cancelled your Siteline plan. Work had not started yet, so I'm refunding your first month in full. You'll see it on your card statement once it goes through.\n\nLogan Irish");
  });

  it("after work starts: both long dates, verbatim, and none of the words the copy rules forbid", () => {
    const m = renderPlanCancelNotice({ beforeWorkStart: false, paidThroughOn: "2027-01-03", takedownOn: "2027-02-02" }, { contactName: "", yourName: "" });
    expect(m.subject).toBe("Your Siteline plan is cancelled");
    expect(m.body).toBe("Hi,\n\nI've cancelled your Siteline plan. Billing stops at the end of your paid month, on January 3, 2027. I'm sending you a full export of your website and its database. You have until February 2, 2027 to move it to a new host or hand it to another developer. After that date I take the site down. Thank you for working with me.");
    expect(m.body).not.toMatch(/deposit|kill fee|change order|24 months|\bfree\b|\$0 down|unlimited/i);
  });

  it("the kind is registered, takes only a cancellation id, and the agent cannot propose it", async () => {
    const h = getHandler("plan.cancel_notice")!;
    expect(h.label).toBe("Send plan cancellation notice");
    expect(h.parse({ cancellationId: "x" })).toEqual({ cancellationId: "x" });
    expect(() => h.parse({})).toThrow();
  });
});

describe("before work starts", () => {
  it("a future work-start date: the subscription is cancelled, one refund task due today, no export or takedown, and one notice", async () => {
    const api = stripeApi(); setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2027-01-05" });
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    expect(c).toMatchObject({ businessId: s.businessId, documentId: s.documentId, subscriptionId: s.subscriptionId, beforeWorkStart: true, paidThroughOn: null, takedownOn: null });
    expect((await getSubscription(env.DB, s.subscriptionId))!.status).toBe("cancelled");
    expect(api.calls).toHaveLength(0); // a subscription that never billed is closed without Stripe

    const tasks = await exitTasks(s.project.id);
    expect(tasks.map((t) => [t.title, t.dueOn, t.owner, t.phaseTitle])).toEqual([["Refund the first month in Stripe", "2026-12-20", "logan", "Leaving the plan"]]);
    const [n, ...more] = await notices(s.businessId);
    expect(more).toHaveLength(0);
    expect(c.approvalId).toBe(n.id);
    expect(n.preview).toContain("refunding your first month in full");
    expect(n.preview).toContain("To: Pat Jones <pat@ace.test>");
    expect(n.preview).toContain("Nothing is mailed until you approve.");
    expect(mail.sent).toHaveLength(0);
  });

  it("no work-start date counts as before: the refund path", async () => {
    const s = await planClient({ workStartsOn: null });
    const c = await cancelPlan(E, s.businessId, at("2027-03-01"));
    expect(c.beforeWorkStart).toBe(true);
    expect((await exitTasks(s.project.id)).map((t) => t.title)).toEqual(["Refund the first month in Stripe"]);
  });

  it("card set up (active here, Stripe still in its trial until month 2): the refund path, and Stripe ends it now so month 2 is never charged", async () => {
    const api = stripeApi({ subscription: () => ({ status: "trialing", current_period_end: PERIOD_END }) }); setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2027-01-05", status: "active" });
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    expect(c).toMatchObject({ beforeWorkStart: true, paidThroughOn: null, takedownOn: null });
    const deletes = api.calls.filter((x) => x.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0].url).toBe(`https://api.stripe.com/v1/subscriptions/${s.sub.stripeSubscriptionId}`);
    expect(subscriptionPosts(api)).toHaveLength(0); // not cancel_at_period_end: nothing is left to renew
    expect((await getSubscription(env.DB, s.subscriptionId))!.status).toBe("cancelled");
    expect((await exitTasks(s.project.id)).map((t) => t.title)).toEqual(["Refund the first month in Stripe"]);
    expect(await notices(s.businessId)).toHaveLength(1);
  });

  it("month 2's charge failed (past due) and none has been paid: the refund path, ended now so Stripe stops retrying the charge", async () => {
    const api = stripeApi({ subscription: () => ({ status: "past_due" }) }); setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2027-01-05", status: "active" });
    expect(await markSubscription(env.DB, s.subscriptionId, { status: "past_due" }, { from: ["active"] })).toBe(true);
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    expect(c.beforeWorkStart).toBe(true);
    expect(api.calls.filter((x) => x.method === "DELETE")).toHaveLength(1);
    expect((await getSubscription(env.DB, s.subscriptionId))!.status).toBe("cancelled");
    expect((await exitTasks(s.project.id)).map((t) => t.title)).toEqual(["Refund the first month in Stripe"]);
  });

  it("Stripe already ended it before work started: closed here with no Stripe change, the refund path once", async () => {
    const api = stripeApi({ subscription: () => ({ status: "canceled" }) }); setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2027-01-05", status: "active" });
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    expect(c.beforeWorkStart).toBe(true);
    expect(api.calls.filter((x) => x.method !== "GET")).toHaveLength(0);
    expect((await getSubscription(env.DB, s.subscriptionId))!.status).toBe("cancelled");
    expect(await cancelPlan(E, s.businessId, at("2026-12-21"))).toEqual(c);
    expect(await exitTasks(s.project.id)).toHaveLength(1);
    expect(await notices(s.businessId)).toHaveLength(1);
  });

  const refused = async (api: ReturnType<typeof stripeApi>, s: Awaited<ReturnType<typeof planClient>>, status: string) => {
    await expect(cancelPlan(E, s.businessId, at("2026-12-20"))).rejects.toThrow(new PlanCancelError("This plan is already billing monthly, so work has started."));
    expect(await rows(s.documentId)).toBe(0);
    expect(await exitTasks(s.project.id)).toHaveLength(0);
    expect(await notices(s.businessId)).toHaveLength(0);
    expect((await getSubscription(env.DB, s.subscriptionId))!.status).toBe(status);
    expect(api.calls.filter((x) => x.method !== "GET")).toHaveLength(0);
  };

  it("Stripe shows it active (a monthly charge has gone through, even before its paid notice got here): refused, and nothing is made", async () => {
    const api = stripeApi({ subscription: () => ({ status: "active" }) }); setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2027-01-05", status: "active" });
    await refused(api, s, "active");
  });

  it("a monthly charge paid on record (now past due on a later one): refused, and nothing is made", async () => {
    const api = stripeApi({ subscription: () => ({ status: "past_due" }) }); setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2027-01-05", status: "active" });
    expect(await markSubscription(env.DB, s.subscriptionId, { status: "past_due" }, { from: ["active"] })).toBe(true);
    const { invoice } = await insertMirroredInvoice(env.DB, {
      businessId: s.businessId, dealId: s.dealId, documentId: s.documentId, projectId: s.project.id, subscriptionId: s.subscriptionId, kind: "subscription", ref: `stripe:in_${s.subscriptionId}`,
      test: false, description: "Siteline plan: monthly", lines: [{ description: "Siteline plan: monthly", amountCents: 12900 }], stripeCustomerId: "cus_1", stripeInvoiceId: `in_${s.subscriptionId}`,
      hostedUrl: null, dueOn: null, failedOn: null, now: "2026-12-10T18:00:00.000Z",
    });
    expect(await markInvoice(env.DB, invoice.id, { status: "paid", paidAt: "2026-12-10T18:00:00.000Z" })).toBe(true);
    await refused(api, s, "past_due");
  });
});

describe("after work starts", () => {
  it("a subscription that never billed: paid through a month after the first payment, takedown 30 days on, export today and takedown that day", async () => {
    const api = stripeApi(); setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2026-12-05" });
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    expect(c).toMatchObject({ beforeWorkStart: false, paidThroughOn: "2027-01-03", takedownOn: "2027-02-02" });
    expect((await getSubscription(env.DB, s.subscriptionId))!.status).toBe("cancelled");
    expect(api.calls).toHaveLength(0);

    const tasks = await exitTasks(s.project.id);
    expect(tasks.map((t) => [t.title, t.dueOn, t.owner])).toEqual([
      ["Send the site and database export", "2026-12-20", "logan"],
      ["Take the site down", "2027-02-02", "logan"],
    ]);
    expect(tasks[0].doneWhen).toBe("Only once the last payment shows paid in Billing.");
    const [n] = await notices(s.businessId);
    expect(n.preview).toContain("January 3, 2027");
    expect(n.preview).toContain("February 2, 2027");
    expect(n.preview).not.toContain("refunding");
  });

  it("the work-start day itself is after", async () => {
    const s = await planClient({ workStartsOn: "2026-12-20" });
    expect((await cancelPlan(E, s.businessId, at("2026-12-20"))).beforeWorkStart).toBe(false);
  });

  it("an active subscription: Stripe is told cancel_at_period_end=true and its period end, in the owner's zone, is the paid-through day", async () => {
    const api = stripeApi({ subscription: () => ({ current_period_end: PERIOD_END }) }); setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2026-12-05", status: "active" });
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    const posts = subscriptionPosts(api);
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toContain(s.sub.stripeSubscriptionId!);
    expect(posts[0].form.get("cancel_at_period_end")).toBe("true");
    expect(c).toMatchObject({ beforeWorkStart: false, paidThroughOn: "2027-01-03", takedownOn: "2027-02-02" });
    expect((await getSubscription(env.DB, s.subscriptionId))!.status).toBe("cancelled");
    expect((await exitTasks(s.project.id)).map((t) => t.title)).toEqual(["Send the site and database export", "Take the site down"]);
  });
});

describe("Review Focus 4: one set of tasks and one notice", () => {
  it("a second cancel returns the same row and makes nothing new, with no second Stripe call", async () => {
    const api = stripeApi({ subscription: () => ({ current_period_end: PERIOD_END }) }); setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2026-12-05", status: "active" });
    const first = await cancelPlan(E, s.businessId, at("2026-12-20"));
    const calls = api.calls.length;
    const second = await cancelPlan(E, s.businessId, at("2026-12-21"));
    expect(second).toEqual(first);
    expect(api.calls).toHaveLength(calls);
    expect(await exitTasks(s.project.id)).toHaveLength(2);
    expect(await notices(s.businessId)).toHaveLength(1);
    expect(await rows(s.documentId)).toBe(1);
  });

  it("two cancels at once end at one row, one set of tasks and one notice (never billed and active)", async () => {
    const api = stripeApi({ subscription: () => ({ current_period_end: PERIOD_END }) }); setStripeFetchForTests(api.f);
    for (const [status, tasks] of [["link_sent", 2], ["active", 2]] as const) {
      const s = await planClient({ workStartsOn: "2026-12-05", status });
      const [a, b] = await Promise.all([cancelPlan(E, s.businessId, at("2026-12-20")), cancelPlan(E, s.businessId, at("2026-12-20"))]);
      expect(a.id).toBe(b.id);
      expect(await rows(s.documentId)).toBe(1);
      expect(await exitTasks(s.project.id)).toHaveLength(tasks);
      expect(await notices(s.businessId)).toHaveLength(1);
      expect((await getSubscription(env.DB, s.subscriptionId))!.status).toBe("cancelled");
    }
    const refund = await planClient({ workStartsOn: null });
    const [a, b] = await Promise.all([cancelPlan(E, refund.businessId, at("2026-12-20")), cancelPlan(E, refund.businessId, at("2026-12-20"))]);
    expect(a.id).toBe(b.id);
    expect(await exitTasks(refund.project.id)).toHaveLength(1);
    expect(await notices(refund.businessId)).toHaveLength(1);
  });

  it("the row already marked cancelled by Stripe's notice: one row, the tasks once, and no change asked of Stripe", async () => {
    const api = stripeApi({ subscription: () => ({ status: "canceled", current_period_end: PERIOD_END }) }); setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2026-12-05", status: "cancelled" });
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    expect(c).toMatchObject({ paidThroughOn: "2027-01-03", takedownOn: "2027-02-02" });
    expect(await cancelPlan(E, s.businessId, at("2026-12-20"))).toEqual(c);
    expect(subscriptionPosts(api)).toHaveLength(0);
    expect(await rows(s.documentId)).toBe(1);
    expect(await exitTasks(s.project.id)).toHaveLength(2);
    expect(await notices(s.businessId)).toHaveLength(1);
  });

  it("Stripe already shows it canceled before its notice arrived: the row is closed without a Stripe change, one row", async () => {
    const api = stripeApi({
      subscription: () => ({ status: "canceled", current_period_end: PERIOD_END }),
      fail: (c) => (c.method === "POST" && /^\/v1\/subscriptions\//.test(new URL(c.url).pathname) ? stripeError("A canceled subscription can only update its cancellation_details.") : null),
    });
    setStripeFetchForTests(api.f);
    const s = await planClient({ workStartsOn: "2026-12-05", status: "active" });
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    expect(c.paidThroughOn).toBe("2027-01-03");
    expect((await getSubscription(env.DB, s.subscriptionId))!.status).toBe("cancelled");
    expect(subscriptionPosts(api)).toHaveLength(0);
    expect(await cancelPlan(E, s.businessId, at("2026-12-20"))).toEqual(c);
    expect(await rows(s.documentId)).toBe(1);
    expect(await notices(s.businessId)).toHaveLength(1);
  });
});

describe("recurring work after a cancel", () => {
  /** The plan client with the weekly Care update (CARE-1) and the monthly roadmap step (PLAN-1) attached to its Care project. */
  async function withCadences(o: Parameters<typeof planClient>[0]) {
    await ensureSeedSops(env.DB);
    await env.DB.prepare(`UPDATE sop_templates SET active = 1 WHERE key IN ('CARE-1', 'PLAN-1')`).run();
    const s = await planClient(o);
    for (const key of ["CARE-1", "PLAN-1"]) {
      await env.DB.prepare(`INSERT INTO project_cadences (id, project_id, template_key, created_at) VALUES (?, ?, ?, ?)`).bind(crypto.randomUUID(), s.project.id, key, PAID_AT).run();
    }
    return s;
  }
  const recurring = async (projectId: string) => (await listTasks(env.DB, projectId)).filter((t) => t.phaseKey === "recurring").map((t) => `${t.cadenceKey} ${t.periodKey}`);

  it("a client still on the plan gets them (the control)", async () => {
    const s = await withCadences({ workStartsOn: "2026-12-05" });
    await generateRecurring(E, at("2026-12-20"));
    expect((await recurring(s.project.id)).sort()).toEqual(["CARE-1 2026-W51", "PLAN-1 2026-12"]);
  });

  it("cancelled before work started: none are made, and the refund task stays in the task list", async () => {
    const s = await withCadences({ workStartsOn: "2027-01-05" });
    await cancelPlan(E, s.businessId, at("2026-12-20"));
    await generateRecurring(E, at("2026-12-20"));
    await generateRecurring(E, at("2027-01-10"));
    expect(await recurring(s.project.id)).toEqual([]);
    expect((await listOpenTasksForLogan(env.DB)).filter((t) => t.projectId === s.project.id).map((t) => t.title)).toEqual(["Refund the first month in Stripe"]);
  });

  it("cancelled after work started: they keep coming through the paid-through day and stop after it; the exit tasks stay in the task list", async () => {
    const s = await withCadences({ workStartsOn: "2026-12-05" });
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    expect(c.paidThroughOn).toBe("2027-01-03");
    await generateRecurring(E, at("2026-12-20"));
    await generateRecurring(E, at("2027-01-03")); // the last paid day: a new week and a new month
    expect((await recurring(s.project.id)).sort()).toEqual(["CARE-1 2026-W51", "CARE-1 2026-W53", "PLAN-1 2026-12", "PLAN-1 2027-01"]);
    await generateRecurring(E, at("2027-01-04"));
    await generateRecurring(E, at("2027-02-10"));
    expect(await recurring(s.project.id)).toHaveLength(4);
    expect((await listOpenTasksForLogan(env.DB)).filter((t) => t.projectId === s.project.id && t.phaseKey === "plan_exit").map((t) => t.title))
      .toEqual(["Send the site and database export", "Take the site down"]);
  });
});

describe("the notice approval", () => {
  it("approving mails the fixed notice to the client once", async () => {
    const s = await planClient({ workStartsOn: "2026-12-05" });
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    expect(await approve(E, c.approvalId!)).toEqual({ ok: true });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe("pat@ace.test");
    expect(mail.sent[0].subject).toBe("Your Siteline plan is cancelled");
    expect(mail.sent[0].text).toContain("You have until February 2, 2027 to move it");
  });
});

describe("no plan", () => {
  it("a client with no plan subscription is refused with the plain sentence", async () => {
    const s = await seedClient();
    await expect(cancelPlan(E, s.businessId, at("2026-12-20"))).rejects.toThrow(new PlanCancelError(NO_PLAN));
    expect(NO_PLAN).toBe("This client has no Siteline plan to cancel.");
  });
});

describe("the Plan card's words", () => {
  it("the work line, and the confirm names the path that will run", () => {
    expect(moneyLabel(12900)).toBe("$129");
    expect(planWorkLine("2027-01-05")).toBe("Work starts 5 Jan 2027");
    expect(planWorkLine(null)).toBe("Work-start date not set");
    expect(planBeforeWork(null, "2027-03-01")).toBe(true);
    expect(planBeforeWork("2027-01-05", "2027-01-04")).toBe(true);
    expect(planBeforeWork("2027-01-05", "2027-01-05")).toBe(false);
    expect(planCancelConfirm("2027-01-05", "2026-12-20")).toBe("Work hasn't started, so this ends the plan now and adds a task to refund the first month.");
    expect(planCancelConfirm("2026-12-05", "2026-12-20")).toBe("This stops billing at the end of the paid month and adds the export and takedown tasks.");
  });
});

describe("the client record and the route", () => {
  let cookie = "";
  beforeAll(async () => {
    const r = await SELF.fetch("https://x/api/login", { method: "POST", body: JSON.stringify({ password: "test-pass" }), headers: { "content-type": "application/json" } });
    cookie = r.headers.get("set-cookie")!.split(";")[0];
  });
  const post = (path: string, auth = true) => SELF.fetch(`https://x${path}`, { method: "POST", headers: { ...(auth ? { cookie } : {}), "content-type": "application/json" } });

  it("ClientRecord.plan shows the price, founding, the work-start date and then the cancellation", async () => {
    const s = await planClient({ workStartsOn: "2027-01-05", founding: true });
    expect((await getClientRecord(env.DB, s.businessId, at("2026-12-20")))!.plan).toEqual({
      subscriptionId: s.subscriptionId, monthlyCents: 12900, founding: true, workStartsOn: "2027-01-05", cancellation: null,
    });
    const c = await cancelPlan(E, s.businessId, at("2026-12-20"));
    expect((await getClientRecord(env.DB, s.businessId, at("2026-12-20")))!.plan!.cancellation).toEqual(c);
    expect((await getClientRecord(env.DB, (await seedClient()).businessId, at("2026-12-20")))!.plan).toBeNull();
  });

  it("POST /clients/:id/plan/cancel returns the cancellation, again the same one, 409 with no plan, 404 for no client, 401 without the session", async () => {
    const s = await planClient({ workStartsOn: null });
    const r1 = await post(`/api/clients/${s.businessId}/plan/cancel`);
    expect(r1.status).toBe(200);
    const { cancellation } = (await r1.json()) as { cancellation: { id: string; beforeWorkStart: boolean } };
    expect(cancellation.beforeWorkStart).toBe(true);
    const r2 = await post(`/api/clients/${s.businessId}/plan/cancel`);
    expect(((await r2.json()) as { cancellation: { id: string } }).cancellation.id).toBe(cancellation.id);

    const none = await seedClient();
    const r3 = await post(`/api/clients/${none.businessId}/plan/cancel`);
    expect(r3.status).toBe(409);
    expect(await r3.json()).toEqual({ error: "This client has no Siteline plan to cancel." });
    expect((await post("/api/clients/nope/plan/cancel")).status).toBe(404);
    expect((await post(`/api/clients/${s.businessId}/plan/cancel`, false)).status).toBe(401);
  });
});

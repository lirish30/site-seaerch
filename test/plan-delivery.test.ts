import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listActivity } from "../src/worker/db/activity";
import { listCadences, listProjects } from "../src/worker/db/projects";
import { addStep, editStep } from "../src/worker/db/roadmap";
import { createDraft, getDocument, signDocument } from "../src/worker/db/documents";
import { ensureSeedSops } from "../src/worker/db/sops";
import { insertInvoice, type InvoiceRow } from "../src/worker/db/invoices";
import { insertPlanned, listSubscriptions } from "../src/worker/db/subscriptions";
import { listTasks } from "../src/worker/db/tasks";
import type { Subscription } from "../src/worker/db/subscriptions";
import { onInvoicePaid } from "../src/worker/documents/deposit";
import type { ProposalContent } from "../src/worker/documents/proposal";
import { careLabel } from "../src/worker/clients/record";
import { EDIT_ALLOWANCE_MINUTES, editLedger } from "../src/worker/care/ledger";
import { itemsFor } from "../src/worker/onboarding/templates";
import { clearProjectHooksForTests } from "../src/worker/projects/hooks";
import { generateRecurring } from "../src/worker/projects/sweep";
import { startProjects } from "../src/worker/projects/start";
import { ensureSite } from "../src/worker/sites/seed";
import { carePastDue } from "../src/client/clientView";
import type { Env } from "../src/worker/env";
import { clientSig, proposal, seedDeal, sendDraft } from "./fixtures/documents";
import { resetProjectWork, seedProject } from "./fixtures/projects";

const e = env as Env;
const FAR = "2099-01-01T00:00:00.000Z";
const NOW = new Date("2026-12-03T10:00:00.000Z");

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  clearProjectHooksForTests();
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  await resetProjectWork();
  await ensureSeedSops(env.DB);
  await env.DB.prepare(`UPDATE sop_templates SET active = 1`).run();
  await env.DB.prepare(`DELETE FROM roadmap_steps`).run();
});
afterEach(() => { clearProjectHooksForTests(); errors.mockRestore(); });

const PLAN: ProposalContent["packages"][number] = { key: "siteline_plan", version: 1, name: "Siteline plan", priceLine: "$129/mo", includes: [] };

describe("starting a plan client", () => {
  it("a paid, signed plan document makes one Care onboarding project with PLAN-1 attached, no build or quick fix, and no 'no SOP' note", async () => {
    const s = await seedDeal();
    const base = proposal();
    const content: ProposalContent = { ...base, packages: [PLAN] };
    const draft = await createDraft(env.DB, { dealId: s.dealId, businessId: s.businessId, optionId: "b", content });
    const { doc, hash } = await sendDraft(draft.id, content, { expiresAt: FAR });
    expect(await signDocument(env.DB, doc.id, clientSig(hash), "2026-12-02T09:00:00.000Z")).toBe("signed");
    const invoice = await insertInvoice(env.DB, {
      businessId: s.businessId, dealId: s.dealId, documentId: doc.id, kind: "deposit", stripeCustomerId: "cus_1",
      stripeInvoiceId: `in_${crypto.randomUUID().slice(0, 8)}`, amountCents: 12900, hostedUrl: "https://invoice.stripe.com/i/x",
    });
    await onInvoicePaid(e, invoice as InvoiceRow);

    const projects = await listProjects(env.DB, { businessId: s.businessId });
    expect(projects.map((p) => [p.kind, p.templateKey])).toEqual([["care_onboarding", "CARE-0"]]);
    expect((await listCadences(env.DB)).filter((c) => c.projectId === projects[0].id).map((c) => c.templateKey)).toEqual(["PLAN-1"]);
    expect((await listActivity(env.DB, s.businessId)).filter((a) => /no SOP/.test(a.detail ?? ""))).toEqual([]);
    // Starting again (a replay) keeps one project and one cadence.
    await startProjects(e, (await getDocument(env.DB, doc.id))!, { now: NOW });
    expect(await listProjects(env.DB, { businessId: s.businessId })).toHaveLength(1);
    expect((await listCadences(env.DB)).filter((c) => c.projectId === projects[0].id)).toHaveLength(1);
  });
});

describe("a plan client's site, access items and labels", () => {
  it("ensureSite for the plan makes a logan_hosted site", async () => {
    const s = await seedDeal();
    const r = await ensureSite(env.DB, { businessId: s.businessId, packageKeys: ["siteline_plan"], test: false });
    expect(r?.site.hostingTier).toBe("logan_hosted");
  });

  it("the onboarding items are the six access items", () => {
    expect(itemsFor(["siteline_plan"]).map((i) => i.key)).toEqual(["access_hosting", "access_dns", "access_registrar", "access_admin", "access_gbp", "access_analytics"]);
  });

  it("careLabel reads 'Siteline plan $129/mo' and a late plan shows the badge", () => {
    const sub = { packageKey: "siteline_plan", status: "active", test: false, monthlyCents: 12900, createdAt: "2026-12-03T00:00:00.000Z" } as Subscription;
    expect(careLabel([sub])).toBe("Siteline plan $129/mo");
    expect(carePastDue([{ ...sub, status: "past_due" }])).toBe(true);
  });

  it("the edit ledger for a live plan subscription has a 60-minute allowance", async () => {
    const s = await seedDeal();
    const doc = await createDraft(env.DB, { dealId: s.dealId, businessId: s.businessId, optionId: "b", content: proposal() });
    const { subscription } = await insertPlanned(env.DB, {
      businessId: s.businessId, documentId: doc.id, projectId: null, packageKey: "siteline_plan", packageVersion: 1, monthlyCents: 12900, startsWhen: "signing", firstChargeOn: null,
      termMonths: null, termEndsOn: null, endAction: "none", test: false,
    });
    await env.DB.prepare(`UPDATE subscriptions SET status = 'active' WHERE id = ?`).bind(subscription.id).run();
    expect(EDIT_ALLOWANCE_MINUTES.siteline_plan).toBe(60);
    expect(await editLedger(e, s.businessId, "2026-12", "America/Los_Angeles")).toMatchObject({ allowanceMinutes: 60 });
    expect((await listSubscriptions(env.DB, { businessId: s.businessId })).map((x) => x.packageKey)).toEqual(["siteline_plan"]);
  });
});

describe("the roadmap-step task", () => {
  async function planClient() {
    const s = await seedProject({ bare: true, kind: "care_onboarding", templateKey: "CARE-0", name: "Ace: Care" });
    await env.DB.prepare(`INSERT INTO project_cadences (id, project_id, template_key, created_at) VALUES (?, ?, 'PLAN-1', ?)`).bind(crypto.randomUUID(), s.project.id, NOW.toISOString()).run();
    return s;
  }
  const titles = async (projectId: string) => (await listTasks(env.DB, projectId)).filter((t) => t.cadenceKey === "PLAN-1").map((t) => t.title);

  it("names the first step that is not done, once a month", async () => {
    const s = await planClient();
    const a = await addStep(env.DB, s.businessId, "A");
    await addStep(env.DB, s.businessId, "B");
    await editStep(env.DB, s.businessId, a.id, { done: true });
    expect(await generateRecurring(e, NOW)).toBe(1);
    expect(await titles(s.project.id)).toEqual(["Roadmap step: B"]);
    expect(await generateRecurring(e, new Date("2026-12-20T18:00:00.000Z"))).toBe(0);
    expect(await titles(s.project.id)).toHaveLength(1);
  });

  it("with every step done, it asks for the next step to be added", async () => {
    const s = await planClient();
    const a = await addStep(env.DB, s.businessId, "A");
    await editStep(env.DB, s.businessId, a.id, { done: true });
    await generateRecurring(e, NOW);
    expect(await titles(s.project.id)).toEqual(["Roadmap step: add the next step to the roadmap"]);
  });

  it("a long step is cut to 120 characters", async () => {
    const s = await planClient();
    await addStep(env.DB, s.businessId, "x".repeat(200));
    await generateRecurring(e, NOW);
    expect((await titles(s.project.id))[0].length).toBeLessThanOrEqual(120);
  });
});

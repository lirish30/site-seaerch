import { PLAN_CANCEL_NOTICE_KIND, planCancelNoticeCard } from "../approvals/planCancelNotice"; // also registers the kind before an approval of it is made
import { addDays, addMonths, calendarDateIn } from "../billing/dates";
import { cancelSubscription } from "../billing/terms";
import { logActivity } from "../db/activity";
import { createApproval } from "../db/approvals";
import { getDocument } from "../db/documents";
import { workStartsOnForDocument } from "../db/onboardings";
import { claimPlanCancellation, getPlanCancellationForDocument, type PlanCancellation } from "../db/planCancellations";
import { listProjects } from "../db/projects";
import { getSettings } from "../db/settings";
import { paidTotalForDocument } from "../db/invoices";
import { getSubscription, listSubscriptions, markSubscription, type Subscription } from "../db/subscriptions";
import { insertTasks, listTasks, type NewTask } from "../db/tasks";
import { stripeFetch } from "../documents/deposit";
import { TERMS } from "../documents/clauses";
import type { Env } from "../env";
import { zoneOf } from "../sop/cadence";
import { StripeError, cancelSubscriptionNow, retrieveSubscription, stripeMode } from "../stripe/client";
import { PLAN_KEY } from "./terms";

export type { PlanCancellation };

/** Cancelling the plan was refused; nothing was changed. The route answers 409 with the message. */
export class PlanCancelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanCancelError";
  }
}

export const NO_PLAN = "This client has no Siteline plan to cancel.";
const LIVE: readonly string[] = ["active", "past_due"];
const BILLING = "This plan is already billing monthly, so work has started.";

/** The client's newest Siteline plan subscription, whatever its status, or null. */
export async function newestPlan(db: D1Database, businessId: string): Promise<Subscription | null> {
  return (await listSubscriptions(db, { businessId })).find((s) => s.packageKey === PLAN_KEY) ?? null;
}

/** The Stripe test or live key that may touch this subscription, or a refusal in plain words. */
function stripeKey(env: Env, sub: Subscription): string {
  const key = env.STRIPE_SECRET_KEY, mode = stripeMode(key);
  if (!key || !mode) throw new PlanCancelError("Stripe is not set up: add the Stripe secret key first, then cancel again.");
  if (mode === "live" && sub.test) throw new PlanCancelError("This is a test plan and Stripe is in live mode, so it cannot be cancelled there. Switch Stripe to a test key.");
  return key;
}

/**
 * Closes the subscription. Already cancelled (Stripe's own notice got here first): nothing to do. Live, and Stripe already shows it canceled: the row is marked cancelled without asking
 * Stripe to change a subscription it has already ended. Otherwise `cancelSubscription` does it (never-active rows close with no Stripe call; live ones stop at the end of the paid period).
 * A second caller that lost the race to the same end is fine. Stripe's period end comes back when it was read (always for a live row; for a cancelled one only when `wantPeriodEnd`).
 */
async function closeSubscription(env: Env, sub: Subscription, now: Date, o: { wantPeriodEnd: boolean }): Promise<{ periodEnd: number | null } | null> {
  const db = env.DB;
  let seen: { periodEnd: number | null } | null = null;
  if (sub.stripeSubscriptionId && (LIVE.includes(sub.status) || (sub.status === "cancelled" && o.wantPeriodEnd))) {
    const s = await retrieveSubscription(stripeFetch({}), stripeKey(env, sub), sub.stripeSubscriptionId);
    seen = { periodEnd: s.currentPeriodEnd };
    if (sub.status !== "cancelled" && s.status === "canceled") {
      await markSubscription(db, sub.id, { status: "cancelled", cancelledAt: now.toISOString() }, { from: ["active", "past_due"] });
      return seen;
    }
  }
  if (sub.status === "cancelled") return seen;
  try {
    await cancelSubscription(env, sub.id, { confirmEarlyExit: false, now });
  } catch (e) {
    if ((await getSubscription(db, sub.id))?.status === "cancelled") return seen; // another cancel, or Stripe's notice, got there first: the same end
    if (e instanceof StripeError) throw e;
    throw new PlanCancelError(e instanceof Error ? e.message : "The plan could not be cancelled.");
  }
  return seen;
}

/**
 * Before the work starts the first month is refunded, so the plan must never charge again. A row that never went live closes with no Stripe call. A live one (the client set up their card,
 * and Stripe holds the first charge until month 2) is refused once a monthly charge has been paid: a paid subscription invoice on record, or Stripe showing it `active`, which for a plan only
 * follows a paid charge (until month 2 it is `trialing`). Otherwise Stripe ends it now rather than at the period end, which would leave a failed charge being retried, and the row is marked
 * cancelled. Stripe already showing it canceled needs no change. A second caller that lost the race to the same end is fine.
 */
async function closeBeforeWork(env: Env, sub: Subscription, now: Date): Promise<void> {
  const db = env.DB;
  if (!LIVE.includes(sub.status)) { await closeSubscription(env, sub, now, { wantPeriodEnd: false }); return; }
  if ((await paidTotalForDocument(db, sub.documentId, ["subscription"])) > 0) throw new PlanCancelError(BILLING);
  if (!sub.stripeSubscriptionId) throw new PlanCancelError("This plan has no Stripe subscription to cancel.");
  const key = stripeKey(env, sub), f = stripeFetch({}), id = sub.stripeSubscriptionId;
  const status = (await retrieveSubscription(f, key, id)).status;
  if (status === "active") throw new PlanCancelError(BILLING);
  if (status !== "canceled") {
    try { await cancelSubscriptionNow(f, key, id); }
    catch (e) { if ((await retrieveSubscription(f, key, id)).status !== "canceled") throw e; } // another cancel got there first: the same end
  }
  if (!(await markSubscription(db, sub.id, { status: "cancelled", cancelledAt: now.toISOString() }, { from: ["active", "past_due"] })) && (await getSubscription(db, sub.id))?.status !== "cancelled") {
    throw new PlanCancelError("This plan changed while it was being cancelled. Look at it again.");
  }
}

/**
 * Cancels the client's Siteline plan, once. A document that already has a cancellation gets that row back, with nothing new made. Before the work-start date (or with no date set: work has
 * not started without one) the subscription is ended now (see `closeBeforeWork`) and a task to refund the first month is added; a plan whose monthly charge has been paid is refused, since its
 * work has started. After it, billing
 * stops at the end of the paid month (Stripe's period end for a live plan, else a month on from the first payment), and an export task (today) and a takedown task (the offboarding days later)
 * are added. Either way the client notice is drafted for Logan's approval; nothing is mailed from here. The row is claimed with `INSERT OR IGNORE` on its document, so of two calls at once only
 * the one whose row went in makes the tasks and the approval; if those fail, the row and what was made are taken back so a retry makes them.
 */
export async function cancelPlan(env: Env, businessId: string, now: Date): Promise<PlanCancellation> {
  const db = env.DB;
  const sub = await newestPlan(db, businessId);
  if (!sub) throw new PlanCancelError(NO_PLAN);
  const existing = await getPlanCancellationForDocument(db, sub.documentId);
  if (existing) return existing;
  if (sub.status === "ended") throw new PlanCancelError(NO_PLAN);

  const doc = await getDocument(db, sub.documentId);
  if (!doc) throw new PlanCancelError(NO_PLAN);
  const project = (await listProjects(db, { businessId })).find((p) => p.kind === "care_onboarding" && p.documentId === doc.id);
  if (!project) throw new PlanCancelError("This plan has no Care project yet, so there is nowhere to put the cancellation tasks.");
  const zone = zoneOf(await getSettings(db));
  const today = calendarDateIn(now, zone);
  const workStartsOn = await workStartsOnForDocument(db, doc.id);
  const beforeWorkStart = workStartsOn === null || today < workStartsOn;

  let paidThroughOn: string | null = null, takedownOn: string | null = null;
  if (beforeWorkStart) {
    await closeBeforeWork(env, sub, now);
  } else {
    const seen = await closeSubscription(env, sub, now, { wantPeriodEnd: true });
    if (seen?.periodEnd != null) paidThroughOn = calendarDateIn(new Date(seen.periodEnd * 1000), zone);
    else if (doc.paidAt) paidThroughOn = addMonths(calendarDateIn(new Date(doc.paidAt), zone), 1);
    else throw new PlanCancelError("The first month has no payment on record, so the end of the paid month is not known.");
    takedownOn = addDays(paidThroughOn, TERMS.planOffboardingDays);
  }

  const row = { id: crypto.randomUUID(), businessId, documentId: doc.id, subscriptionId: sub.id, beforeWorkStart, paidThroughOn, takedownOn, createdAt: now.toISOString() };
  const card = await planCancelNoticeCard(env, sub, row);
  if (!(await claimPlanCancellation(db, row))) return (await getPlanCancellationForDocument(db, doc.id))!;

  let taskIds: string[] = [], approvalId: string | null = null;
  try {
    const start = (await listTasks(db, project.id)).reduce((m, t) => Math.max(m, t.position), -1) + 1;
    const task = (n: number, t: Pick<NewTask, "title" | "description" | "doneWhen" | "estMinutes" | "dueOn">): NewTask => ({
      projectId: project.id, businessId, isStep: false, stepKey: null, phaseKey: "plan_exit", phaseTitle: "Leaving the plan", position: start + n, owner: "logan", status: "todo",
      billable: false, skippable: false, requires: [], milestone: null, clientSummary: null, docTemplate: null, emailTemplate: null, checklist: [], changeOrderId: null,
      cadenceKey: null, periodKey: null, editRequest: false, ...t,
    });
    const rows = beforeWorkStart
      ? [task(0, { title: "Refund the first month in Stripe", description: "The plan was cancelled before its work started. Refund the first month's payment in full in Stripe.", doneWhen: "The refund shows in Stripe.", estMinutes: 10, dueOn: today })]
      : [
        task(0, { title: "Send the site and database export", description: `Send the client a full export of the website and its database. Billing stops at the end of the paid month, on ${paidThroughOn}.`, doneWhen: "Only once the last payment shows paid in Billing.", estMinutes: 30, dueOn: today }),
        task(1, { title: "Take the site down", description: `The client had until ${takedownOn} to move the site to a new host or hand it to another developer. Take it down on that day, not before.`, doneWhen: "The site is off Siteline hosting.", estMinutes: 30, dueOn: takedownOn }),
      ];
    taskIds = (await insertTasks(db, rows)).map((t) => t.id);
    approvalId = (await createApproval(db, { kind: PLAN_CANCEL_NOTICE_KIND, ...card, payload: { cancellationId: row.id }, record_type: "business", record_id: businessId, drafted_by: "logan" })).id;
    await db.prepare(`UPDATE plan_cancellations SET approval_id = ? WHERE id = ?`).bind(approvalId, row.id).run();
  } catch (e) {
    await db.batch([
      ...taskIds.map((id) => db.prepare(`DELETE FROM tasks WHERE id = ?`).bind(id)),
      ...(approvalId ? [db.prepare(`DELETE FROM approvals WHERE id = ? AND status = 'pending'`).bind(approvalId)] : []),
      db.prepare(`DELETE FROM plan_cancellations WHERE id = ?`).bind(row.id),
    ]);
    throw e;
  }
  await logActivity(db, businessId, "note", beforeWorkStart
    ? `Siteline plan cancelled before work started; first month to refund${sub.test ? " (test)" : ""}`
    : `Siteline plan cancelled; paid through ${paidThroughOn}, site comes down ${takedownOn}${sub.test ? " (test)" : ""}`);
  return { ...row, approvalId };
}

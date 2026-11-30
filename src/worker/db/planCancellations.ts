/** One cancelled Siteline plan (the `plan_cancellations` row). A document has at most one. Dates are calendar dates (YYYY-MM-DD) in the owner's zone. */
export interface PlanCancellation {
  id: string; businessId: string; documentId: string; subscriptionId: string;
  /** True when the plan was cancelled before its work-start date (or with no date set): the first month is refunded, and nothing is exported or taken down. */
  beforeWorkStart: boolean;
  /** The last day the client has paid for. Null before work starts. */
  paidThroughOn: string | null;
  /** The day the site comes down: `paidThroughOn` plus the plan's offboarding days. Null before work starts. */
  takedownOn: string | null;
  /** The client notice waiting for Logan's approval. Null only for a moment while it is being made. */
  approvalId: string | null;
  createdAt: string;
}

interface Row {
  id: string; business_id: string; document_id: string; subscription_id: string; before_work_start: number; paid_through_on: string | null; takedown_on: string | null;
  approval_id: string | null; created_at: string;
}

const toCancellation = (r: Row): PlanCancellation => ({
  id: r.id, businessId: r.business_id, documentId: r.document_id, subscriptionId: r.subscription_id, beforeWorkStart: !!r.before_work_start,
  paidThroughOn: r.paid_through_on, takedownOn: r.takedown_on, approvalId: r.approval_id, createdAt: r.created_at,
});

export async function getPlanCancellation(db: D1Database, id: string): Promise<PlanCancellation | null> {
  const r = await db.prepare(`SELECT * FROM plan_cancellations WHERE id = ?`).bind(id).first<Row>();
  return r ? toCancellation(r) : null;
}

export async function getPlanCancellationForDocument(db: D1Database, documentId: string): Promise<PlanCancellation | null> {
  const r = await db.prepare(`SELECT * FROM plan_cancellations WHERE document_id = ?`).bind(documentId).first<Row>();
  return r ? toCancellation(r) : null;
}

/** Inserts the row unless the document already has one (the unique `document_id`). True when this call's row went in. */
export async function claimPlanCancellation(db: D1Database, c: Omit<PlanCancellation, "approvalId">): Promise<boolean> {
  const res = await db.prepare(
    `INSERT OR IGNORE INTO plan_cancellations (id, business_id, document_id, subscription_id, before_work_start, paid_through_on, takedown_on, approval_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
  ).bind(c.id, c.businessId, c.documentId, c.subscriptionId, c.beforeWorkStart ? 1 : 0, c.paidThroughOn, c.takedownOn, c.createdAt).run();
  return (res.meta.changes ?? 0) === 1;
}

/** Whether the plan's work has ended by `today` (YYYY-MM-DD, owner's zone): at once when it was cancelled before work started, else after its last paid day. */
export const planWorkEnded = (c: Pick<PlanCancellation, "beforeWorkStart" | "paidThroughOn">, today: string): boolean =>
  c.beforeWorkStart || (c.paidThroughOn !== null && today > c.paidThroughOn);

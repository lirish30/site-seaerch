export type SpendLevel = "ok" | "warn" | "capped";

/** One pending approval as GET /api/approvals returns it. */
export interface ApprovalItem {
  id: string; kind: string; label: string; title: string; preview: string; payload: unknown;
  record_type: string | null; record_id: string | null; drafted_by: "job" | "mcp" | "logan";
  status: "pending" | "approved" | "rejected"; error: string | null; decision_note: string | null;
  created_at: string; decided_at: string | null;
}

export interface ApprovalGroup { kind: string; label: string; items: ApprovalItem[] }

/** Groups by kind. Items run oldest first inside a group, and the group holding the oldest item comes first. */
export function groupApprovals(items: ApprovalItem[]): ApprovalGroup[] {
  const sorted = [...items].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const groups = new Map<string, ApprovalGroup>();
  for (const it of sorted) {
    const g = groups.get(it.kind);
    if (g) g.items.push(it); else groups.set(it.kind, { kind: it.kind, label: it.label, items: [it] });
  }
  return [...groups.values()];
}

/**
 * Whether a kind can be approved with "Approve all" on its group. A video is published only after the owner has watched it, one at a time, and a proposal
 * is sent only after he has read it (his approval is also his signature on it), an onboarding welcome asks him to add a video link first, a step Claude
 * did is marked done only after he has looked at the work, and a change order is read and checked against the legal gate before it goes to a client, a care report and a Local SEO report carry free text (Claude's or his own) to a client and its preview says who wrote it, so those groups have no bulk button; the individual Approve stays.
 */
export const canBulkApprove = (kind: string): boolean => kind !== "video.publish" && kind !== "proposal.send" && kind !== "onboarding.welcome" && kind !== "sop.review" && kind !== "change_order.send" && kind !== "invoice.send" && kind !== "subscription.start" && kind !== "care.updates" && kind !== "care.report" && kind !== "seo.report" && kind !== "plan.price_step";

/** Where to open the thing an approval is about, when the inbox can show a way in: a publish approval opens the lead's video editor, a proposal opens its deal, a step Claude did opens its project and a change order opens its project's change orders. */
export function approvalLink(a: Pick<ApprovalItem, "kind" | "record_type" | "record_id">): { to: string; label: string } | null {
  if (a.kind === "video.publish" && a.record_type === "lead" && a.record_id) return { to: `/leads/${encodeURIComponent(a.record_id)}/video`, label: "Watch and edit the video" };
  if (a.kind === "proposal.send" && a.record_type === "deal" && a.record_id) return { to: `/deals/${encodeURIComponent(a.record_id)}`, label: "Open the proposal" };
  if (a.kind === "onboarding.welcome" && a.record_type === "deal" && a.record_id) return { to: `/deals/${encodeURIComponent(a.record_id)}`, label: "Open the onboarding" };
  if (a.kind === "onboarding.nudge" && a.record_type === "deal" && a.record_id) return { to: `/deals/${encodeURIComponent(a.record_id)}`, label: "Open the onboarding" };
  // A step Claude did: Task 5 files the card against the task, so it opens through /tasks/:id (which finds the project). A card against a project opens the project.
  if (a.kind === "sop.review" && a.record_id) {
    if (a.record_type === "task") return { to: `/tasks/${encodeURIComponent(a.record_id)}`, label: "Open the step" };
    if (a.record_type === "project") return { to: `/projects/${encodeURIComponent(a.record_id)}`, label: "Open the project" };
  }
  if (a.kind === "change_order.send" && a.record_type === "project" && a.record_id) return { to: `/projects/${encodeURIComponent(a.record_id)}?tab=change-orders`, label: "Open the change order" };
  return null;
}

export const approvalsLine = (n: number): string =>
  n === 0 ? "Nothing waiting for you." : n === 1 ? "1 thing waiting for your OK." : `${n} things waiting for your OK.`;

export function spendLine(s: { spentUsd: number; limitUsd: number; level: SpendLevel }): string {
  const base = `$${Math.round(s.spentUsd)} of $${Math.round(s.limitUsd)}`;
  if (s.level === "warn") return `${base} — over 80%, optional jobs pause at the cap`;
  if (s.level === "capped") return `${base} — cap reached, optional jobs paused`;
  return `${base} this month`;
}

export const draftedByLabel = (d: ApprovalItem["drafted_by"]): string =>
  d === "mcp" ? "Drafted by Claude" : d === "logan" ? "Drafted by you" : "Drafted by a job";

/** The edit box holds JSON; this turns it back into the payload to send, or says why it can't. */
export function parsePayloadText(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try { return { ok: true, value: JSON.parse(text) }; } catch { return { ok: false, error: "That isn't valid JSON yet." }; }
}

export const whenLabel = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

/** How many approvals the Home card sends per approve-batch request. Mirrors MAX_BATCH in src/worker/routes/approvals.ts (a test keeps the two in step). */
export const APPROVE_BATCH = 20;

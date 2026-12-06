import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "../env";
import type { Business, LeadStatus } from "../types";
import { hasNonDraftDocument } from "../db/documents";
import { hasOnboarding } from "../db/onboardings";
import { hasProject } from "../db/projects";
import { hasSite } from "../db/sites";
import { getBusiness, listAllBusinesses, listQuickStageBusinesses, updateLead, domainOf, setArchived, deleteBusiness, applyBulk, undoBulk, normalizeTag, setStarred } from "../db/businesses";
import { createFilter, deleteFilter, FilterLimit, FilterNameTaken, listFilters } from "../db/filters";
import { listPeople, createPerson, updatePerson, deletePerson, pocsFor } from "../db/people";
import { listActivity, logActivity } from "../db/activity";
import { latestAudit, latestAuditsFor, listAudits } from "../db/audits";
import { diffFindings, type AuditChanges } from "../audit/diff";
import { isStale, urgencyOf } from "../audit/provenance";
import { listServices } from "../db/services";
import { listFitProfiles } from "../db/fit";
import { InvalidSuppression, leadSuppression, suppressLead, suppressedLeadIds } from "../db/suppression";
import { Note, Reason, bad } from "./suppressions";
import { scoreFit } from "../scoring/fit";
import { rankPromising } from "../scoring/promising";
import { bestOffer } from "../services/best-offer";
import { listContacts, contactsFor } from "../db/contacts";
import { draftedIds, isPlaceholderDraft, latestDraft, updateDraftBody, listDrafts, selectDraft, variantsOf } from "../db/drafts";
import { activeReportFor, createReport, otherActiveCount, revokeReports, type ReportRow } from "../db/reports";
import { pickRecipient } from "../recipient";
import { TWEAKS, createManualDraft, draftTaskState, requestDraft, type Tweak } from "../queue/leadDraft"; // also registers the lead.draft task kind
import { cancelTasksFor } from "../queue/db";
import { SITE_REVIEW_KIND } from "../queue/siteReview";
import { checkSpend, PER_LEAD_COST } from "../cost";
import { startFullScan } from "../audit/start";
import { getSettings } from "../db/settings";
import { composeEmail } from "../email/render";
import { reportFor, reportFileName } from "../report/data";
import { htmlToPdf } from "../render/render";
import { renderDoc } from "../report/html";
import { googleAccess, GoogleNotConnected } from "../google/access";
import { ensureFolder, uploadFile } from "../google/api";
import { setGoogleFolder } from "../db/google";

const STATUSES = ["new", "reviewed", "contacted", "replied", "won", "lost", "skip"] as const;

export async function leadRows(db: D1Database, businesses: Business[]) {
  const ids = businesses.map((b) => b.id);
  const [audits, contactMap, pocs, profiles, drafted] = await Promise.all([latestAuditsFor(db, ids), contactsFor(db, ids), pocsFor(db, ids), listFitProfiles(db, { activeOnly: true }), draftedIds(db, ids)]);
  return businesses.map((b) => {
    const audit = audits.get(b.id) ?? null;
    const best = pickRecipient(contactMap.get(b.id) ?? [], domainOf(b.website_url));
    return {
      business: b, score: audit?.score ?? null, health: audit?.health_score ?? null, niche: audit?.niche ?? null,
      topFinding: audit?.findings[0]?.evidence ?? null, topSeverity: audit?.findings[0]?.severity ?? null, topCategory: audit?.findings[0]?.category ?? null,
      hasDraft: drafted.has(b.id),
      offer: audit?.offer ?? null, bestContact: best.contact?.value ?? null, hasEmail: !!best.emailContact || !!pocs.get(b.id)?.email,
      poc: pocs.get(b.id) ? { name: pocs.get(b.id)!.name, email: pocs.get(b.id)!.email } : null,
      partial: audit?.partial ?? false, platform: audit?.platform ?? null, adTags: audit?.ad_tags ?? null, rating: b.rating, reviewCount: b.review_count,
      fit: scoreFit(b, audit, profiles), scan_stage: b.scan_stage,
    };
  });
}

const DEFAULT_LIMIT = 200, MAX_LIMIT = 500;
function intParam(v: string | undefined, def: number, min: number, max: number) {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}

export const leadRoutes = new Hono<{ Bindings: Env }>();

/** The 409 for a drafting/export action on a lead on the suppression list; null when the lead is clear (or unknown, which the route handles). */
async function suppressedResponse(c: any, id: string): Promise<Response | null> {
  const b = await getBusiness(c.env.DB, id);
  const hit = b && (await leadSuppression(c.env.DB, b));
  return hit ? c.json({ error: "suppressed", reason: hit.reason }, 409) : null;
}

leadRoutes.get("/", async (c) => {
  const status = c.req.query("status") as LeadStatus | undefined;
  if (status && !STATUSES.includes(status)) return c.json({ error: "bad status" }, 400);
  const limit = intParam(c.req.query("limit"), DEFAULT_LIMIT, 1, MAX_LIMIT);
  const offset = intParam(c.req.query("offset"), 0, 0, Number.MAX_SAFE_INTEGER);
  const archived = c.req.query("archived") === "1";
  const rawTag = c.req.query("tag");
  const tag = rawTag === undefined || rawTag === "" ? undefined : normalizeTag(rawTag);
  if (tag === null) return c.json({ error: "bad tag" }, 400);
  const starred = c.req.query("starred") === "1";
  return c.json(await leadRows(c.env.DB, await listAllBusinesses(c.env.DB, { status, limit, offset, archived, tag, starred })));
});

// Quick-scanned leads worth a full scan, best first. Registered before /:id so "promising" is not read as an id.
// A lead with no fit is kept (and sorted last), and suppressed leads are left out.
leadRoutes.get("/promising", async (c) => {
  const raw = c.req.query("minFit");
  const minFit = raw === undefined || raw === "" ? undefined : Number(raw);
  if (minFit !== undefined && !(Number.isFinite(minFit) && minFit >= 0 && minFit <= 100)) return c.json({ error: "minFit must be 0-100" }, 400);
  const quick = await listQuickStageBusinesses(c.env.DB);
  const hidden = await suppressedLeadIds(c.env.DB, quick);
  return c.json(rankPromising(await leadRows(c.env.DB, quick.filter((b) => !hidden.has(b.id))), { minFit }));
});

// Batch triage. /bulk itself has no delete action (a delete is not undoable; see /bulk/delete below). Registered (with /filters) before /:id so these paths are not read as ids.
const BulkBody = z.object({
  ids: z.array(z.string().min(1).max(100)).min(1).max(200),
  action: z.enum(["status", "archive", "restore", "tag", "untag", "star", "unstar"]),
  status: z.enum(STATUSES).optional(),
  tag: z.string().max(200).optional(),
});
leadRoutes.post("/bulk", async (c) => {
  const p = BulkBody.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: "invalid" }, 400);
  const { ids, action, status } = p.data;
  if (action === "status") {
    if (!status) return c.json({ error: "status is required" }, 400);
    return c.json(await applyBulk(c.env.DB, ids, { action, status }));
  }
  if (action === "tag" || action === "untag") {
    const tag = normalizeTag(p.data.tag ?? "");
    if (!tag) return c.json({ error: "A tag is 1-32 letters, numbers, spaces, - or _" }, 400);
    return c.json(await applyBulk(c.env.DB, ids, { action, tag }));
  }
  return c.json(await applyBulk(c.env.DB, ids, { action }));
});

leadRoutes.post("/bulk/undo", async (c) => {
  const p = z.object({ undoToken: z.string().min(1).max(100) }).safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: "invalid" }, 400);
  const result = await undoBulk(c.env.DB, p.data.undoToken);
  return result === null ? c.json({ error: "Nothing to undo: it was already undone or took longer than 10 minutes." }, 404) : c.json(result);
});

// Bulk "Mark as" and bulk delete. They are separate from /bulk because neither is undoable with a snapshot: a mark is lifted under
// Suppressions in Settings, and a delete is permanent. Each reports what it did and why the rest were left alone.
const BulkIds = z.object({ ids: z.array(z.string().min(1).max(100)).min(1).max(200) });
leadRoutes.post("/bulk/suppress", async (c) => {
  const p = BulkIds.extend({ reason: Reason, note: Note }).safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: "invalid" }, 400);
  let updated = 0, skipped = 0;
  for (const id of new Set(p.data.ids)) {
    const b = await getBusiness(c.env.DB, id);
    if (!b) { skipped++; continue; }
    try {
      const added = await suppressLead(c.env.DB, b, { reason: p.data.reason, note: p.data.note });
      // A lead already on the list keeps its own reason, so it is counted as left alone and not logged again.
      if (added > 0) { await logActivity(c.env.DB, id, "suppressed", [p.data.reason, p.data.note].filter(Boolean).join(": ")); updated++; } else skipped++;
    } catch (e) {
      if (e instanceof InvalidSuppression) { skipped++; continue; } // no website or place ID to match on
      throw e;
    }
  }
  return c.json({ updated, skipped });
});

leadRoutes.post("/bulk/delete", async (c) => {
  const p = BulkIds.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: "invalid" }, 400);
  let deleted = 0, keptStarred = 0, keptRecords = 0, missing = 0;
  for (const id of new Set(p.data.ids)) {
    const b = await getBusiness(c.env.DB, id);
    if (!b) { missing++; continue; }
    if (b.starred_at) { keptStarred++; continue; } // like a bulk archive, a delete never sweeps up a starred lead
    const refused = await deleteLeadChecked(c.env, id);
    if (!refused) deleted++; else if (refused.status === 404) missing++; else keptRecords++;
  }
  return c.json({ deleted, skipped: keptStarred + keptRecords + missing, keptStarred, keptRecords });
});

// Saved list filters: `query` is the leads page's serialized filter state, opaque to the server.
const FilterBody = z.object({ name: z.string().trim().min(1).max(60), query: z.string().max(2000) });
leadRoutes.get("/filters", async (c) => c.json(await listFilters(c.env.DB)));
leadRoutes.post("/filters", async (c) => {
  const p = FilterBody.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: "A name of 1-60 characters is required." }, 400);
  try { return c.json(await createFilter(c.env.DB, p.data), 201); }
  catch (e) {
    if (e instanceof FilterNameTaken) return c.json({ error: "A saved filter with that name already exists." }, 409);
    if (e instanceof FilterLimit) return c.json({ error: "You can keep up to 50 saved filters. Delete one first." }, 400);
    throw e;
  }
});
leadRoutes.delete("/filters/:id", async (c) =>
  (await deleteFilter(c.env.DB, c.req.param("id"))) ? c.json({ ok: true }) : c.json({ error: "not found" }, 404));

leadRoutes.get("/:id", async (c) => {
  const id = c.req.param("id");
  let business = await getBusiness(c.env.DB, id);
  if (!business) return c.json({ error: "not found" }, 404);
  if (business.lead_status === "new") business = await updateLead(c.env.DB, id, { leadStatus: "reviewed" });
  const [recent, contacts, draft, people, activity, profiles] = await Promise.all([listAudits(c.env.DB, id, 2), listContacts(c.env.DB, id),
    latestDraft(c.env.DB, id), listPeople(c.env.DB, id), listActivity(c.env.DB, id), listFitProfiles(c.env.DB, { activeOnly: true })]);
  const [audit = null, previous] = recent;
  let changes: AuditChanges | null = null;
  if (audit && previous) {
    const d = diffFindings(previous.findings, audit.findings);
    changes = { since: previous.created_at, added: d.added, resolved: d.resolved, unchangedCount: d.unchanged.length };
  }
  const hit = await leadSuppression(c.env.DB, business);
  const toContact = draft?.to_contact_id ? contacts.find((x) => x.id === draft.to_contact_id) ?? null : null;
  const variants = draft ? await variantsOf(c.env.DB, draft) : [];
  // `stale` is derived per request (it depends on now), so it rides on the response, never on the stored finding.
  const now = new Date();
  const shown = audit && { ...audit, findings: audit.findings.map((f) => ({ ...f, stale: isStale(f, audit.created_at, now) })) };
  // Matched on the stale-flagged findings so `because` carries each finding's `stale` for the evidence badge.
  const best_offer = shown ? bestOffer(shown.findings, await listServices(c.env.DB, { activeOnly: true }), shown.offer) : null;
  // True while Claude has not reviewed the latest audit yet: its site.review task (keyed by the audit id) is still open.
  const reviewPending = !!audit && !!(await c.env.DB.prepare(`SELECT 1 AS x FROM claude_tasks WHERE kind = ? AND dedupe_key = ? AND status IN ('pending','claimed')`).bind(SITE_REVIEW_KIND, audit.id).first());
  return c.json({ business, audit: shown, reviewPending, contacts, draft, draftPlaceholder: !!draft && isPlaceholderDraft(draft), variants, toContact, people, activity, changes, urgency: audit ? urgencyOf(audit.findings) : 0, best_offer,
    fit: scoreFit(business, audit, profiles), suppressed: hit ? { reason: hit.reason, note: hit.note } : null });
});

// Screenshots live in the private R2 bucket; serve the latest audit's copy behind the app's auth.
leadRoutes.get("/:id/screenshot/:which{desktop|mobile}", async (c) => {
  const audit = await latestAudit(c.env.DB, c.req.param("id"));
  const key = audit?.screenshots[c.req.param("which") as "desktop" | "mobile"];
  const obj = key ? await c.env.RAW.get(key) : null;
  if (!obj) return c.json({ error: "not found" }, 404);
  return new Response(obj.body, { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" } });
});

// Client-facing audit deck: HTML to view/print, PDF to download (needs Browser Rendering).
leadRoutes.get("/:id/report.html", async (c) => {
  const r = await reportFor(c.env, c.req.param("id"));
  if (!r) return c.json({ error: "No audit yet" }, 404);
  return c.html(r.html);
});
leadRoutes.get("/:id/report.pdf", async (c) => {
  if (!c.env.BROWSER) return c.json({ error: "PDF export needs the Browser Rendering binding" }, 501);
  const id = c.req.param("id");
  const r = await reportFor(c.env, id);
  if (!r) return c.json({ error: "No audit yet" }, 404);
  const pdf = await htmlToPdf(c.env.BROWSER, r.html);
  await logActivity(c.env.DB, id, "export", "Downloaded audit PDF");
  return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf",
    "content-disposition": `attachment; filename="${reportFileName(r.data.business.name, "pdf")}"` } });
});

// Exports to the connected Google account (Drive only; outreach email goes through sequences and approvals).
async function exportGuard(c: any, fn: () => Promise<Response>) {
  try { return await fn(); }
  catch (e) {
    if (e instanceof GoogleNotConnected) return c.json({ error: e.message }, 400);
    return c.json({ error: (e as Error).message }, 502);
  }
}

leadRoutes.post("/:id/drive", (c) => exportGuard(c, async () => {
  const id = c.req.param("id");
  const blocked = await suppressedResponse(c, id);
  if (blocked) return blocked;
  const r = await reportFor(c.env, id);
  if (!r) return c.json({ error: "No audit yet" }, 404);
  const { token, row } = await googleAccess(c.env, new URL(c.req.url).origin);
  const folder = await ensureFolder(fetch, token, row.folder_id, "Site Search reports");
  if (folder !== row.folder_id) await setGoogleFolder(c.env.DB, folder);
  const name = r.data.business.name;
  const draft = await latestDraft(c.env.DB, id);
  const email = draft && !isPlaceholderDraft(draft) ? composeEmail(await getSettings(c.env.DB), draft) : null;
  const doc = await uploadFile(fetch, token, { name: `${name} – website audit & proposal`, parents: [folder], mimeType: "application/vnd.google-apps.document" },
    { type: "text/html", bytes: renderDoc(r.data, email ? { subject: email.subject, body: email.text } : null) });
  let pdfUrl: string | null = null;
  if (c.env.BROWSER) {
    const pdf = await uploadFile(fetch, token, { name: reportFileName(name, "pdf"), parents: [folder] },
      { type: "application/pdf", bytes: await htmlToPdf(c.env.BROWSER, r.html) });
    pdfUrl = pdf.webViewLink;
  }
  await logActivity(c.env.DB, id, "export", "Saved audit to Google Drive");
  return c.json({ ok: true, docUrl: doc.webViewLink, pdfUrl });
}));

const nullableUrl = z.string().trim().max(500).nullable().transform((v) => v || null)
  .refine((v) => v === null || /^(https?:\/\/)?[^\s/]+\.[^\s]+$/i.test(v), "invalid url");
const PatchLead = z.object({
  leadStatus: z.enum(STATUSES).optional(), notes: z.string().max(5000).optional(),
  followUpAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  dealValue: z.number().min(0).max(10_000_000).nullable().optional(),
  websiteUrl: nullableUrl.optional(),
  starred: z.boolean().optional(),
});
leadRoutes.patch("/:id", async (c) => {
  const p = PatchLead.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "invalid" }, 400);
  const id = c.req.param("id");
  const before = await getBusiness(c.env.DB, id);
  if (!before) return c.json({ error: "not found" }, 404);
  // Before updateLead, whose return value is the lead as it stands after every change in this request.
  if (p.data.starred !== undefined && (await setStarred(c.env.DB, id, p.data.starred))?.changed)
    await logActivity(c.env.DB, id, p.data.starred ? "starred" : "unstarred");
  const after = await updateLead(c.env.DB, id, p.data);
  if (p.data.leadStatus && p.data.leadStatus !== before.lead_status) await logActivity(c.env.DB, id, "status", `${before.lead_status} → ${p.data.leadStatus}`);
  if (p.data.websiteUrl !== undefined && p.data.websiteUrl !== before.website_url) await logActivity(c.env.DB, id, "website", p.data.websiteUrl ?? "removed");
  return c.json(after);
});

leadRoutes.post("/:id/archive", async (c) => {
  const id = c.req.param("id");
  if (!(await getBusiness(c.env.DB, id))) return c.json({ error: "not found" }, 404);
  const { archived } = await c.req.json<{ archived?: boolean }>().catch(() => ({ archived: undefined }));
  const b = await setArchived(c.env.DB, id, archived !== false);
  await logActivity(c.env.DB, id, b.archived_at ? "archived" : "restored");
  return c.json(b);
});

/** A note on the lead's timeline: what was said or what to do next. Shown in the Activity tab. */
const NOTE_MAX = 2000;
leadRoutes.post("/:id/notes", async (c) => {
  const id = c.req.param("id");
  if (!(await getBusiness(c.env.DB, id))) return c.json({ error: "not found" }, 404);
  const body = await c.req.json<{ text?: unknown }>().catch(() => ({} as { text?: unknown }));
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text || text.length > NOTE_MAX) return c.json({ error: `A note is 1 to ${NOTE_MAX} characters.` }, 400);
  await logActivity(c.env.DB, id, "note", text);
  return c.json({ ok: true }, 201);
});

const SuppressLead = z.object({ reason: Reason, note: Note });
leadRoutes.post("/:id/suppress", async (c) => {
  const p = SuppressLead.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: bad(p.error) }, 400);
  const id = c.req.param("id");
  const b = await getBusiness(c.env.DB, id);
  if (!b) return c.json({ error: "not found" }, 404);
  let added: number;
  try { added = await suppressLead(c.env.DB, b, p.data); }
  catch (e) {
    if (e instanceof InvalidSuppression) return c.json({ error: e.message }, 400);
    throw e;
  }
  // Rows that already existed keep their own reason, so only a real change is logged.
  if (added > 0) await logActivity(c.env.DB, id, "suppressed", [p.data.reason, p.data.note].filter(Boolean).join(": "));
  const hit = await leadSuppression(c.env.DB, b);
  return c.json({ ok: true, added, suppressed: hit ? { reason: hit.reason, note: hit.note } : null });
});

/** Deletes one lead unless something we must keep hangs off it. Returns null on success, else why it stayed. Shared by the single and bulk delete. */
async function deleteLeadChecked(env: Env, id: string): Promise<{ status: 404 | 409; error: string } | null> {
  if (!(await getBusiness(env.DB, id))) return { status: 404, error: "not found" };
  // A sent or signed proposal is a record we keep (e-signature retention): the lead stays while one exists.
  if (await hasNonDraftDocument(env.DB, id)) return { status: 409, error: "this lead has signed documents" };
  // An onboarding is kept the same way: it hangs off the lead and its deal, so the lead is archived, not deleted.
  if (await hasOnboarding(env.DB, id)) return { status: 409, error: "this lead has an onboarding" };
  // So is a project (with its tasks, time and change orders): the lead is archived, never deleted.
  if (await hasProject(env.DB, id)) return { status: 409, error: "this lead has a project" };
  // And a site record (with its access checklist): the lead is archived, never deleted.
  if (await hasSite(env.DB, id)) return { status: 409, error: "this lead has a site record" };
  await deleteBusiness(env.DB, id, env.RAW);
  await cancelTasksFor(env.DB, "lead", id); // Claude work still queued for this lead (an AI review, say) is closed, so nobody does it
  return null;
}

leadRoutes.delete("/:id", async (c) => {
  const refused = await deleteLeadChecked(c.env, c.req.param("id"));
  return refused ? c.json({ error: refused.error }, refused.status) : c.json({ ok: true });
});

const PersonBody = z.object({
  name: z.string().trim().min(1).max(120), role: z.string().trim().max(120).nullable().optional(),
  email: z.string().trim().email().max(200).nullable().optional().or(z.literal("").transform(() => null)),
  phone: z.string().trim().max(40).nullable().optional(), linkedin: z.string().trim().max(300).nullable().optional(),
  source: z.enum(["manual", "site"]).optional(), is_poc: z.boolean().optional(),
});
leadRoutes.post("/:id/people", async (c) => {
  const id = c.req.param("id");
  if (!(await getBusiness(c.env.DB, id))) return c.json({ error: "not found" }, 404);
  const p = PersonBody.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "invalid" }, 400);
  return c.json(await createPerson(c.env.DB, id, p.data), 201);
});
leadRoutes.patch("/:id/people/:pid", async (c) => {
  const p = PersonBody.partial().safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "invalid" }, 400);
  const r = await updatePerson(c.env.DB, c.req.param("id"), c.req.param("pid"), p.data);
  return r ? c.json(r) : c.json({ error: "not found" }, 404);
});
leadRoutes.delete("/:id/people/:pid", async (c) =>
  (await deletePerson(c.env.DB, c.req.param("id"), c.req.param("pid"))) ? c.json({ ok: true }) : c.json({ error: "not found" }, 404));

const PatchDraft = z.object({ subject: z.string().min(1).max(300), body: z.string().min(1).max(5000), include_footer: z.boolean().optional() });
leadRoutes.patch("/:id/draft", async (c) => {
  const p = PatchDraft.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "invalid" }, 400);
  const d = await latestDraft(c.env.DB, c.req.param("id"));
  if (!d) return c.json({ error: "no draft" }, 404);
  await updateDraftBody(c.env.DB, d.id, p.data);
  return c.json({ ok: true });
});

// The email exactly as it will be sent: body, signature, optional footer. Stateless, so the editor can preview unsaved edits.
leadRoutes.post("/:id/draft/preview", async (c) => {
  const p = PatchDraft.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "invalid" }, 400);
  return c.json(composeEmail(await getSettings(c.env.DB), { include_footer: true, ...p.data }));
});

// Picking a variant (or an earlier version) makes it the lead's current draft.
leadRoutes.post("/:id/draft/select", async (c) => {
  const { draftId } = await c.req.json<{ draftId?: string }>().catch(() => ({ draftId: undefined }));
  if (!draftId) return c.json({ error: "invalid" }, 400);
  const id = c.req.param("id");
  const d = await selectDraft(c.env.DB, id, draftId);
  if (!d) return c.json({ error: "not found" }, 404);
  return c.json({ ...d, variants: await variantsOf(c.env.DB, d) });
});

const Regenerate = z.object({
  steeringNote: z.string().max(1000).optional(),
  focus: z.array(z.number().int().min(0).max(200)).max(10).optional(),
  croFocus: z.array(z.string().min(1).max(64)).max(10).optional(),
  tone: z.enum(["friendly_local", "consultative", "direct", "formal"]).nullable().optional(),
  purpose: z.literal("freelance").optional(),
  tweak: z.enum(Object.keys(TWEAKS) as [Tweak, ...Tweak[]]).optional(),
});
// Asking for a draft queues it for Claude (the next queue session writes it) and answers at once. A second ask while one is queued gets that task back.
leadRoutes.post("/:id/regenerate", async (c) => {
  const blocked = await suppressedResponse(c, c.req.param("id"));
  if (blocked) return blocked;
  const p = Regenerate.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "invalid" }, 400);
  try {
    const r = await requestDraft(c.env.DB, c.req.param("id"), {
      steeringNote: p.data.steeringNote?.trim() || null, focus: p.data.focus, croFocus: p.data.croFocus, tone: p.data.tone,
      purpose: p.data.purpose, tweak: p.data.tweak,
    });
    return c.json({ queued: true, taskId: r.taskId }, 202);
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400);
  }
});

// Whether this lead's draft is waiting for Claude, so the composer can say so and poll.
leadRoutes.get("/:id/draft-status", async (c) => {
  const id = c.req.param("id");
  if (!(await getBusiness(c.env.DB, id))) return c.json({ error: "not found" }, 404);
  return c.json(await draftTaskState(c.env.DB, id));
});

// "Write it myself": an editable placeholder draft with nothing from Claude in it, for a lead that has none yet (a lead that has one gets it back).
leadRoutes.post("/:id/draft/manual", async (c) => {
  const blocked = await suppressedResponse(c, c.req.param("id"));
  if (blocked) return blocked;
  try {
    const { draft: d, created } = await createManualDraft(c.env.DB, c.req.param("id"));
    return c.json({ ...d, variants: await variantsOf(c.env.DB, d) }, created ? 201 : 200);
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400);
  }
});

leadRoutes.get("/:id/drafts", async (c) => c.json(await listDrafts(c.env.DB, c.req.param("id"))));

leadRoutes.post("/:id/reaudit", async (c) => {
  const id = c.req.param("id");
  if (!(await getBusiness(c.env.DB, id))) return c.json({ error: "not found" }, 404);
  const { reason } = await c.req.json<{ reason?: string }>().catch(() => ({ reason: undefined }));
  const spend = await checkSpend(c.env.DB, PER_LEAD_COST);
  if (!spend.ok) return c.json({ error: "spend limit", ...spend }, 402);
  await c.env.LEAD_WORKFLOW.create({ id: `reaudit-${id}-${Date.now()}`, params: { businessId: id, searchId: null, forceDraft: true } });
  await logActivity(c.env.DB, id, reason?.trim() ? "score_flagged" : "reaudit", reason?.trim().slice(0, 500) || null);
  return c.json({ ok: true }, 202);
});

// Pays for the rest of a quick-scanned lead (screenshots, PageSpeed, AI review, draft). Any lead may be re-run this way;
// the draft step skips a suppressed lead itself, so there is no suppression check here.
leadRoutes.post("/:id/full-scan", async (c) => {
  const r = await startFullScan(c.env, c.req.param("id"));
  if (r.ok) return c.json({ ok: true }, 202);
  return c.json(r.status === 402 ? { error: r.error, ...r.spend } : { error: r.error }, r.status);
});

const reportView = (r: ReportRow) => ({ token: r.token, url: `/r/${r.token}`, expiresAt: r.expires_at });

leadRoutes.post("/:id/report", async (c) => {
  const id = c.req.param("id");
  const blocked = await suppressedResponse(c, id);
  if (blocked) return blocked;
  const audit = (await getBusiness(c.env.DB, id)) ? await latestAudit(c.env.DB, id) : null;
  if (!audit) return c.json({ error: "not found" }, 404);
  const existing = await activeReportFor(c.env.DB, id, audit.id);
  if (existing) return c.json(reportView(existing));
  return c.json(reportView(await createReport(c.env.DB, id, audit.id)), 201);
});

leadRoutes.get("/:id/report", async (c) => {
  const id = c.req.param("id");
  const audit = await latestAudit(c.env.DB, id);
  const report = audit ? await activeReportFor(c.env.DB, id, audit.id) : null;
  return c.json({ report: report ? reportView(report) : null, otherActive: await otherActiveCount(c.env.DB, id, report?.token ?? null) });
});

leadRoutes.delete("/:id/report", async (c) => {
  await revokeReports(c.env.DB, c.req.param("id"));
  return c.json({ ok: true });
});

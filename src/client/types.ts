import type { AdTag } from "../worker/adTagTypes";
export { AD_TAG_LABEL } from "../worker/adTagTypes";
export type { AdTag };
export type LeadStatus = "new" | "reviewed" | "contacted" | "replied" | "won" | "lost" | "skip";
export interface Business { id: string; name: string; category: string | null; address: string | null; phone: string | null;
  website_url: string | null; maps_url: string | null; lead_status: LeadStatus; notes: string | null; contacted_at: string | null; last_error: string | null;
  rating: number | null; review_count: number | null; archived_at: string | null; follow_up_at: string | null; deal_value: number | null; created_at: string;
  scan_stage: ScanStage; tags: string[];
  /** When the lead was starred, or null. */
  starred_at: string | null; }
/** 'quick' = crawled and scored only; 'full' = also screenshots, PageSpeed, AI review and a draft. */
export type ScanStage = "quick" | "full";
export interface LeadRow { business: Business; score: number | null; health: number | null; niche: string | null; topFinding: string | null;
  /** Severity and category of `topFinding` (the audit's first finding), null when there is no audit. */
  topSeverity: Severity | null; topCategory: AuditCategory | "site" | null; hasDraft: boolean; offer: string | null;
  bestContact: string | null; hasEmail: boolean; partial: boolean; poc: { name: string; email: string | null } | null;
  platform: string | null; adTags: AdTag[] | null; rating: number | null; reviewCount: number | null; fit: FitResult; scan_stage: ScanStage; }

export type AuditCategory = "design" | "content" | "cro" | "mobile" | "speed" | "technical";
export type Severity = "critical" | "important" | "nice";
export interface Finding { code: string; category: AuditCategory | "site"; severity: Severity; points: number; evidence: string; recommendation: string; source: "rule" | "ai";
  observed_at?: string; confidence?: "high" | "medium" | "low"; stale?: boolean; }
export interface AuditChanges { since: string; added: Finding[]; resolved: Finding[]; unchangedCount: number; }
export interface AiReview {
  niche: string; value_proposition: string; scores: Record<"design" | "content" | "cro" | "mobile", number>;
  summaries: Record<"design" | "content" | "cro" | "mobile", string>; strengths: string[]; niche_checklist: { item: string; present: boolean }[];
}
export interface Audit {
  id: string; score: number; health_score: number | null; niche: string | null; offer: string; partial: boolean; site_status: string;
  findings: Finding[]; created_at: string; category_scores: Partial<Record<AuditCategory, number>>; ai_review: AiReview | null;
  screenshots: { desktop: string | null; mobile: string | null }; site_links: Record<string, string>; pagespeed_mobile: number | null;
  platform: string | null; seo_score: number | null; accessibility_score: number | null; mail_warning: string | null;
  /** null = the site was not crawled; [] = crawled, no ad tags found. */
  ad_tags: AdTag[] | null;
}
export interface Contact { id: string; type: string; value: string; source_url: string | null; person_name: string | null; role: string | null; }
export interface Person { id: string; name: string; role: string | null; email: string | null; phone: string | null; linkedin: string | null; source: "manual" | "site"; is_poc: boolean; }
export interface Activity { id: string; kind: string; detail: string | null; created_at: string; }

export const CATEGORY_LABEL: Record<AuditCategory | "site", string> = {
  design: "Design & UX", content: "Content", cro: "Conversion", mobile: "Mobile", speed: "Speed", technical: "Technical & SEO", site: "Website",
};
export const CATEGORY_ORDER: AuditCategory[] = ["design", "content", "cro", "mobile", "speed", "technical"];
export const OFFER_LABEL: Record<string, string> = {
  new_site: "New website", performance: "Speed & mobile fix", care_plan: "Care plan", seo_basics: "SEO basics", conversion: "Conversion refresh",
};
export const NICHE_LABEL: Record<string, string> = {
  restaurant: "Restaurant", trades: "Home services", medical: "Medical & wellness", professional: "Professional / B2B", retail: "Retail",
  education: "Education", fitness_beauty: "Fitness & beauty", nonprofit_community: "Nonprofit & community", general: "Local business",
};
export interface Search { id: string; location: string; business_type: string; radius_km?: number; max_results: number; status: "running" | "done" | "failed";
  error: string | null; fetch_attempts: number; found_count: number; processed_count: number; created_at: string; new_only: 0 | 1; quick_scan: 0 | 1; }
export const STATUSES: LeadStatus[] = ["new", "reviewed", "contacted", "replied", "won", "lost", "skip"];
export interface Radar { id: string; location: string; business_type: string; radius_km?: number; max_results: number; interval_days: number;
  enabled: 0 | 1; next_run_at: string; last_run_at: string | null; last_search_id: string | null; last_error: string | null; created_at: string;
  newLeadCount: number; lastSearchStatus: Search["status"] | null; }

export interface Service {
  id: string; key: string; name: string; category: string; summary: string; deliverables: string[]; prerequisites: string[];
  first_engagement: string | null; finding_codes: string[]; finding_categories: AuditCategory[];
  is_specialty: boolean; active: boolean; sort: number;
}
/** What GET /api/leads/:id returns as `best_offer`; `because` findings carry the per-request `stale` flag. */
export interface BestOffer { service: Service; because: Finding[]; legacyOffer: string | null; }

export type Platform = "wix" | "squarespace" | "godaddy" | "wordpress" | "weebly" | "shopify" | "webflow" | "other";
export interface FitProfile {
  id: string; name: string; service_key: string; industries: string[]; geos: string[]; platforms: Platform[];
  min_reviews: number | null; min_rating: number | null; active: boolean;
}
/** `fit` on each lead list row and on GET /api/leads/:id; null when no active profile defines a criterion. */
export interface FitResult { fit: number | null; profile: { id: string; name: string; service_key: string } | null; matched: string[]; missing: string[]; }

export type SuppressionReason = "client" | "opt_out" | "competitor" | "active_deal" | "other";
export interface Suppression { id: string; kind: "domain" | "place_id"; value: string; reason: SuppressionReason; note: string | null; created_at: string; }
export type DncKind = "email" | "domain" | "name";
export type DncReason = "client" | "opt_out" | "competitor" | "active_deal" | "bounced" | "webfor" | "other";
/** GET /api/do-not-contact: addresses, domains and company names outreach never writes to. */
export interface DoNotContact { id: string; kind: DncKind; value: string; reason: DncReason; note: string | null; created_at: string; }
/** `suppressed` on GET /api/leads/:id: the reason and note of the list entry this lead matches, or null. */
export interface LeadSuppression { reason: SuppressionReason; note: string | null; }

/** POST /api/import/preview and /commit. */
export type ImportKind = "new" | "exact" | "ambiguous" | "duplicate_in_file" | "suppressed" | "invalid";
export interface ImportRowData { name: string; url: string | null; address?: string | null; phone?: string | null; category?: string | null; source: string }
export interface ImportCandidate { id: string; name: string; domain: string | null; website_url: string | null; address: string | null; lead_status: LeadStatus; archived_at: string | null }
export interface ImportPreviewRow {
  index: number; line: number; row: ImportRowData; kind: ImportKind; reason?: string; candidates: ImportCandidate[];
  /** True when the name was taken from the web address because none was given. */
  nameDerived?: boolean;
}
export interface ImportCommitResult {
  created: number; linked: number; alreadyExisted: number; skipped: number; auditsQueued: number; searchId: string | null;
  refused: { index: number; name: string; reason: string }[];
  failures: { index: number; name: string; error: string; kind: "row" | "audit" }[];
  leads: { index: number; id: string; name: string; outcome: "created" | "linked" | "existing" }[];
  warnings?: string[];
}

/** POST /api/leads/bulk. Delete and Mark as are separate, non-undoable endpoints (see BulkMarkResult, BulkDeleteResult). */
export type BulkAction = "status" | "archive" | "restore" | "tag" | "untag" | "star" | "unstar";
/** `keptStarred`: starred leads a bulk archive left alone (they are also counted in `skipped`). */
export interface BulkResult { updated: number; skipped: number; keptStarred?: number; undoToken: string | null; }
/** POST /api/leads/bulk/suppress: `updated` leads were marked; `skipped` were already marked, gone, or have no website or place ID to match on. */
export interface BulkMarkResult { updated: number; skipped: number; }
/** POST /api/leads/bulk/delete: starred leads and leads with signed documents, an onboarding, a project or a site record are kept. */
export interface BulkDeleteResult { deleted: number; skipped: number; keptStarred: number; keptRecords: number; }
/** POST /api/leads/bulk/undo: `skipped` leads were edited since the bulk change and were left alone. */
export interface UndoResult { restored: number; skipped: number; }
export interface SavedFilter { id: string; name: string; query: string; created_at: string; }

export type TodayKind = "follow_up_due" | "draft_unsent" | "stalled_deal" | "starred_idle" | "promising_quick_scan" | "proposal_follow_up" | "onboarding_attention" | "project_attention" | "billing_attention" | "access_missing" | "site_incident" | "care_edit_hours" | "seo_waiting" | "ladder_due";
/** One thing to do today (GET /api/today). `id` is `${kind}:${businessId}`; `due` is set for follow-ups only. */
export interface TodayItem { id: string; kind: TodayKind; businessId: string; businessName: string; reason: string; due: string | null; priority: number; }

/** GET /api/outreach: the leads in one outreach queue with each one's current draft, and the size of every queue. */
export interface OutreachCounts { drafts: number; followups: number; contacted: number; replied: number; freelance: number }
export type OutreachView = "drafts" | "followups" | "contacted" | "replied";

/** GET /api/mailboxes. The password is a Worker secret and never travels; `passwordSet` only says whether it exists. */
export type MailboxKey = "outreach" | "main";
export interface Mailbox {
  key: MailboxKey; enabled: 0 | 1;
  smtp_host: string; smtp_port: number; imap_host: string; imap_port: number;
  username: string; from_email: string; from_name: string;
  warmup_started_at: string | null; last_sync_at: string | null; last_sync_error: string | null;
  passwordSet: boolean;
}

export type CampaignStatus = "testing" | "active" | "archived";
export type StepKind = "email" | "call" | "checkin";
export type OffsetKind = "business" | "calendar";
/** GET /api/campaigns/:id (the list has no `steps`). */
export interface Campaign {
  id: string; name: string; niche: string; region: string; towns: string[];
  status: CampaignStatus; est_job_value_usd: number | null; created_at: string;
  video_email: 0 | 1;
  steps?: SequenceStep[];
}
export interface SequenceStep {
  id: string; campaign_id: string; idx: number; kind: StepKind;
  offset_days: number; offset_kind: OffsetKind; subject: string; variants: string[];
  /** 'draft': the body is written per lead from its draft (Email 1), so there are no variants to edit. */
  body_source: "variants" | "draft";
}

import type { AdTag } from "./adTagTypes";
export type LeadStatus = "new" | "reviewed" | "contacted" | "replied" | "won" | "lost" | "skip";
export type SiteStatus = "ok" | "no_website" | "unreachable" | "parked" | "blocked";
// Detected site builder. Audit.platform is null when the site was not crawled; "other" means crawled but unrecognised.
export type Platform = "wix" | "squarespace" | "godaddy" | "wordpress" | "weebly" | "shopify" | "webflow" | "other";
export type Offer = "new_site" | "performance" | "care_plan" | "seo_basics" | "conversion";
export type AuditCategory = "design" | "content" | "cro" | "mobile" | "speed" | "technical";
export type Severity = "critical" | "important" | "nice";
export type FindingCode =
  | "slow_mobile" | "meh_mobile" | "slow_lcp" | "layout_shift" | "not_mobile_friendly" | "no_viewport"
  | "mobile_overflow" | "small_text_mobile"
  | "old_copyright" | "stale_content" | "past_events" | "thin_homepage" | "missing_niche_page" | "dated_build"
  | "no_contact_path" | "no_cta" | "no_phone_visible" | "no_click_to_call" | "no_social_proof" | "no_nav" | "no_footer"
  | "broken_links" | "no_https" | "no_title_or_meta" | "no_h1" | "no_schema" | "no_local_schema" | "no_open_graph" | "images_missing_alt"
  | "low_seo_score" | "low_accessibility" | "no_sitemap" | "mixed_content" | "no_https_redirect" | "no_email_auth"
  | "no_website" | "site_unreachable" | "site_parked"
  | `ai_${string}`;

export interface Finding {
  code: FindingCode;
  category: AuditCategory | "site";
  severity: Severity;
  /** Points deducted from the category score (rule findings) or 0 for AI observations already reflected in its score. */
  points: number;
  evidence: string;
  recommendation: string;
  source: "rule" | "ai";
  /** ISO time the finding was observed. Optional: audits stored before provenance have none. */
  observed_at?: string;
  confidence?: "high" | "medium" | "low";
}

/** Kinds of page a business site may link to; used for niche checks and lead links. */
export type PageKind =
  | "contact" | "about" | "services" | "menu" | "pricing" | "careers" | "team" | "blog" | "events"
  | "locations" | "booking" | "portfolio" | "testimonials" | "faq" | "shop";

export type CategoryScores = Partial<Record<AuditCategory, number>>;

export interface AiReview {
  niche: string;
  value_proposition: string;
  scores: { design: number; content: number; cro: number; mobile: number };
  summaries: { design: string; content: string; cro: string; mobile: string };
  strengths: string[];
  niche_checklist: { item: string; present: boolean }[];
  findings: { category: AuditCategory; severity: Severity; title: string; evidence: string; recommendation: string }[];
}

export interface Listing {
  placeId: string | null;
  name: string;
  category: string | null;
  address: string | null;
  phone: string | null;
  websiteUrl: string | null;
  mapsUrl: string | null;
  rating: number | null;
  reviewCount: number | null;
}

export interface Search {
  id: string; location: string; business_type: string; radius_km: number; max_results: number;
  status: "running" | "done" | "failed"; error: string | null; // while running, error is the last listing-fetch failure being retried
  fetch_attempts: number; // listing-fetch attempts that failed and were retried
  found_count: number; processed_count: number; created_at: string;
  new_only: 0 | 1; // Radar-started: only businesses never audited get the per-lead pipeline
  quick_scan: 0 | 1; // its leads run the quick stage (no render, PageSpeed, AI review or draft); Radar searches never set it
  campaign_id: string | null; // set when a campaign's run-searches started it
}

/** How far a lead's audit has been paid for: 'quick' is crawl + score only, 'full' adds screenshots, PageSpeed, AI review and a draft. */
export type ScanStage = "quick" | "full";

/** A thing the user sells. finding_codes/finding_categories say which audit evidence points at it (a trailing * in a code is a prefix wildcard). */
export interface Service {
  id: string; key: string; name: string; category: string; summary: string;
  deliverables: string[]; prerequisites: string[]; first_engagement: string | null;
  finding_codes: string[]; finding_categories: AuditCategory[];
  is_specialty: boolean; active: boolean; sort: number;
}

/** A kind of client the user wants for a service. Only the criteria that are set count toward fit. */
export interface FitProfile {
  id: string; name: string; service_key: string; industries: string[]; geos: string[]; platforms: Platform[];
  min_reviews: number | null; min_rating: number | null; active: boolean;
}
/** Best profile's score. `fit` is null when no active profile defines a criterion. Never depends on site health. */
export interface FitResult {
  fit: number | null; profile: { id: string; name: string; service_key: string } | null; matched: string[]; missing: string[];
}

export interface Radar {
  id: string; location: string; business_type: string; radius_km: number; max_results: number;
  interval_days: number; enabled: 0 | 1; next_run_at: string; last_run_at: string | null;
  last_search_id: string | null; last_error: string | null; claimed_at: string | null; created_at: string;
}

export interface Business {
  id: string; place_id: string | null; domain: string | null; name: string; category: string | null;
  address: string | null; phone: string | null; website_url: string | null; maps_url: string | null;
  rating: number | null; review_count: number | null; first_seen_search_id: string | null;
  lead_status: LeadStatus; notes: string | null; contacted_at: string | null; last_error: string | null;
  created_at: string; archived_at: string | null; follow_up_at: string | null; deal_value: number | null;
  scan_stage: ScanStage;
  /** When the lead was starred, or null. Starred leads sort first and are exempt from the quality filters and from bulk archive. */
  starred_at: string | null;
  /** Free-form labels: lowercase, at most 20, each at most 32 characters. Stored as JSON, parsed on read. */
  tags: string[];
}

export interface PersonInput {
  name: string; role?: string | null; email?: string | null; phone?: string | null; linkedin?: string | null;
  source?: "manual" | "site"; is_poc?: boolean;
}
export interface Person {
  id: string; business_id: string; name: string; role: string | null; email: string | null; phone: string | null;
  linkedin: string | null; source: "manual" | "site"; is_poc: boolean; created_at: string;
}

export const ACTIVITY_KINDS = [
  "status", "archived", "restored", "website", "reaudit", "score_flagged", "export", "draft", "cro_audit", "suppressed", "import", "bulk",
  "today_done", "snoozed", "starred", "unstarred", "note", "email_sent", "email_reply", "email_bounce",
  "video_watch", "deal_created", "deal_moved", "booked", "booking_cancelled", "call_prep",
  "call_recap", "followup_booked", "proposal_sent", "proposal_viewed", "proposal_signed", "proposal_void", "deposit_paid",
  "onboarding_started", "onboarding_welcome", "onboarding_submitted", "onboarding_received", "onboarding_waiting", "onboarding_resumed",
  "project_started", "project_milestone", "project_done", "change_order_sent", "change_order_signed", "change_order_paid", "change_order_void", "change_order_declined",
  "invoice_sent", "invoice_paid", "billing_hold_placed", "site_added", "access_changed", "site_changed", "meeting_recorded",
  "site_down", "site_back", "domain_expiring", "care_updated", "care_rolled_back", "care_report_sent",
  "seo_report_sent", "seo_baseline",
  "grade_set", "ladder_sent", "auto_approved", "studio_posted",
  "traffic_linked", "strategy_sent",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export interface Activity { id: string; business_id: string; kind: ActivityKind; detail: string | null; created_at: string; }

export interface Audit {
  id: string; business_id: string; created_at: string; site_status: SiteStatus; partial: boolean;
  pagespeed_mobile: number | null; lcp_ms: number | null; cls: number | null; mobile_friendly: boolean | null;
  https: boolean | null; has_title: boolean | null; has_meta_description: boolean | null;
  has_contact_form: boolean | null; copyright_year: number | null; latest_content_date: string | null;
  broken_link_count: number | null;
  /** Opportunity score (0-100, higher = better lead). Kept in `score` so existing sorting keeps working. */
  score: number; offer: Offer; findings: Finding[]; raw_r2_key: string | null;
  /** Site Health (0-100, higher = better site); null when nothing could be measured. */
  health_score: number | null; niche: string | null; category_scores: CategoryScores;
  ai_review: AiReview | null; screenshots: { desktop: string | null; mobile: string | null };
  site_links: Partial<Record<PageKind, string>>;
  platform: Platform | null; seo_score: number | null; accessibility_score: number | null;
  /** Google Ads / Meta Pixel tags found on the site. null = not crawled; [] = crawled, none found. Never scored. */
  ad_tags: AdTag[] | null;
  /** A note for the owner only (mail domain has no MX): never a finding, never scored, never sent to the drafter or the report. */
  mail_warning: string | null;
  /** R2 key of the JSON of everything `score()` was given except the review, so the audit can be re-scored when the AI review arrives. Null for older audits. */
  score_inputs_key: string | null;
}
export type AuditInsert = Omit<Audit, "id" | "created_at" | "score_inputs_key"> & { score_inputs_key?: string | null };

export type ContactType = "email" | "form" | "phone" | "social";
export interface ContactInput {
  type: ContactType; value: string; source_url: string | null;
  person_name: string | null; role: string | null; confidence: number;
}
export interface Contact extends ContactInput { id: string; business_id: string; }

export type Purpose = "freelance";
export const PURPOSES: readonly Purpose[] = ["freelance"];

export interface Draft {
  id: string; business_id: string; audit_id: string | null; to_contact_id: string | null;
  recipient_reason: string; subject: string; body: string; offer: Offer;
  steering_note: string | null; edited: boolean; created_at: string;
  purpose: Purpose; angle: string; include_footer: boolean;
  variant_group: string | null; variant_index: number;
}
export type DraftInsert = Omit<Draft, "id" | "created_at" | "edited" | "purpose" | "angle" | "include_footer" | "variant_group" | "variant_index">
  & Partial<Pick<Draft, "purpose" | "angle" | "include_footer" | "variant_group" | "variant_index">> & { created_at?: string };

export interface WorkSample { id: string; title: string; url: string; result_line: string; tags: string; created_at: string }

/** The signature builder's data. Rendered to email-safe HTML and plain text by email/signature.ts. */
export interface Signature {
  name: string; title: string; email: string; phone: string; website: string;
  links: { label: string; url: string }[];
  /** https URL of a logo or headshot; "" for none. */
  image_url: string;
  /** Where clicking the image goes; "" for nowhere. */
  image_link: string;
  image_width: number;
}

export interface Settings {
  your_name: string; business_name: string; contact_email: string; services_blurb: string;
  signature: string; physical_address: string; opt_out_line: string; tone_notes: string;
  monthly_spend_limit_usd: number; tone_preset: TonePreset; email_length: EmailLength; cta_style: CtaStyle;
  /** https URL (or "") of the sender's logo, shown on public report pages. */
  logo_url: string;
  role_title: string; bio: string; availability: string; resume_url: string; goal_line: string;
  /** JSON of a Signature, or "" to use the plain-text `signature`. */
  signature_json: string;
  /** 1/0: new drafts carry the mailing footer. `attach_audit_pdf` is no longer used (cold email carries no attachment); the column and key stay so no migration is needed. */
  footer_freelance?: number; attach_audit_pdf?: number;
  /** The engine the owner picked in the blind voice test, or null (nothing picked yet, or they record their own lines). */
  voice_engine: "qwen3-tts" | "chatterbox" | "openvoice-v2" | null;
  /** R2 key of the owner's reference recording, or null. */
  voice_ref_key: string | null;
  /** https URL (or "") a video's call to action points to. */
  booking_url: string;
  /** 1/0: a video says its voice is AI. */
  ai_voice_note: number;
  /** JSON of a BookingConfig (availability windows, notice, buffer, budget options), or "{}" for the defaults. */
  booking_config: string;
  /** JSON of a DocumentsConfig (legal-review record, late fee, proposal expiry), or "{}" for the defaults. */
  documents_config: string;
  /** JSON of a WorkConfig (cost rate, week start, timer cap), or "{}" for the defaults. */
  work_config: string;
  /** JSON of a MoneyConfig (the freedom-number target in cents), or "{}" for the defaults. */
  money_config: string;
  /** JSON of a BillingConfig (invoice terms, reminder offsets, pause and term-notice days), or "{}" for the defaults. */
  billing_config: string;
}
export type TonePreset = "friendly_local" | "consultative" | "direct" | "formal";
export type EmailLength = "short" | "medium" | "long";
export type CtaStyle = "mini_audit" | "call" | "reply" | "proposal";

export const SUPPRESSION_REASONS = ["client", "opt_out", "competitor", "active_deal", "other"] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];
export type SuppressionKind = "domain" | "place_id";
export interface Suppression { id: string; kind: SuppressionKind; value: string; reason: SuppressionReason; note: string | null; created_at: string; }

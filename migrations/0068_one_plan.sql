-- One plan (Plan 18). The Siteline plan joins the catalog, the old packages are hidden by a new version, and every schema change the plan needs lands here.
-- Old package rows are never changed or deleted: each gets a next version with active = 0 and public_offer = 0, so a deal or proposal that snapshotted version 1 keeps its price.

ALTER TABLE packages ADD COLUMN founding INTEGER NOT NULL DEFAULT 0 CHECK (founding IN (0, 1));

INSERT INTO packages (id, key, version, name, kind, price_cents, setup_cents, term_months, alt_price_cents, from_price, summary, includes, wordpress_only, public_offer, active, founding, created_at) VALUES
  ('pkg_siteline_plan_1', 'siteline_plan', 1, 'Siteline plan', 'monthly', 12900, 0, NULL, NULL, 0,
   'One monthly plan: upkeep every month and one roadmap step.',
   '["Hosting, weekly updates, backups and uptime checks","A monthly report","Up to 1 hour of edits a month (no rollover)","One roadmap step every month, in the order Siteline sets from your audit","What a step switches on keeps running: up to 50 review-request texts, 4 Google profile posts and 1 article or page a month","A new site when yours needs one","Month to month, no contract, no setup fee"]',
   0, 1, 1, 1, '2026-11-29T00:00:00.000Z');

INSERT INTO packages (id, key, version, name, kind, price_cents, setup_cents, term_months, alt_price_cents, from_price, summary, includes, wordpress_only, public_offer, active, founding, created_at)
SELECT 'pkg_' || p.key || '_' || (p.version + 1), p.key, p.version + 1, p.name, p.kind, p.price_cents, p.setup_cents, p.term_months, p.alt_price_cents, p.from_price,
       p.summary, p.includes, p.wordpress_only, 0, 0, 0, '2026-11-29T00:00:00.000Z'
FROM packages p
WHERE p.version = (SELECT MAX(version) FROM packages WHERE key = p.key) AND p.key != 'siteline_plan';

-- A JSON array of roadmap step strings, or NULL.
ALTER TABLE deals ADD COLUMN roadmap TEXT;

-- The day the first month's work starts (YYYY-MM-DD), or NULL.
ALTER TABLE onboardings ADD COLUMN work_starts_on TEXT;

-- A client's roadmap, one row per step, in order. A step is done when done_at is set.
CREATE TABLE roadmap_steps (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  document_id TEXT REFERENCES documents(id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
  done_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_roadmap_steps_business ON roadmap_steps (business_id, position);

-- One row per plan cancellation. paid_through_on and takedown_on are calendar dates (YYYY-MM-DD).
CREATE TABLE plan_cancellations (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  document_id TEXT NOT NULL UNIQUE REFERENCES documents(id),
  subscription_id TEXT NOT NULL,
  before_work_start INTEGER NOT NULL CHECK (before_work_start IN (0, 1)),
  paid_through_on TEXT,
  takedown_on TEXT,
  approval_id TEXT,
  created_at TEXT NOT NULL
);

-- The plan runs the care checklists. Empty in a fresh test database; the seeds carry the key there.
UPDATE sop_templates SET applies_to = json_insert(applies_to, '$[#]', 'siteline_plan'), version = version + 1, updated_at = '2026-11-29T00:00:00.000Z'
WHERE key IN ('CARE-0','CARE-1','CARE-3','CARE-4','CARE-5')
  AND NOT EXISTS (SELECT 1 FROM json_each(applies_to) WHERE value = 'siteline_plan');

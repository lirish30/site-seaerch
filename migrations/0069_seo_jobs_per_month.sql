-- Review rate (2026-11-30, home service playbook): roughly how many jobs the client finishes a month, as the owner tells it. Null until given.
-- The monthly report divides reviews gained by it; about 30% of finished jobs turning into a review is the target the SOP uses.
ALTER TABLE seo_profiles ADD COLUMN jobs_per_month INTEGER CHECK (jobs_per_month IS NULL OR (jobs_per_month >= 1 AND jobs_per_month <= 100000));

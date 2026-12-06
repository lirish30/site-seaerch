-- search_results is keyed (search_id, business_id), so a lookup by business_id alone (deleting a lead,
-- finding the searches a lead appeared in) had no usable index and scanned the table.
CREATE INDEX IF NOT EXISTS idx_search_results_business ON search_results(business_id);

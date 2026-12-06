/**
 * Puts the old package ladder back on sale for a test that exercises it. Migration 0068 hides every package except `siteline_plan`
 * with a next version (active = 0, public_offer = 0). This adds one more version of each, active and public, at the version-1 prices.
 * It is safe to call more than once: a key whose latest version is already on sale is left alone.
 */
export async function putLegacyCatalogOnSale(db: D1Database): Promise<void> {
  await db.prepare(
    `INSERT INTO packages (id, key, version, name, kind, price_cents, setup_cents, term_months, alt_price_cents, from_price, summary, includes, wordpress_only, public_offer, active, founding, created_at)
     SELECT 'pkg_' || v1.key || '_' || (latest.version + 1), v1.key, latest.version + 1, v1.name, v1.kind, v1.price_cents, v1.setup_cents, v1.term_months, v1.alt_price_cents, v1.from_price,
            v1.summary, v1.includes, v1.wordpress_only, v1.public_offer, 1, 0, '2026-11-29T00:00:01.000Z'
     FROM packages v1
     JOIN (SELECT key, MAX(version) AS version FROM packages GROUP BY key) latest ON latest.key = v1.key
     JOIN packages cur ON cur.key = latest.key AND cur.version = latest.version
     WHERE v1.version = 1 AND v1.key != 'siteline_plan' AND cur.active = 0`,
  ).run();
}

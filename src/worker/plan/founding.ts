import { dollars } from "../../client/packagesView";
import { FOUNDING_SPOTS, STANDARD_PRICE_CENTS } from "./terms";

export interface FoundingSpots { total: number; signed: number; held: number; left: number }

/** Why a founding proposal cannot be sent: every spot is signed or held. */
export const FOUNDING_FULL_PROBLEM = `All ${FOUNDING_SPOTS} founding spots are signed or held by sent proposals. Approve the ${dollars(STANDARD_PRICE_CENTS)} price in Approvals, edit the options so the deal takes the new price, then draft the proposal again.`;

/** A real (not test) proposal at the founding price, other than the document bound first. Documents made before the plan have no `plan` and never match. */
const FOUNDING_DOCS = `d.test = 0 AND json_extract(d.content, '$.plan.founding') = 1 AND d.id != ?`;
/** A document takes a spot once signed (for good: a founding client who leaves never frees one) or while sent or viewed and not expired at the time bound. */
const TAKES_SPOT = `(d.status = 'signed' OR (d.status IN ('sent', 'viewed') AND d.expires_at > ?))`;

/**
 * How many deals hold a founding spot, as one scalar subquery. Binds, in order: the document to leave out, the time. `markSent` puts it in its UPDATE's
 * WHERE, so the count and the send are one statement and two sends at once cannot both take the last spot.
 */
export const SPOTS_TAKEN_SQL = `SELECT COUNT(DISTINCT d.deal_id) FROM documents d WHERE ${FOUNDING_DOCS} AND ${TAKES_SPOT}`;

/**
 * The founding spots: each deal counts once, as signed if any of its founding documents is signed, else as held if one is sent or viewed and not expired
 * at `now`. Test copies, drafts, void and expired documents and standard-price plan proposals never count. `excludeDocumentId` leaves one document out (the one
 * being checked, so a retried send does not count itself).
 */
export async function foundingSpots(db: D1Database, now: Date, o: { excludeDocumentId?: string } = {}): Promise<FoundingSpots> {
  const r = await db.prepare(
    `SELECT COALESCE(SUM(st = 2), 0) AS signed, COALESCE(SUM(st = 1), 0) AS held FROM (
       SELECT MAX(CASE WHEN d.status = 'signed' THEN 2 WHEN ${TAKES_SPOT} THEN 1 ELSE 0 END) AS st
       FROM documents d WHERE ${FOUNDING_DOCS} GROUP BY d.deal_id)`,
  ).bind(now.toISOString(), o.excludeDocumentId ?? "").first<{ signed: number; held: number }>();
  const signed = r?.signed ?? 0, held = r?.held ?? 0;
  return { total: FOUNDING_SPOTS, signed, held, left: Math.max(0, FOUNDING_SPOTS - signed - held) };
}

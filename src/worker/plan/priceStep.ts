import { z } from "zod";
import { dollars } from "../../client/packagesView";
import { registerHandler } from "../approvals/registry";
import { createApproval, toApproval, type Approval } from "../db/approvals";
import { getPackage, publishStandardPrice } from "../db/packages";
import type { Env } from "../env";
import { foundingSpots } from "./founding";
import { FOUNDING_PRICE_CENTS, FOUNDING_SPOTS, PLAN_KEY, STANDARD_PRICE_CENTS } from "./terms";

const KIND = "plan.price_step";
const Payload = z.object({}).strip();
export type PriceStepPayload = z.infer<typeof Payload>;

const TITLE = `Publish the Siteline plan at ${dollars(STANDARD_PRICE_CENTS)} a month`;
const PREVIEW = `All ${FOUNDING_SPOTS} founding spots are signed. Approving publishes the next version of the Siteline plan at ${dollars(STANDARD_PRICE_CENTS)} a month. `
  + `Founding clients keep ${dollars(FOUNDING_PRICE_CENTS)}. New deals take ${dollars(STANDARD_PRICE_CENTS)} from now on. A ${dollars(FOUNDING_PRICE_CENTS)} proposal still in draft cannot be sent.`;

const waiting = (db: D1Database) => db.prepare(`SELECT * FROM approvals WHERE kind = ? AND status = 'pending' ORDER BY created_at, id`)
  .bind(KIND).all<Parameters<typeof toApproval>[0]>().then((r) => r.results.map(toApproval));

/** True while every founding spot is signed and the current plan is still at the founding price: the only time the price step is due. */
async function due(db: D1Database, now: Date): Promise<boolean> {
  if ((await foundingSpots(db, now)).signed < FOUNDING_SPOTS) return false;
  return !!(await getPackage(db, PLAN_KEY))?.founding;
}

/**
 * Puts the standard price up for approval once every founding spot is signed and the plan is still founding; null otherwise. One waiting approval: a second
 * call returns the first, and two callers at once keep the earliest. Run after every signing (`AFTER_SIGN_STEPS`); nothing changes until Logan approves.
 */
export async function proposePriceStep(env: Env, now = new Date()): Promise<Approval | null> {
  const db = env.DB;
  if (!(await due(db, now))) return null;
  const first = (await waiting(db))[0];
  if (first) return first;
  const a = await createApproval(db, {
    kind: KIND, title: TITLE, preview: PREVIEW, payload: {} satisfies PriceStepPayload, record_type: "package", record_id: PLAN_KEY, drafted_by: "job",
  });
  const winner = (await waiting(db))[0];
  if (winner && winner.id !== a.id) {
    await db.prepare(`DELETE FROM approvals WHERE id = ? AND status = 'pending'`).bind(a.id).run();
    return winner;
  }
  return a;
}

registerHandler({
  kind: KIND,
  label: `Publish the ${dollars(STANDARD_PRICE_CENTS)} plan price`,
  parse: (p) => Payload.parse(p ?? {}),
  /**
   * Checked again at approval: every founding spot is still signed (a signed document is never undone, so this only guards a card made some other way).
   * Then the standard price is published as the plan's next version. Safe to repeat: a plan already at the standard price is left as it is, and two runs at once collide
   * on the next version's id, so the loser reads the plan again and succeeds when the price is already published.
   */
  async execute(env: Env) {
    const db = env.DB;
    const spots = await foundingSpots(db, new Date());
    if (spots.signed < FOUNDING_SPOTS) throw new Error(`Only ${spots.signed} of ${FOUNDING_SPOTS} founding spots are signed, so the price stays at ${dollars(FOUNDING_PRICE_CENTS)}. Reject this.`);
    try {
      await publishStandardPrice(db);
    } catch (e) {
      if ((await getPackage(db, PLAN_KEY))?.founding === false) return;
      throw e;
    }
  },
});

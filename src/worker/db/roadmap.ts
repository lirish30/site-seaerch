import { cleanText } from "../onboarding/templates";
import type { Document } from "./documents";

// A client's roadmap (Plan 18): the ordered steps of work the plan covers, seeded from the signed proposal and kept by the owner. Times are UTC ISO strings.
// Positions are always 0..n-1 with no gaps: add appends, delete closes the gap, move swaps two neighbours.

export interface RoadmapStep { id: string; businessId: string; position: number; text: string; doneAt: string | null; createdAt: string }

export const STEP_MAX = 300;

/** The text was blank, too long, or the change was empty (a 400). The message is a plain sentence. */
export class RoadmapInputError extends Error {
  constructor(message: string) { super(message); this.name = "RoadmapInputError"; }
}
/** The step is not on this client's roadmap (a 404). */
export class RoadmapNotFoundError extends Error {
  constructor() { super("not found"); this.name = "RoadmapNotFoundError"; }
}

interface Row { id: string; business_id: string; position: number; text: string; done_at: string | null; created_at: string }
const toStep = (r: Row): RoadmapStep => ({ id: r.id, businessId: r.business_id, position: r.position, text: r.text, doneAt: r.done_at, createdAt: r.created_at });

/** The step text cleaned (control and bidirectional characters out, ends trimmed) and then measured, so what is stored is what was counted. */
export function cleanStep(text: unknown): string {
  if (typeof text !== "string") throw new RoadmapInputError("A step must be text.");
  const t = cleanText(text, text.length);
  if (t.length === 0) throw new RoadmapInputError("A step cannot be empty.");
  if (t.length > STEP_MAX) throw new RoadmapInputError(`A step is at most ${STEP_MAX} characters.`);
  return t;
}

/** Every step of the business, in order. */
export async function listRoadmap(db: D1Database, businessId: string): Promise<RoadmapStep[]> {
  return (await db.prepare(`SELECT * FROM roadmap_steps WHERE business_id = ? ORDER BY position, rowid`).bind(businessId).all<Row>()).results.map(toStep);
}

async function getStep(db: D1Database, businessId: string, id: string): Promise<RoadmapStep | null> {
  const r = await db.prepare(`SELECT * FROM roadmap_steps WHERE id = ? AND business_id = ?`).bind(id, businessId).first<Row>();
  return r ? toStep(r) : null;
}

/**
 * Copies the roadmap the client signed (`content.plan.roadmap`) onto the business, in order, but only when the business has no steps yet: a second run, or a client the owner has
 * already shaped by hand, adds nothing. A document that is not a plan proposal seeds nothing. Returns how many steps were added.
 */
export async function seedRoadmapFromDocument(db: D1Database, doc: Document): Promise<number> {
  const steps = doc.content.plan?.roadmap ?? [];
  if (steps.length === 0) return 0;
  const have = await db.prepare(`SELECT COUNT(*) AS n FROM roadmap_steps WHERE business_id = ?`).bind(doc.businessId).first<{ n: number }>();
  if ((have?.n ?? 0) > 0) return 0;
  const now = new Date().toISOString();
  const cleaned = steps.map(cleanStep);
  await db.batch(cleaned.map((text, n) =>
    db.prepare(`INSERT INTO roadmap_steps (id, business_id, document_id, position, text, created_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(crypto.randomUUID(), doc.businessId, doc.id, n, text, now)));
  return cleaned.length;
}

/** Adds a step at the end. */
export async function addStep(db: D1Database, businessId: string, text: string): Promise<RoadmapStep> {
  const clean = cleanStep(text);
  const id = crypto.randomUUID();
  await db.prepare(
    `INSERT INTO roadmap_steps (id, business_id, position, text, created_at)
     VALUES (?, ?, (SELECT COALESCE(MAX(position) + 1, 0) FROM roadmap_steps WHERE business_id = ?), ?, ?)`,
  ).bind(id, businessId, businessId, clean, new Date().toISOString()).run();
  return (await getStep(db, businessId, id))!;
}

/** Changes the text and/or ticks the step done (`done: true` stamps now; `false` clears it). A step of another business is refused (RoadmapNotFoundError). */
export async function editStep(db: D1Database, businessId: string, id: string, patch: { text?: string; done?: boolean }): Promise<RoadmapStep> {
  if (patch.text === undefined && patch.done === undefined) throw new RoadmapInputError("Nothing to change.");
  const text = patch.text === undefined ? null : cleanStep(patch.text);
  const current = await getStep(db, businessId, id);
  if (!current) throw new RoadmapNotFoundError();
  const doneAt = patch.done === undefined ? current.doneAt : patch.done ? (current.doneAt ?? new Date().toISOString()) : null;
  await db.prepare(`UPDATE roadmap_steps SET text = ?, done_at = ? WHERE id = ? AND business_id = ?`).bind(text ?? current.text, doneAt, id, businessId).run();
  return (await getStep(db, businessId, id))!;
}

/** Swaps the step with its neighbour. The first step up and the last step down change nothing. Answers the whole roadmap. */
export async function moveStep(db: D1Database, businessId: string, id: string, dir: "up" | "down"): Promise<RoadmapStep[]> {
  const all = await listRoadmap(db, businessId);
  const i = all.findIndex((s) => s.id === id);
  if (i < 0) throw new RoadmapNotFoundError();
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= all.length) return all;
  const [a, b] = [all[i], all[j]];
  await db.batch([
    db.prepare(`UPDATE roadmap_steps SET position = ? WHERE id = ?`).bind(b.position, a.id),
    db.prepare(`UPDATE roadmap_steps SET position = ? WHERE id = ?`).bind(a.position, b.id),
  ]);
  return listRoadmap(db, businessId);
}

/** Removes the step and closes the gap. False for a step that is not on this client's roadmap. */
export async function deleteStep(db: D1Database, businessId: string, id: string): Promise<boolean> {
  const res = await db.prepare(`DELETE FROM roadmap_steps WHERE id = ? AND business_id = ?`).bind(id, businessId).run();
  if ((res.meta.changes ?? 0) !== 1) return false;
  const rest = await listRoadmap(db, businessId);
  const stale = rest.filter((s, n) => s.position !== n);
  if (stale.length) await db.batch(rest.flatMap((s, n) => (s.position === n ? [] : [db.prepare(`UPDATE roadmap_steps SET position = ? WHERE id = ?`).bind(n, s.id)])));
  return true;
}

/** The text of the first step not done yet, or null when there is none (or all are done). */
export async function nextRoadmapStep(db: D1Database, businessId: string): Promise<string | null> {
  return (await db.prepare(`SELECT text FROM roadmap_steps WHERE business_id = ? AND done_at IS NULL ORDER BY position, rowid LIMIT 1`).bind(businessId).first<{ text: string }>())?.text ?? null;
}

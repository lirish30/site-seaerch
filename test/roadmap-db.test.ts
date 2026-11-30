import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setPdfRendererForTests } from "../src/worker/documents/signed";
import { afterSign } from "../src/worker/documents/public";
import { getDocument } from "../src/worker/db/documents";
import {
  RoadmapInputError, RoadmapNotFoundError, addStep, deleteStep, editStep, listRoadmap, moveStep, nextRoadmapStep, seedRoadmapFromDocument,
} from "../src/worker/db/roadmap";
import { PLAN_ROADMAP, planProposal, proposal, seedDeal, stubPdfRenderer } from "./fixtures/documents";

async function docWith(content: ReturnType<typeof proposal>) {
  const s = await seedDeal();
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO documents (id, deal_id, business_id, version, status, test, option_id, content, created_at, updated_at) VALUES (?, ?, ?, 1, 'signed', 0, 'a', ?, ?, ?)`,
  ).bind(id, s.dealId, s.businessId, JSON.stringify(content), "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z").run();
  return { businessId: s.businessId, doc: (await getDocument(env.DB, id))! };
}

describe("seeding", () => {
  it("copies the signed roadmap in order, once", async () => {
    const { businessId, doc } = await docWith(planProposal());
    expect(await seedRoadmapFromDocument(env.DB, doc)).toBe(PLAN_ROADMAP.length);
    const steps = await listRoadmap(env.DB, businessId);
    expect(steps.map((s) => s.text)).toEqual(PLAN_ROADMAP);
    expect(steps.map((s) => s.position)).toEqual([0, 1, 2]);
    expect(await seedRoadmapFromDocument(env.DB, doc)).toBe(0);
    expect(await listRoadmap(env.DB, businessId)).toHaveLength(3);
  });
  it("seeds nothing from a document that is not a plan proposal, or into a roadmap Logan already started", async () => {
    const plain = await docWith(proposal());
    expect(await seedRoadmapFromDocument(env.DB, plain.doc)).toBe(0);
    const started = await docWith(planProposal());
    await addStep(env.DB, started.businessId, "My own step");
    expect(await seedRoadmapFromDocument(env.DB, started.doc)).toBe(0);
    expect((await listRoadmap(env.DB, started.businessId)).map((s) => s.text)).toEqual(["My own step"]);
  });
});

afterEach(() => { setPdfRendererForTests(null); vi.restoreAllMocks(); });

describe("after signing", () => {
  it("seeds the signed roadmap once, however many times the steps run", async () => {
    stubPdfRenderer();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { businessId, doc } = await docWith(planProposal());
    await afterSign(env, doc);
    await afterSign(env, doc);
    expect((await listRoadmap(env.DB, businessId)).map((s) => s.text)).toEqual(PLAN_ROADMAP);
  });
});

describe("keeping the roadmap", () => {
  it("nextRoadmapStep skips done steps and is null when all are done", async () => {
    const { businessId } = await seedDeal();
    expect(await nextRoadmapStep(env.DB, businessId)).toBeNull();
    const a = await addStep(env.DB, businessId, "One");
    const b = await addStep(env.DB, businessId, "Two");
    expect(await nextRoadmapStep(env.DB, businessId)).toBe("One");
    expect((await editStep(env.DB, businessId, a.id, { done: true })).doneAt).not.toBeNull();
    expect(await nextRoadmapStep(env.DB, businessId)).toBe("Two");
    await editStep(env.DB, businessId, b.id, { done: true });
    expect(await nextRoadmapStep(env.DB, businessId)).toBeNull();
    expect((await editStep(env.DB, businessId, b.id, { done: false })).doneAt).toBeNull();
  });
  it("moves a step, and moving the top step up changes nothing", async () => {
    const { businessId } = await seedDeal();
    const a = await addStep(env.DB, businessId, "A"); const b = await addStep(env.DB, businessId, "B"); const c = await addStep(env.DB, businessId, "C");
    expect((await moveStep(env.DB, businessId, a.id, "up")).map((s) => s.text)).toEqual(["A", "B", "C"]);
    expect((await moveStep(env.DB, businessId, c.id, "down")).map((s) => s.text)).toEqual(["A", "B", "C"]);
    const moved = await moveStep(env.DB, businessId, b.id, "up");
    expect(moved.map((s) => s.text)).toEqual(["B", "A", "C"]);
    expect(moved.map((s) => s.position)).toEqual([0, 1, 2]);
  });
  it("deleting closes the gap", async () => {
    const { businessId } = await seedDeal();
    const a = await addStep(env.DB, businessId, "A"); await addStep(env.DB, businessId, "B");
    expect(await deleteStep(env.DB, businessId, a.id)).toBe(true);
    expect(await deleteStep(env.DB, businessId, a.id)).toBe(false);
    expect((await listRoadmap(env.DB, businessId)).map((s) => [s.text, s.position])).toEqual([["B", 0]]);
    expect((await addStep(env.DB, businessId, "C")).position).toBe(1);
  });
  it("deleting the middle of three re-packs the positions", async () => {
    const { businessId } = await seedDeal();
    await addStep(env.DB, businessId, "A"); const b = await addStep(env.DB, businessId, "B"); await addStep(env.DB, businessId, "C");
    expect(await deleteStep(env.DB, businessId, b.id)).toBe(true);
    expect((await listRoadmap(env.DB, businessId)).map((s) => [s.text, s.position])).toEqual([["A", 0], ["C", 1]]);
  });
  it("refuses blank or over-long text", async () => {
    const { businessId } = await seedDeal();
    await expect(addStep(env.DB, businessId, "   ")).rejects.toBeInstanceOf(RoadmapInputError);
    await expect(addStep(env.DB, businessId, "x".repeat(301))).rejects.toBeInstanceOf(RoadmapInputError);
    expect((await addStep(env.DB, businessId, "x".repeat(300))).text).toHaveLength(300);
    const s = await addStep(env.DB, businessId, "ok");
    await expect(editStep(env.DB, businessId, s.id, { text: "" })).rejects.toBeInstanceOf(RoadmapInputError);
    await expect(editStep(env.DB, businessId, s.id, {})).rejects.toBeInstanceOf(RoadmapInputError);
  });
  it("refuses a step of another business", async () => {
    const mine = await seedDeal(); const other = await seedDeal();
    const s = await addStep(env.DB, other.businessId, "Theirs");
    await expect(editStep(env.DB, mine.businessId, s.id, { text: "Mine now" })).rejects.toBeInstanceOf(RoadmapNotFoundError);
    await expect(moveStep(env.DB, mine.businessId, s.id, "up")).rejects.toBeInstanceOf(RoadmapNotFoundError);
    expect(await deleteStep(env.DB, mine.businessId, s.id)).toBe(false);
    expect((await listRoadmap(env.DB, other.businessId))[0].text).toBe("Theirs");
  });
});

import { describe, expect, it } from "vitest";
import { filterByPlan, PLAN_LABEL, planOf, planOptions } from "../src/client/components/client/clientScreen";

const row = (careLabel: string | null, mrrCents = 12_900) => ({ careLabel, mrrCents });

describe("planOf for the Siteline plan", () => {
  it("shows a plan client as the Siteline plan, not Care", () => {
    expect(planOf(row("Siteline plan $129/mo"))).toBe("siteline");
    expect(PLAN_LABEL.siteline).toBe("Siteline plan");
    expect(planOf(row("Care $129/mo"))).toBe("care");
    expect(planOf(row("Care Plus $249/mo"))).toBe("care_plus");
  });
  it("filters and counts it as its own segment", () => {
    const rows = [row("Siteline plan $129/mo"), row("Care $129/mo")];
    expect(filterByPlan(rows, "siteline")).toEqual([rows[0]]);
    expect(planOptions(rows).map((o) => [o.label, o.count])).toEqual([["All", 2], ["Care", 1], ["Siteline plan", 1]]);
  });
});

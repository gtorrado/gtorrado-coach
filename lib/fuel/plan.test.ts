import { describe, expect, it } from "vitest";
import { bestGel, gelSummary, racePlans, runFuel } from "./plan";

describe("fuel tab", () => {
  it("shows today's run and the next run over 75 min", () => {
    const runs = [
      { date: "2026-12-07", kind: "intervals", title: "W7 Mon Intervals - K200s", distanceKm: 12 },
      { date: "2026-12-08", kind: "easy", title: "12km Easy Run", distanceKm: 12 },
      { date: "2026-12-11", kind: "long", title: "W7 Fri Long Run - 25km", distanceKm: 25 },
    ];
    const f = runFuel("2026-12-07", runs, () => 7);
    expect(f.map((x) => x.title)).toEqual(["Intervals - K200s", "Long Run - 25km"]);
    expect(f[0].before).toMatch(/bagel/);
    expect(f[1].during).toMatch(/60 g carbs an hour/);
    expect(runFuel("2026-12-08", runs.slice(1, 2), () => 7)[0].during).toBeNull();
  });

  it("scores gels and picks the one the gut likes", () => {
    const s = gelSummary([
      { id: 1, date: "2026-11-21", product: "beta-fuel", gph: 45, gut: 9, note: null },
      { id: 2, date: "2026-11-28", product: "beta-fuel", gph: 60, gut: 8, note: null },
      { id: 3, date: "2026-12-12", product: "pf30", gph: 60, gut: 5, note: null },
    ]);
    expect(s[0]).toMatchObject({ name: "SiS Beta Fuel gel", runs: 2, avgGut: 8.5, maxGph: 60, last: "2026-11-28" });
    expect(bestGel(s)?.product).toBe("beta-fuel");
    expect(bestGel(s.slice(1))).toBeNull();
  });

  it("builds both race plans with carb load, nitrate, race morning and gels", () => {
    const [c, l] = racePlans(75, 1.0, gelSummary([{ id: 1, date: "2026-11-28", product: "beta-fuel", gph: 60, gut: 8, note: null }])[0], 10200);
    expect(c.sections.map((s) => s.title)).toEqual(["Days before", "Nitrate", "Race morning", "During"]);
    expect(l.sections[0].lines[0]).toMatch(/600-750 g carbs\) on Fri 23 Apr and Sat 24 Apr/);
    expect(l.sections[3].lines[0]).toMatch(/SiS Beta Fuel gel.*60 g carbs an hour/);
    expect(racePlans(75, null, null, 10200)[1].sections[3].lines[0]).toMatch(/pick by mid-February.*90 g/);
  });
});

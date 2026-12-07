import { describe, expect, it } from "vitest";
import { racePlans, runFuel } from "./plan";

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

  it("builds both race plans with carb load, nitrate, race morning and gels", () => {
    const [c, l] = racePlans(75, 1.0, 10200);
    expect(c.sections.map((s) => s.title)).toEqual(["Days before", "Nitrate", "Race morning", "During"]);
    expect(l.sections[0].lines[0]).toMatch(/600-750 g carbs\) on Fri 23 Apr and Sat 24 Apr/);
    expect(l.sections[3].lines[0]).toBe("90 g carbs an hour (about 233 g): 6 Beta Fuel or 8 PF 30, evenly from 20 min. Rehearse the pick in the 30-38 km runs.");
    expect(JSON.stringify(racePlans(75, null, 10200))).not.toMatch(/maurten/i);
  });
});

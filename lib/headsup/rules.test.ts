import { describe, expect, it } from "vitest";
import { headsUps, RULES, type HeadsUpCtx, type HRun } from "./rules";

// Mon 7 Dec 2026.
const base = (p: Partial<HeadsUpCtx> = {}): HeadsUpCtx => ({
  date: "2026-12-07", hour: 7, runs: [], garminRuns: [], gym: [], todayGym: null, primerLog: [], sleepH: [], events: [], races: [],
  shoes: [], bloodsDue: null, weightTrend: null, ...p,
});
const run = (p: Partial<HRun>): HRun => ({ date: "2026-12-07", title: "W7 Easy Run", kind: "easy", km: 10, easyPaceLimit: "4:55", paceWork: false, done: false, avgPace: null, repsFast: 0, repsTotal: 0, backpack: false, ...p });
const ids = (c: HeadsUpCtx) => headsUps(c).map((h) => h.id);

describe("heads-up rules", () => {
  it("every rule has a timing and a 'Why?' of 1-5 lines", () => {
    const fired = [
      base({ hour: 18, gym: [{ date: "2026-12-07", title: "Lower", legs: true, heavy: true, done: false }], runs: [run({ date: "2026-12-09", kind: "long", km: 26, paceWork: true, title: "W7 Long Run - Hotspot" })] }),
    ].flatMap(headsUps);
    for (const r of RULES) expect(r.timing.length).toBeGreaterThan(10);
    for (const h of fired) { expect(h.why.length).toBeGreaterThan(0); expect(h.why.length).toBeLessThanOrEqual(5); }
  });

  it("legs before a long run with pace work: swap card with a proposal", () => {
    const c = base({ hour: 18, gym: [{ date: "2026-12-07", title: "Lower", legs: true, heavy: true, done: false }], runs: [run({ date: "2026-12-09", kind: "long", km: 26, paceWork: true, title: "W7 Sun Long Run - Hotspot" })] });
    const h = headsUps(c).find((x) => x.id === "legs-before-long")!;
    expect(h.title).toContain("tonight's legs");
    expect(h.action?.proposal?.type).toBe("swap-strength");
    // An easy long run doesn't need it.
    expect(ids({ ...c, runs: [run({ date: "2026-12-09", kind: "long", km: 26 })] })).not.toContain("legs-before-long");
  });

  it("easy runs too fast: needs 2 this week, the last one yesterday, backpack runs excluded", () => {
    const fast = (d: string, backpack = false) => run({ date: d, done: true, avgPace: "4:40", backpack });
    const c = base({ date: "2026-12-10", runs: [fast("2026-12-08"), fast("2026-12-09")] });
    expect(ids(c)).toContain("easy-too-fast");
    expect(ids({ ...c, runs: [fast("2026-12-08"), fast("2026-12-09", true)] })).not.toContain("easy-too-fast");
    expect(ids({ ...c, hour: 13 })).not.toContain("easy-too-fast");
  });

  it("don't win the workout: last quality session mostly too fast", () => {
    const c = base({ hour: 18, runs: [run({ date: "2026-12-03", kind: "intervals", title: "W6 800m Repeats", done: true, repsFast: 5, repsTotal: 8 }), run({ date: "2026-12-08", kind: "tempo", title: "W7 Tempo" })] });
    expect(headsUps(c).find((h) => h.id === "dont-win-workout")?.title).toContain("Tempo");
    expect(ids({ ...c, hour: 9 })).not.toContain("dont-win-workout");
  });

  it("km jump: an extra run on a rest day", () => {
    const c = base({ date: "2026-12-09", runs: [run({ date: "2026-12-08", km: 10, done: true }), run({ date: "2026-12-10", km: 10 }), run({ date: "2026-12-13", kind: "long", km: 20 })],
      garminRuns: [{ date: "2026-12-08", km: 10 }, { date: "2026-12-09", km: 8 }] });
    expect(headsUps(c).find((h) => h.id === "km-jump")?.why[0]).toContain("Wednesday");
  });

  it("missed training: 4+ days off with planned runs missed", () => {
    const c = base({ garminRuns: [{ date: "2026-12-01", km: 10 }], runs: [run({ date: "2026-12-03" }), run({ date: "2026-12-05", kind: "long" })] });
    expect(headsUps(c)[0].id).toBe("missed-training");
    expect(headsUps(c)[0].title).toContain("5 days");
  });

  it("strength: capped load, short muscle, ankle primer skipped twice", () => {
    expect(ids(base({ todayGym: { capped: ["Hip thrust"], shortAt30: null } }))).toContain("load-capped");
    expect(ids(base({ todayGym: { capped: [], shortAt30: "Hamstrings are short this week." } }))).toContain("short-muscle-trim");
    const g = { date: "2026-12-07", title: "Lower", legs: true, heavy: true, done: false };
    expect(ids(base({ gym: [g], primerLog: [{ date: "2026-12-04", primer: false }, { date: "2026-12-02", primer: false }] }))).toContain("ankle-primer");
    expect(ids(base({ gym: [g], primerLog: [{ date: "2026-12-04", primer: true }, { date: "2026-12-02", primer: false }] }))).not.toContain("ankle-primer");
  });

  it("fuel: pack gels and carbs up the evening before a long run", () => {
    const c = base({ hour: 19, runs: [run({ date: "2026-12-08", kind: "long", km: 24, title: "W7 Long Run" })] });
    expect(ids(c)).toEqual(expect.arrayContaining(["pack-gels", "carbs-up"]));
    expect(ids({ ...c, hour: 9 })).not.toContain("pack-gels");
  });

  it("dinner out before a quality session; short sleep swaps the session", () => {
    const tempo = run({ date: "2026-12-08", kind: "tempo", title: "W7 Tempo" });
    expect(ids(base({ runs: [tempo], events: [{ date: "2026-12-07", title: "Dinner with Ana", startMin: 20 * 60 }] }))).toContain("dinner-out");
    const s = headsUps(base({ runs: [{ ...tempo, date: "2026-12-07" }], sleepH: [5.2, 5.6] })).find((h) => h.id === "short-sleep")!;
    expect(s.priority).toBe(1);
    expect(s.action?.proposal?.type).toBe("swap-run");
    expect(ids(base({ runs: [{ ...tempo, date: "2026-12-07" }], sleepH: [5.2, 7.1] }))).not.toContain("short-sleep");
  });

  it("weight dropping fast, race shoe under 30 km, race week, bloods", () => {
    expect(ids(base({ weightTrend: { pctPerWeek: -0.8 } }))).toContain("weight-drop");
    expect(ids(base({ weightTrend: { pctPerWeek: -0.3 } }))).not.toContain("weight-drop");
    const race = { name: "São Silvestre de Lisboa", short: "São Silvestre", date: "2026-12-26", distanceKm: 10 };
    const shoe = { id: "shoe-debut:2026-12-26", priority: 2, title: "Adios Pro 4 is new for São Silvestre", why: [] };
    expect(headsUps(base({ date: "2026-12-14", races: [race], shoes: [shoe] })).find((h) => h.id === shoe.id)?.action?.href).toBe("/running?open=shoes#shoes");
    expect(headsUps(base({ date: "2026-12-23", races: [race] }))[0].title).toBe("São Silvestre in 3 days: nothing new from here");
    expect(ids(base({ date: "2026-12-12", bloodsDue: "2026-12-14" }))).toContain("bloods");
    expect(ids(base({ date: "2026-12-07", bloodsDue: "2026-12-14" }))).not.toContain("bloods");
  });

  it("season checklist items show on their day", () => {
    expect(ids(base({ date: "2026-12-16" }))).toContain("season:2026-12-16");
  });

  it("most important first", () => {
    const c = base({ hour: 19, garminRuns: [{ date: "2026-12-01", km: 10 }], runs: [run({ date: "2026-12-03" }), run({ date: "2026-12-05" }), run({ date: "2026-12-08", kind: "long", km: 24 })] });
    const p = headsUps(c).map((h) => h.priority);
    expect(p).toEqual([...p].sort((a, b) => a - b));
  });
});

describe("km jump and backpack commutes", () => {
  it("a backpack commute on a rest day isn't an extra run", () => {
    const c = base({ date: "2026-12-09", runs: [run({ date: "2026-12-08", km: 10, done: true }), run({ date: "2026-12-10", km: 10 }), run({ date: "2026-12-13", kind: "long", km: 20 })],
      garminRuns: [{ date: "2026-12-08", km: 10 }, { date: "2026-12-09", km: 8, backpack: true }] });
    expect(ids(c)).not.toContain("km-jump");
  });
});

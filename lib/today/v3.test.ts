import { describe, expect, it } from "vitest";
import { duringRunFuel, recoveryVerdict, runMinutes, trainingCard, weekStrip, shortTitle, type RecoveryNum } from "./v3";

const n = (tone: RecoveryNum["tone"], key: RecoveryNum["key"] = "hrv"): RecoveryNum => ({ key, label: key, value: "1", arrow: null, tone, vs: "" });

describe("recovery verdict", () => {
  it("recovered when all three are normal", () => expect(recoveryVerdict([n("good", "sleep"), n("good"), n("good", "rhr")], []).label).toBe("Recovered"));
  it("tired with one off for 3+ days or a warn flag", () => {
    expect(recoveryVerdict([n("good", "sleep"), n("bad"), n("good", "rhr")], []).label).toBe("Tired: keep it easy");
    expect(recoveryVerdict([n("good", "sleep"), n("good"), n("good", "rhr")], [{ level: "warn", code: "recovery-3d", text: "x" }]).label).toBe("Tired: keep it easy");
  });
  it("ignores the readiness-score-only note", () => expect(recoveryVerdict([n("good")], [{ level: "warn", code: "readiness-recovery-only", text: "x" }]).label).toBe("Recovered"));
  it("back off with two off for days", () => expect(recoveryVerdict([n("bad", "sleep"), n("bad"), n("good", "rhr")], []).label).toBe("Back off today"));
});

describe("run fuel", () => {
  it("no during-run fuel under 75 min; optional to 90; gel plan after", () => {
    expect(duringRunFuel(70, 7)).toBeNull();
    expect(duringRunFuel(80, 7)).toMatch(/one gel at 40 min/);
    expect(duringRunFuel(120, 7)).toMatch(/g carbs an hour/);
  });
  it("estimates minutes by run type", () => {
    expect(runMinutes("easy", 12)).toBe(72);
    expect(runMinutes("long", 23)).toBe(123);
  });
});

describe("training card", () => {
  const base = { hour: 7, week: 7, recoveryWeek: false, gym: null, tomorrowRun: null };
  it("a long run gets pre-run and during-run fuel", () => {
    const c = trainingCard({ ...base, run: { title: "23km Long Run", kind: "long", summary: "", km: 23, done: false, easyPaceLimit: null } });
    expect(c.mode).toBe("train");
    expect(c.run?.preFuel).toMatch(/^Before: /);
    expect(c.run?.duringFuel).toMatch(/During/);
  });
  it("rest day, and tomorrow shows in the evening once today is done", () => {
    expect(trainingCard({ ...base, run: null }).mode).toBe("rest");
    const c = trainingCard({ ...base, hour: 19, run: { title: "Easy", kind: "easy", summary: "", km: 10, done: true, easyPaceLimit: null }, tomorrowRun: { title: "800m Repeats", kind: "intervals", km: 12 } });
    expect(c.mode).toBe("done");
    expect(c.tomorrow?.title).toBe("800m Repeats");
  });
});

describe("week strip", () => {
  it("is 7 days from today with runs, gym and travel", () => {
    const s = weekStrip("2026-12-07", [{ date: "2026-12-07", run: { title: "K200s", kind: "intervals" }, gym: null }, { date: "2026-12-09", run: null, gym: "Lower" }], [{ title: "Lisbon", startDate: "2026-12-11", endDate: "2026-12-13" }]);
    expect(s).toHaveLength(7);
    expect(s[0].today).toBe(true);
    expect(s[2].gym).toBe("Lower");
    expect(s[4].travel).toBe("Lisbon");
    expect(s[6].date).toBe("2026-12-13");
  });
  it("shows Monday to Sunday of this week, with past days marked", () => {
    const s = weekStrip("2026-12-08", [{ date: "2026-12-07", run: { title: "K200s", kind: "intervals" }, gym: "Lower", runDone: true, gymDone: true }], [], "2026-12-07");
    expect(s.map((x) => x.day)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    expect(s[0]).toMatchObject({ past: true, today: false, done: { run: true, gym: true } });
    expect(s[1]).toMatchObject({ past: false, today: true });
  });
  it("short titles", () => expect(shortTitle("Kensington and Chelsea - W7 Mon Intervals - K200s")).toBe("K200s"));
});

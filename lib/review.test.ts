import { describe, expect, it } from "vitest";
import { reconsider } from "./replies";
import { buildDayReview, dayNotes, workoutNotes } from "./review";
import type { ActivitySummary } from "./garmin";

const easy: ActivitySummary = { id: 1, type: "running", name: "W4 Tue Easy Run - 12km Easy Run", start_local: "2026-11-17 08:32:52", distance_km: 12, avg_pace: "5:51/km", avg_hr: 138,
  hr_zones: { z1_min: 1.3, z2_min: 29.4, z3_min: 38.9, z4_min: 0.4, z5_min: 0 } };
const plan = { date: "2026-11-17", kind: "easy", title: "12km Easy Run", distanceKm: 12, easyPaceLimit: "4:55" };

describe("workoutNotes", () => {
  it("judges an easy run by GT's easy ceiling, not Garmin's max-HR zones", () => {
    const n = workoutNotes(easy, plan, "2026-11-17");
    expect(n.map((x) => x.code)).toEqual(["wo-1-dist-ok", "wo-1-easy-ok"]);
    expect(n[1].text).toContain("average HR 138, under your easy ceiling of about 150");
    const hard = workoutNotes({ ...easy, avg_hr: 156 }, plan, "2026-11-17");
    expect(hard[1].code).toBe("wo-1-easy-hard");
    expect(hard[1].text).toContain("above your easy ceiling");
  });
  it("comments on a hard long run and asks about fuelling", () => {
    const long: ActivitySummary = { id: 2, type: "running", name: "W4 Sat Long Run - 22km", start_local: "2026-11-21 10:52:01", distance_km: 22.01, avg_pace: "4:33/km", avg_hr: 166, duration_min: 100, aerobic_te: 5,
      hr_zones: { z1_min: 0.3, z2_min: 0.9, z3_min: 27.7, z4_min: 43.9, z5_min: 27.2 } };
    const codes = workoutNotes(long, { ...plan, kind: "long", title: "22km Progressive Long Run", distanceKm: 22 }, "2026-11-21").map((x) => x.code);
    expect(codes).toContain("wo-2-long-fuel");
    expect(codes).toContain("wo-2-te-high");
    expect(codes).not.toContain("wo-2-long-hard"); // progressive runs are meant to finish hard
  });
});

describe("dayNotes", () => {
  it("flags a short night and missed supplements on a past day", () => {
    const n = dayNotes("2026-11-23", { date: "2026-11-23", sleep: { total_h: 5.4, score: 52 } }, [], ["creatine"], false);
    expect(n[0].code).toBe("day-2026-11-23-sleep-short");
    expect(n.find((x) => x.code === "day-2026-11-23-supps")?.text).toContain("Multivitamin and Vitamin D");
  });
});

describe("buildDayReview", () => {
  it("lists a planned run that wasn't recorded", () => {
    const r = buildDayReview("2026-11-23", [], [{ ...plan, date: "2026-11-23" }], [], [], "2026-11-24");
    expect(r.missed.map((m) => m.title)).toEqual(["12km Easy Run"]);
  });
});

describe("reconsider", () => {
  it("stands a note down for heat and keeps pain open", () => {
    expect(reconsider("It was 27°C and humid").resolved).toBe(true);
    expect(reconsider("my left calf is tight").resolved).toBe(false);
    expect(reconsider("chest strap glitch").response).toContain("glitch");
    expect(reconsider("hmm").resolved).toBe(false);
  });
});

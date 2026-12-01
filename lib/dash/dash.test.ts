import { describe, expect, it } from "vitest";
import { buildLife } from "./life";
import { buildRunning } from "./running";
import { buildStrength, topSet } from "./strength";
import type { ActivitySummary, DaySummary } from "../garmin";

describe("topSet", () => {
  it("reads both hevy2garmin formats", () => {
    expect(topSet("• Squat (Barbell): 20×12, 60×8, 80×5, 60×8", /^squat \(barbell\)/i)).toEqual({ kg: 80, reps: 5 });
    expect(topSet("• Bench Press (Barbell): 4 sets · 80.0kg × 10", /^bench press \(barbell\)/i)).toEqual({ kg: 80, reps: 10 });
    expect(topSet("• Push Up: 25", /^squat/i)).toBeNull();
  });
});

const run = (date: string, km: number, name: string, hr = 132, zones = { z1_min: 1, z2_min: 50, z3_min: 5, z4_min: 0, z5_min: 0 }): ActivitySummary =>
  ({ id: Math.random(), type: "running", name, start_local: `${date} 08:00:00`, distance_km: km, avg_pace: "5:45/km", avg_hr: hr, hr_zones: zones });

describe("buildRunning", () => {
  it("counts the week, flags a missed session and hard easy runs", () => {
    const acts = [
      run("2026-11-23", 12.25, "W5 Mon Tempo - Tempo 5km", 158),
      run("2026-11-17", 12, "W4 Tue Easy Run", 156, { z1_min: 1, z2_min: 29, z3_min: 39, z4_min: 0, z5_min: 0 }),
      run("2026-11-21", 22, "W4 Sat Long Run", 166),
    ];
    const plan = [
      { date: "2026-11-23", kind: "tempo", title: "Tempo 5km", distanceKm: 12, completed: true },
      { date: "2026-11-24", kind: "easy", title: "Easy Run", distanceKm: 8, completed: false },
      { date: "2026-11-26", kind: "intervals", title: "1km Repeats", distanceKm: 10, completed: false },
    ];
    const d = buildRunning("2026-11-25", acts, plan, []);
    expect(d.thisWeek).toMatchObject({ km: 12.3, plannedKm: 30, done: 1, planned: 3 });
    expect(d.thisWeek.missed.map((m) => m.title)).toEqual(["Easy Run"]);
    const plan_ = d.notes.filter((n) => n.group === "plan");
    expect(plan_[0].code).toBe("run-missed-2026-11-24");
    expect(d.notes[0].group).toBe("last"); // the latest run is reviewed first
    expect(d.notes[0].text).toMatch(/^Last run \(/);
    expect(d.notes.some((n) => n.code === "run-week-so-far")).toBe(true);
    expect(d.notes.at(-1)?.group).toBe("next");
    expect(d.notes.some((n) => n.code === "run-easy-too-hard")).toBe(true);
    expect(d.longest4w).toBe(22);
    expect(d.nextQuality?.title).toBe("1km Repeats");
  });
});

describe("buildStrength", () => {
  it("dedupes days and tracks lifts", () => {
    const acts: ActivitySummary[] = [
      { id: 1, type: "strength_training", start_local: "2026-11-09 20:11:30", description: "• Squat (Barbell): 3 sets · 80.0kg × 12" },
      { id: 2, type: "strength_training", start_local: "2026-11-18 19:44:16", description: "• Squat (Barbell): 20×12, 60×8, 85×5" },
      { id: 3, type: "strength_training", start_local: "2026-11-23 19:00:00" },
    ];
    const gym = [{ date: "2026-11-23", title: "Upper + Core" }, { date: "2026-11-27", title: "Lower" }];
    const d = buildStrength("2026-11-23", acts, gym, [{ date: "2026-11-28", kind: "long", title: "22km Long Run" }]);
    expect(d.thisWeek).toMatchObject({ done: 1, planned: 2 });
    expect(d.lifts[0].points.map((p) => p.topKg)).toEqual([80, 85]);
    expect(d.notes.some((n) => n.code.startsWith("gym-before-key"))).toBe(false); // the planner handles legs before key runs now
    expect(d.notes.some((n) => n.code === "gym-squat-up")).toBe(true);
  });
});

describe("buildLife", () => {
  it("averages the week and flags short sleep and upcoming trips", () => {
    const days: DaySummary[] = Array.from({ length: 28 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 9, 27 + i)).toISOString().slice(0, 10);
      return { date, sleep: { total_h: i >= 21 ? 6.2 : 7.4 }, hrv: { last_night_avg_ms: 55, baseline_low_ms: 45, baseline_high_ms: 73 }, daily: { resting_hr: 45, steps: 15000 } };
    });
    const d = buildLife("2026-11-23", days, [{ title: "Lisbon", startDate: "2026-11-27", endDate: "2026-11-30" }]);
    expect(d.s7.sleep).toBe(6.2);
    expect(d.notes[0].code).toBe("life-sleep-low");
    expect(d.notes.find((n) => n.code === "life-trip-2026-11-27")?.level).toBe("watch");
  });
});

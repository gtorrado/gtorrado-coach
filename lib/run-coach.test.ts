import { describe, expect, it } from "vitest";
import { decoupling, paceZone, preRunTips, whyPlanned, weekShape, type Session } from "./run-coach";
import { runPhaseOf, tierStates } from "./run-objective";
import { coachReview } from "./session-review";
import { trainingPaces } from "./predict";

const paces = trainingPaces(53.5);
const phase = runPhaseOf("2026-12-01");
const s800: Session = { date: "2026-12-02", kind: "intervals", title: "800m Repeats", distanceKm: 11.2, easyPaceLimit: "4:55", segments: [
  { label: "2.8km warm up", km: 2.8, effort: "easy" },
  { label: "800m at 3:35/km", km: 0.8, reps: 8, pace: "3:35", paceMin: "3:25", paceMax: "3:45", effort: "hard", rest: "90s walking rest" },
  { label: "2km cool down", km: 2, effort: "easy" }] };
const block: Session = { date: "2026-12-04", kind: "long", title: "23km Block Long Run", distanceKm: 23, segments: [
  { label: "6km at a conversational pace", km: 6, effort: "easy" }, { label: "11km at 4:35/km", km: 11, pace: "4:35", effort: "hard" }, { label: "6km at 4:45/km", km: 6, pace: "4:45", effort: "hard" }] };
const plan: Session[] = [
  { date: "2026-11-30", kind: "tempo", title: "Over and Unders 2km", distanceKm: 12 },
  { date: "2026-12-01", kind: "easy", title: "12km Easy Run", distanceKm: 12, easyPaceLimit: "4:55" },
  s800, { date: "2026-12-03", kind: "easy", title: "12km Easy Run", distanceKm: 12 }, block,
];

describe("objective tiers", () => {
  it("reads the forecast against 3:00, 2:50 and 2:45", () => {
    const t = tierStates({ end: [2 * 3600 + 50 * 60, 2 * 3600 + 58 * 60], endMid: 2 * 3600 + 54 * 60 });
    expect(t.map((x) => x.state)).toEqual(["on-track", "reach", "stretch"]);
    expect(t[2].text).toBe("9 min to find");
  });
});

describe("why Runna planned it", () => {
  it("explains a VO2 max session and where it sits in the week", () => {
    const w = whyPlanned(s800, plan, paces, phase).join(" ");
    expect(w).toMatch(/VO2 max session/);
    expect(w).toMatch(/2 days after Monday's Over and Unders 2km and 2 days before Friday's 23km Block Long Run/);
    expect(w).toMatch(/Week 6 of 26/);
  });
  it("explains a block long run as marathon-specific", () => {
    expect(whyPlanned(block, plan, paces, phase).join(" ")).toMatch(/marathon-specific long run.*17 km at pace/);
  });
  it("classifies paces against today's fitness", () => {
    expect(paceZone(215, paces)?.key).toBe("I");
    expect(paceZone(360, paces)?.key).toBe("E");
  });
});

describe("pre-run tips", () => {
  it("always has one fuelling bullet for a before-work run", () => {
    for (const s of [s800, block, plan[1]]) expect(preRunTips(s, "2026-12-01", null).filter((t) => t.startsWith("Before:"))).toHaveLength(1);
  });
  it("reads this morning's readiness on the day, and tonight's sleep the day before", () => {
    const ready = { date: "2026-12-02", sleepH: 6.4, hrv: "balanced", score: 24, recoveryH: 40 };
    expect(preRunTips(s800, "2026-12-02", ready).join(" ")).toMatch(/Readiness is 24.*HRV is balanced/);
    expect(preRunTips(s800, "2026-12-01", { ...ready, date: "2026-12-01" }).join(" ")).toMatch(/Tonight: aim for 8 hours/);
  });
});

describe("decoupling and the zone note", () => {
  const laps = Array.from({ length: 23 }, (_, i) => ({ distance_km: 1, pace: i < 11 ? "5:38/km" : "5:47/km", avg_hr: i < 11 ? 139.5 : 141 }));
  it("measures heart-rate drift against pace", () => {
    const d = decoupling(laps)!;
    expect(d).toBeGreaterThan(2);
    expect(d).toBeLessThan(5);
  });
  it("trusts a calm long run over Garmin's max-HR zones", () => {
    const a = { id: 1, type: "running", name: "W5 Sat Long Run", start_local: "2026-11-28 10:53", distance_km: 23, duration_min: 131.7, avg_pace: "5:43/km", avg_hr: 140,
      hr_zones: { z1_min: 0.2, z2_min: 18, z3_min: 113.5, z4_min: 0, z5_min: 0 }, rpe: 3, decoupling: 3.6 };
    const r = coachReview(a, null, "long", null, [])!;
    expect(r.went.join(" ")).toMatch(/Average HR 140, under your easy ceiling of about 150, and you rated it 3\/10/);
    expect(r.work.join(" ")).not.toMatch(/slow the long run down/);
  });
  it("listens to a niggle comment", () => {
    const a = { id: 1, type: "running", name: "Easy", start_local: "2026-11-28 07:00", distance_km: 10, duration_min: 58, avg_pace: "5:48/km", avg_hr: 132, hr_zones: { z2_min: 55 } };
    expect(coachReview(a, null, "easy", null, [], ["left calf felt a twinge at 8k"])!.work[0]).toMatch(/your calf/);
  });
});

it("describes the week's shape", () => {
  expect(weekShape(plan)).toMatch(/^\d+ km: 3 key sessions and 2 easy runs\. About \d+% of the kilometres are easy/);
});

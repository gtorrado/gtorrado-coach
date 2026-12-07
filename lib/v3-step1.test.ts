import { describe, expect, it } from "vitest";
import { parseFeatures, DEFAULT_FEATURES, FEATURES } from "./features";
import { prescribe } from "./strength/progression";
import { backpackTag, homeFrom, isBackpackCommute, km } from "./loops/backpack";
import { effortCells, effortOf, feelLabel } from "./effort";

describe("v3 feature flags", () => {
  it("hides every listed feature by default and keeps only known keys", () => {
    expect(Object.values(DEFAULT_FEATURES).every((v) => v === false)).toBe(true);
    const f = parseFeatures(JSON.stringify({ runCheckIn: true, bogus: true }));
    expect(f.runCheckIn).toBe(true);
    expect(f.mealChecks).toBe(false);
    expect(Object.keys(f)).toEqual(FEATURES.map((x) => x.key));
    expect(parseFeatures("not json").story).toBe(false);
  });
});

describe("v3 progression from the Hevy log alone", () => {
  const s = (date: string, kg: number, reps: number[]) => ({ date, sets: reps.map((r) => ({ kg, reps: r })), rpe: null, heavy: false, pain: false });
  it("all reps hit: goes up, within the +5 kg / 5% cap", () => {
    const rx = prescribe("Back squat", "3x5 @ 80", [s("2026-12-01", 80, [5, 5, 5])])!;
    expect(rx.load).toBeGreaterThan(80);
    expect(rx.load - 80).toBeLessThanOrEqual(5);
  });
  it("reps missed: repeats the weight", () => {
    expect(prescribe("Back squat", "3x5 @ 80", [s("2026-12-01", 80, [5, 5, 4])])!.load).toBe(80);
  });
  it("big miss (under 80% of target reps): drops about 5%", () => {
    const rx = prescribe("Back squat", "3x5 @ 80", [s("2026-12-01", 80, [4, 3, 3])])!;
    expect(rx.load).toBe(77.5);
    expect(rx.why).toMatch(/5% off/);
  });
  it("fewer sets for time is not a miss", () => {
    expect(prescribe("Back squat", "3x5 @ 80", [s("2026-12-01", 80, [5, 5])])!.load).toBeGreaterThanOrEqual(80);
  });
});

describe("v3 backpack commutes", () => {
  const home = { lat: 51.49, lon: -0.19 }, office = { lat: 51.515, lon: -0.09 };
  it("learns home from run starts", () => {
    expect(homeFrom([home, home, home, { lat: 51.5, lon: -0.2 }, home])).toEqual(home);
    expect(homeFrom([home])).toBeNull();
  });
  it("weekday easy point-to-point run from home is a commute; loops and weekends aren't", () => {
    expect(km(home, office)).toBeGreaterThan(3);
    expect(isBackpackCommute({ id: 1, date: "2026-12-03", easy: true, start: home, end: office }, home)).toBe(true);
    expect(isBackpackCommute({ id: 1, date: "2026-12-03", easy: true, start: home, end: home }, home)).toBe(false);
    expect(isBackpackCommute({ id: 1, date: "2026-12-05", easy: true, start: home, end: office }, home)).toBe(false);
    expect(isBackpackCommute({ id: 1, date: "2026-12-03", easy: false, start: home, end: office }, home)).toBe(false);
  });
  it("offers the tag on weekday easy runs only", () => {
    expect(backpackTag({ id: 1, name: "W6 Thu Easy Run" }, "2026-12-03", null)).toEqual({ id: 1, date: "2026-12-03", on: false });
    expect(backpackTag({ id: 1, name: "W6 Wed Intervals" }, "2026-12-02", null)).toBeNull();
  });
});

describe("v3 watch effort", () => {
  it("reads RPE and feel, and says nothing when they're missing", () => {
    expect(effortOf({ perceived_effort_rpe_1_10: 2, feel_0_100: 50 })).toEqual({ rpe: 2, feel: 50 });
    expect(feelLabel(75)).toBe("Strong");
    expect(effortCells(2, 50)).toEqual(["RPE 2/10", "Felt normal"]);
    expect(effortCells(null, null)).toEqual([]);
  });
});

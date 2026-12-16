import { describe, expect, it } from "vitest";
import { briefingDue, briefingPush, decisionPush, decisionToPush, usualWake } from "./notify";

describe("briefing push timing", () => {
  const base = { wokeMin: null as number | null, usualMin: 360 as number | null, alreadySent: false, on: true };
  it("goes 10 min after the watch sees GT wake", () => {
    expect(briefingDue({ ...base, nowMin: 375, wokeMin: 370 })).toBe(false);
    expect(briefingDue({ ...base, nowMin: 380, wokeMin: 370 })).toBe(true);
  });
  it("falls back to usual wake + 90 min when the watch hasn't synced", () => {
    expect(briefingDue({ ...base, nowMin: 420 })).toBe(false);
    expect(briefingDue({ ...base, nowMin: 450 })).toBe(true);
  });
  it("never twice, never when off, never before 04:30 or after noon", () => {
    expect(briefingDue({ ...base, nowMin: 500, alreadySent: true })).toBe(false);
    expect(briefingDue({ ...base, nowMin: 500, on: false })).toBe(false);
    expect(briefingDue({ ...base, nowMin: 260, wokeMin: 240 })).toBe(false);
    expect(briefingDue({ ...base, nowMin: 730 })).toBe(false);
  });
  it("usual wake is the median of the same kind of day, or the override", () => {
    const wakes = [{ date: "2026-12-01", wakeMin: 360 }, { date: "2026-12-02", wakeMin: 370 }, { date: "2026-12-03", wakeMin: 380 }, { date: "2026-12-05", wakeMin: 480 }];
    expect(usualWake("2026-12-07", wakes)).toBe(370);
    expect(usualWake("2026-12-06", wakes)).toBe(480);
    expect(usualWake("2026-12-07", wakes, { weekdayWake: 345 })).toBe(345);
  });
  it("is one or two short lines", () => {
    const p = briefingPush("Recovered: go for it.\nHRV back to normal.\nToday: 800m Repeats. Quality day: 480-560 g carbs.");
    expect(p.body).toBe("Recovered: go for it.\nToday: 800m Repeats. Quality day: 480-560 g carbs.");
    expect(briefingPush("x".repeat(400)).body.length).toBeLessThanOrEqual(171);
  });
});

describe("decision pushes", () => {
  const pending = [
    { id: 1, type: "carbs", createdAt: "2026-12-07T06:00:00Z" },
    { id: 2, type: "swap-run", createdAt: "2026-12-07T06:10:00Z" },
    { id: 3, type: "runna-change", createdAt: "2026-12-07T06:20:00Z" },
  ];
  it("pushes only decision types, oldest first, once", () => {
    expect(decisionToPush({ nowMin: 480, pending, alreadyPushed: new Set(), nonUrgentSentToday: 0 })).toEqual({ id: 2, urgent: false });
    expect(decisionToPush({ nowMin: 480, pending, alreadyPushed: new Set(["2"]), nonUrgentSentToday: 0 })?.id).toBe(3);
  });
  it("caps non-urgent at one a day and keeps quiet at night; pain and race still go", () => {
    expect(decisionToPush({ nowMin: 480, pending, alreadyPushed: new Set(), nonUrgentSentToday: 1 })).toBeNull();
    expect(decisionToPush({ nowMin: 1320, pending, alreadyPushed: new Set(), nonUrgentSentToday: 0 })).toBeNull();
    const pain = [...pending, { id: 9, type: "niggle", createdAt: "2026-12-07T22:00:00Z" }];
    expect(decisionToPush({ nowMin: 1320, pending: pain, alreadyPushed: new Set(), nonUrgentSentToday: 1 })).toEqual({ id: 9, urgent: true });
  });
  it("opens the card on Today", () => {
    expect(decisionPush({ id: 2, title: "800s → 10 km easy", body: "Recovery is off today. Accept to run it easy." })).toEqual({ title: "800s → 10 km easy", body: "Recovery is off today.", url: "/?decision=2#decisions" });
  });
});

import { matchPair } from "./shoes/load";
import { DEFAULT_PAIRS } from "./shoes/rotation";
describe("shoe from Garmin gear", () => {
  it("matches the rotation by name", () => {
    expect(matchPair(["ASICS Novablast 6"], DEFAULT_PAIRS)).toBe("novablast6");
    expect(matchPair(["Saucony Endorphin Speed 5"], DEFAULT_PAIRS)).toBe("speed5");
    expect(matchPair(["Endorphin Azura"], DEFAULT_PAIRS)).toBe("azura");
    expect(matchPair(["Old trail shoes"], DEFAULT_PAIRS)).toBeNull();
  });
});

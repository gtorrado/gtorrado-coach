import { describe, expect, it } from "vitest";
import { behindDays, overdueDays, dedupe, desiredEvents, doneKey, localPlus, signature } from "./strength-calendar";
import type { GEvent } from "./google";
import type { PlanDay } from "./strength-plan";

const day = (date: string, p: Partial<PlanDay> = {}): PlanDay => ({
  date, mode: "off", session: null, title: null, done: null, run: null, light: false, flags: [], why: null, ...p,
});

describe("strength calendar", () => {
  it("adds wall-clock minutes", () => {
    expect(localPlus("2026-12-01 18:05:12", 52)).toBe("2026-12-01T18:57:12");
    expect(localPlus("2026-12-01 23:30:00", 45)).toBe("2026-12-02T00:15:00");
  });

  it("makes an all-day event for a planned day, nothing for an off day", () => {
    const days = [
      day("2026-12-02", { mode: "gym", session: "a", title: "Strength A: legs + push", why: "Legs go here." }),
      day("2026-12-03"),
      day("2026-12-04", { mode: "home", session: "home-upper", title: "Home: upper + core" }),
    ];
    const w = { "2026-12-02": { minutes: 45, exercises: [{ name: "Back squat", target: "Top set 80 kg × 5-6" }] } } as never;
    const e = desiredEvents(days, w, [], "https://app");
    expect(Object.keys(e)).toEqual(["2026-12-02", "2026-12-04"]);
    expect(e["2026-12-02"].summary).toBe("🏋️ Strength A: legs + push");
    expect(e["2026-12-02"].start).toEqual({ date: "2026-12-02" });
    expect(e["2026-12-02"].end).toEqual({ date: "2026-12-03" });
    expect(e["2026-12-02"].description).toContain("• Back squat: Top set 80 kg × 5-6");
    expect(e["2026-12-04"].summary).toBe("🏠 Home: upper + core");
  });

  it("moves a done session to the real start and end time", () => {
    const days = [day("2026-12-01", { mode: "gym", session: "upper", title: "Upper + Core", done: "Upper + Core" })];
    const acts = [{ id: 1, type: "strength_training", name: "Upper + Core", start_local: "2026-12-01 07:10:00", duration_min: 48.6, avg_hr: 112,
      description: "Logged with hevy2garmin\n• Warm up: 5 min\n• Bench press: 60kg × 8, 65kg × 6" }];
    const e = desiredEvents(days, {}, acts, "https://app")["2026-12-01"];
    expect(e.summary).toBe("🏋️ Upper + Core");
    expect(e.start).toEqual({ dateTime: "2026-12-01T07:10:00", timeZone: "Europe/London" });
    expect(e.end).toEqual({ dateTime: "2026-12-01T07:59:00", timeZone: "Europe/London" });
    expect(e.description).toContain("Done: 07:10 to 07:59 · 49 min · average HR 112");
    expect(e.description).toContain("• Bench press: 60kg × 8, 65kg × 6");
    expect(e.description).not.toContain("Warm up");
  });

  it("changes the signature only when the event changes", () => {
    const e = desiredEvents([day("2026-12-02", { mode: "gym", session: "a", title: "A" })], {}, [], "x")["2026-12-02"];
    expect(signature(e)).toBe(signature({ ...e }));
    expect(signature(e)).not.toBe(signature({ ...e, summary: "B" }));
  });

  it("keeps one app event per day and lists the others for deletion", () => {
    const ev = (id: string, start: GEvent["start"]): GEvent => ({ id, status: "confirmed", updated: "", start, end: start });
    const events = [
      ev("a1", { date: "2026-12-02" }), ev("a2", { date: "2026-12-02" }), ev("a3", { date: "2026-12-02" }),
      ev("b1", { dateTime: "2026-11-30T19:02:44Z" }), ev("b2", { dateTime: "2026-11-30T19:02:44Z" }),
      ev("c1", { date: "2026-12-04" }),
    ];
    const stored = { "2026-12-02": { id: "a2", sig: "x", cal: "cal" }, "2026-11-30": { id: "gone", sig: "y", cal: "cal" } };
    const r = dedupe(events, stored, "cal");
    expect(r.extra.sort()).toEqual(["a1", "a3", "b2"]);
    expect(r.stored["2026-12-02"]).toEqual({ id: "a2", sig: "x", cal: "cal" });
    expect(r.stored["2026-11-30"]).toEqual({ id: "b1", sig: "", cal: "cal" });
    expect(r.stored["2026-12-04"]).toEqual({ id: "c1", sig: "", cal: "cal" });
  });

  it("spots a workout the calendar doesn't show yet, or shows without its Hevy sets", () => {
    const bare = { id: 1, name: "Strength", type: "strength_training", start_local: "2026-12-07 18:32:24", description: "" } as never;
    const sets = { id: 1, name: "Lower", type: "strength_training", start_local: "2026-12-07 18:32:24", description: "• Squat (Barbell): 85×5\n• Box Jump: 5, 5" } as never;
    const old = { id: 9, name: "Upper", type: "strength_training", start_local: "2026-12-04 18:00:00", description: "" } as never;
    expect(doneKey([sets], "2026-12-07")).toBe("1:2");
    expect(doneKey([sets], "2026-12-06")).toBeNull();
    // Planned event only: behind.
    expect(behindDays([sets], { "2026-12-07": { id: "e", sig: "s" } }, "2026-12-08")).toEqual(["2026-12-07"]);
    // Done event made before the sets arrived: behind.
    expect(behindDays([sets], { "2026-12-07": { id: "e", sig: "s", done: doneKey([bare], "2026-12-07")! } }, "2026-12-08")).toEqual(["2026-12-07"]);
    // Up to date: nothing to do. Older than two days: left alone.
    expect(behindDays([sets, old], { "2026-12-07": { id: "e", sig: "s", done: "1:2" } }, "2026-12-08")).toEqual([]);
  });

  it("flags a workout still missing from the calendar an hour after it ended", () => {
    const a = { id: 2, name: "Upper + Core", type: "strength_training", start_local: "2026-12-08 19:15:28", duration_min: 35, description: "• Lat Pulldown: 75×8" } as never;
    expect(overdueDays([a], {}, "2026-12-08", "2026-12-08T20:30:00")).toEqual([]);
    expect(overdueDays([a], {}, "2026-12-08", "2026-12-08T20:51:00")).toEqual([{ date: "2026-12-08", name: "Upper + Core" }]);
    expect(overdueDays([a], { "2026-12-08": { id: "e", sig: "s", done: "2:1" } }, "2026-12-09", "2026-12-09T10:00:00")).toEqual([]);
  });
});

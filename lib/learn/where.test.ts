import { describe, expect, it } from "vitest";
import { LESSONS } from "./lessons";
import { thisWeek, whereUsed } from "./where";

const S = [
  { date: "2026-12-07", title: "W7 Mon Intervals - K200s", kind: "intervals" },
  { date: "2026-12-09", title: "W7 Wed Intervals - 800m Repeats", kind: "intervals" },
  { date: "2026-12-12", title: "W7 Sat Long Run - 25km", kind: "long" },
];

describe("Learn this week", () => {
  it("picks the lessons for this week of the block", () => {
    const w = thisWeek(LESSONS, 7);
    expect(w.length).toBeGreaterThan(0);
    for (const l of w) expect(l.weeks[0] <= 7 && 7 <= l.weeks[1]).toBe(true);
  });
  it("links a lesson to the next session it applies to", () => {
    const vo2 = LESSONS.find((l) => l.topic === "VO2 max and threshold")!;
    expect(whereUsed(vo2, S, "2026-12-08")).toBe("Used in Wed's 800m Repeats");
    expect(whereUsed(vo2, S, "2026-12-10")).toBe("Used in last Wed's 800m Repeats");
    expect(whereUsed(LESSONS.find((l) => l.topic === "Recovery")!, S, "2026-12-08")).toBeNull();
    expect(whereUsed(LESSONS.find((l) => l.topic === "Easy running")!, [{ date: "2026-12-08", title: "W7 Tue Easy Run", kind: "easy" }], "2026-12-08")).toBe("Used in Tue's Easy Run");
  });
});

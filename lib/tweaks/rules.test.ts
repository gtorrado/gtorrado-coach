import { describe, expect, it } from "vitest";
import { canUndo, strengthDiff } from "./rules";
import { swapOptions } from "./swaps";

describe("gym tweaks", () => {
  it("names the strength sessions that moved", () => {
    expect(strengthDiff([{ date: "2026-12-09", title: "Lower" }, { date: "2026-12-11", title: null }], [{ date: "2026-12-09", title: null }, { date: "2026-12-11", title: "Lower" }]))
      .toEqual(["Lower moves from Wednesday to Friday."]);
    expect(strengthDiff([{ date: "2026-12-09", title: "Lower" }], [{ date: "2026-12-09", title: "Upper + Core" }])).toEqual(["Wednesday becomes Upper + Core (was Lower)."]);
    expect(strengthDiff([{ date: "2026-12-09", title: "Lower" }], [])).toEqual(["Lower on Wednesday comes out of the plan."]);
  });
  it("undo lasts 24 hours", () => {
    const now = Date.parse("2026-12-08T10:00:00Z");
    expect(canUndo("2026-12-07T11:00:00Z", now)).toBe(true);
    expect(canUndo("2026-12-07T09:00:00Z", now)).toBe(false);
  });
  it("swap options say what each keeps or loses", () => {
    const o = swapOptions("Back squat");
    expect(o[0]).toMatchObject({ name: "Hack squat", good: true });
    expect(o.find((x) => x.name === "Goblet squat")?.line).toMatch(/^You lose/);
    expect(swapOptions("Unknown thing")).toEqual([]);
  });
});

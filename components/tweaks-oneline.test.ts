import { describe, expect, it } from "vitest";
import { oneLine } from "./tweaks";

describe("What changed, one line", () => {
  it("compacts week moves", () => {
    expect(oneLine({ kind: "gym-week", title: "Strength week of 7 Dec changed", lines: ["Lower moves from Wednesday to Thursday.", "Friday becomes Upper + Core (was Full Body).", "Full Body on Saturday comes out of the plan."] }))
      .toBe("Lower: Wed → Thu · Fri: Full Body → Upper + Core · Full Body on Sat dropped");
    expect(oneLine({ kind: "gym-swap", title: "Swapped: Back squat → Hack squat", lines: ["x"] })).toBe("Swapped: Back squat → Hack squat");
  });
});

describe("who and when", () => {
  it("says who made it and when, in London time", async () => {
    const { madeBy, when } = await import("./tweaks");
    expect(madeBy("gym-week")).toBe("You, in My week");
    const now = new Date("2026-12-08T11:30:00Z");
    expect(when("2026-12-08T09:05:00Z", now)).toBe("today 09:05");
    expect(when("2026-12-07T18:27:00Z", now)).toBe("yesterday 18:27");
  });
});

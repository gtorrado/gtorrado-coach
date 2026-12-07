import { describe, expect, it } from "vitest";
import { oneLine } from "./tweaks";

describe("What changed, one line", () => {
  it("compacts week moves", () => {
    expect(oneLine({ kind: "gym-week", title: "Strength week of 7 Dec changed", lines: ["Lower moves from Wednesday to Thursday.", "Friday becomes Upper + Core (was Full Body).", "Full Body on Saturday comes out of the plan."] }))
      .toBe("Lower: Wed → Thu · Fri: Full Body → Upper + Core · Full Body on Sat dropped");
    expect(oneLine({ kind: "gym-swap", title: "Swapped: Back squat → Hack squat", lines: ["x"] })).toBe("Swapped: Back squat → Hack squat");
  });
});

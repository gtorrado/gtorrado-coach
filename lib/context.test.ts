import { describe, expect, it } from "vitest";
import { coachReview, contextFrom } from "./session-review";
import { reconsider, tidyReplies, type Reply } from "./replies";

const GT = "carrying a backpack commuting to the office at around 4/5kg, also the route seems to be slightly uphill maybe you can check?";
const run = { id: 1, type: "running", name: "W5 Fri Easy Run", start_local: "2026-11-27 07:51:24", distance_km: 10, duration_min: 60.9, avg_pace: "6:05/km", avg_hr: 136,
  elevation_gain_m: 40, hr_zones: { z1_min: 0.6, z2_min: 41.6, z3_min: 18.4, z4_min: 0, z5_min: 0 } };

describe("comment context", () => {
  it("reads the backpack, its weight and the hill question", () => {
    expect(contextFrom([GT])).toMatchObject({ backpack: true, backpackKg: "4-5", hills: true });
  });
  it("answers a backpack comment, and 'uphill' counts as hills", () => {
    expect(reconsider(GT).response).toMatch(/backpack/);
    expect(reconsider("the route was uphill").response).toMatch(/Hills/);
  });
  it("an easy run with a backpack isn't marked as drifting, and the route's climb is checked", () => {
    const r = coachReview(run, null, "easy", null, [], [GT])!;
    expect(r.headline).toMatch(/backpack/);
    expect(r.went.join(" ")).toMatch(/40 m of climbing over 10.0 km \(about 4 m per km\)/);
    expect(r.work.join(" ")).not.toMatch(/zone 3 or above/);
  });
  it("without the comment, the drift is flagged as before", () => {
    expect(coachReview({ ...run, avg_hr: 156 }, null, "easy", null, [])!.work.join(" ")).toMatch(/zone 3 or above/);
    // At 136 bpm it's under GT's easy ceiling: easy, whatever Garmin's zones say.
    expect(coachReview(run, null, "easy", null, [])!.headline).toMatch(/proper easy run/);
  });
  it("shows the same comment once", () => {
    const row = (id: number, reply: string) => ({ id, date: "2026-11-27", noteCode: "session-review", noteText: "", reply, response: "x", responseSource: "rules", resolved: false, createdAt: new Date() }) as Reply;
    expect(tidyReplies([row(2, GT + " "), row(1, GT)])).toHaveLength(1);
  });
});

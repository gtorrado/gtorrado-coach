import { describe, expect, it } from "vitest";
import { shortReview, tighten } from "./short";

const long = "Your reps were very even all session long, with the first and the last within two seconds of each other, which is exactly what we want at this stage of the block.";

describe("short run reviews", () => {
  it("keeps at most 2 bullets of at most 20 words per chip", () => {
    const r = shortReview({ headline: "Strong session.", went: [long, long, long], work: [long], next: [long, long] });
    for (const xs of [r.went, r.improve, r.next]) {
      expect(xs.length).toBeLessThanOrEqual(2);
      for (const x of xs) expect(x.split(/\s+/).length, x).toBeLessThanOrEqual(20);
    }
  });
  it("drops the forecast and sleep from reviews", () => {
    const r = shortReview({ headline: "Good.", went: ["On track for 2:52 in London.", "Even splits."], work: ["Sleep was 6.1 h last night."], next: ["Easy 12 km tomorrow."], stand: ["Forecast 2:56."] });
    expect(r.went).toEqual(["Even splits."]);
    expect(r.improve).toEqual([]);
  });
  it("keeps paces like 4:05/km", () => expect(shortReview({ headline: "x", went: ["Held 4:05/km on the reps."], work: [], next: [] }).went).toHaveLength(1));
  it("cuts at a colon before a hard cut", () => expect(tighten("Easy pace held well on the hills: the backpack added about 8 bpm, so judge it by pace and breathing instead of heart rate zones")).toBe("Easy pace held well on the hills."));
});

describe("v3: one tip", () => {
  it("is the execution lesson first, then improve, then next", () => {
    expect(shortReview({ headline: "x", went: [], work: ["Start slower."], next: ["Easy tomorrow."], lesson: ["Run the first rep at the slow end."] }).tip).toBe("Run the first rep at the slow end.");
    expect(shortReview({ headline: "x", went: [], work: [], next: ["Easy tomorrow."] }).tip).toBe("Easy tomorrow.");
    expect(shortReview({ headline: "x", went: ["Fine."], work: [], next: [] }).tip).toBeNull();
  });
});

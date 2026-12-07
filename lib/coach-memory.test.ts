import { describe, expect, it } from "vitest";
import { applyChange, deletedItems, EMPTY, mergeMemory, parseStored, SEED, swapItems, swapTake, topReasons } from "./coach-memory";

const auto = swapItems([{ date: "2026-11-30", planned: "Back squat", done: "Single-leg press" }]);

describe("coach memory", () => {
  it("merges seeds, the log and GT's own, with edits and deletions on top", () => {
    let s = applyChange(EMPTY, { action: "edit", id: "ankle", text: "Ankle is fine now." });
    s = applyChange(s, { action: "delete", id: "length" });
    s = applyChange(s, { action: "add", text: "Shoulder tight on overhead press.", today: "2026-12-07" });
    const m = mergeMemory(auto, parseStored(JSON.stringify(s)));
    expect(m.find((x) => x.id === "ankle")).toMatchObject({ text: "Ankle is fine now.", edited: true });
    expect(m.some((x) => x.id === "length")).toBe(false);
    expect(m.find((x) => x.id === "you:1")).toMatchObject({ source: "you", label: "shoulder tight on" });
    expect(m.find((x) => x.id === "swap:2026-11-30")?.text).toContain("back squat → single-leg press");
    expect(deletedItems(auto, s).map((x) => x.id)).toEqual(["length"]);
    const back = applyChange(s, { action: "restore", id: "length" });
    expect(mergeMemory(auto, back).length).toBe(SEED.length + auto.length + 1);
    expect(mergeMemory(auto, applyChange(s, { action: "delete", id: "you:1" })).some((x) => x.id === "you:1")).toBe(false);
  });

  it("survives a broken setting", () => {
    expect(parseStored("{nope")).toEqual(EMPTY);
    expect(parseStored(null)).toEqual(EMPTY);
  });

  it("puts pain and readiness first, keeps 3, one line each, and cites what it used", () => {
    const why = [
      "From your strength plan: Strength A.",
      "Ankle primer first, as always.",
      "Legs today: Saturday's long run is 72 h away, so the hard leg work fits here. More words to explain the timing.",
      "Lighter session: your HRV is below normal.",
      "Your left knee pain from Monday: step-ups swapped for a wall sit.",
    ];
    const ex = [{ name: "Back squat", rx: "Back squat: 82.5 kg (+5 kg, the most for one session)." }];
    const r = topReasons(why, ex, mergeMemory([], EMPTY));
    expect(r).toHaveLength(3);
    expect(r[0].text).toMatch(/knee pain/);
    expect(r[1].text).toMatch(/HRV/);
    expect(r[2]).toEqual({ text: "Legs today: Saturday's long run is 72 h away, so the hard leg work fits here.", cites: ["run timing"] });
    const capped = topReasons([], ex, mergeMemory([], EMPTY));
    expect(capped[0]).toEqual({ text: "Back squat: up by the most allowed in one session.", cites: ["progression cap"] });
  });

  it("never cites an item GT deleted", () => {
    const mem = mergeMemory([], applyChange(EMPTY, { action: "delete", id: "legs-timing" }));
    const r = topReasons(["Legs today: the long run is on Saturday."], [], mem);
    expect(r[0].cites).toEqual([]);
  });

  it("gives a swap a one-line take", () => {
    expect(swapTake("Good swap. Hack squat keeps the purpose of back squat: heavy legs. Log it in Hevy.")).toBe("Good swap: Hack squat keeps the purpose of back squat: heavy legs.");
  });
});

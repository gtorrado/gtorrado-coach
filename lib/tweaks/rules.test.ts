import { describe, expect, it } from "vitest";
import { applyRunTweaks, canUndo, checkRunTweak, runnaLine, strengthDiff, type PlanRun } from "./rules";
import { swapOptions } from "./swaps";

// Week of Mon 7 Dec 2026.
const W: PlanRun[] = [
  { date: "2026-12-07", title: "W7 Mon Intervals - K200s", kind: "intervals", km: 12 },
  { date: "2026-12-08", title: "W7 Tue Easy Run", kind: "easy", km: 10 },
  { date: "2026-12-09", title: "W7 Wed Tempo - Over and Unders", kind: "tempo", km: 12 },
  { date: "2026-12-10", title: "W7 Thu Easy Run", kind: "easy", km: 10 },
  { date: "2026-12-12", title: "W7 Sat Long Run - 25km", kind: "long", km: 25 },
];
const km = { km: (r: PlanRun) => r.km, setKm: (r: PlanRun, k: number) => ({ ...r, km: k }) };
const ref = (i: number) => ({ date: W[i].date, title: W[i].title });

describe("run tweak overlay", () => {
  it("moves, shortens, swaps to easy and skips", () => {
    expect(applyRunTweaks(W, [{ kind: "run-move", run: ref(2), to: "2026-12-11" }], km).find((r) => r.kind === "tempo")?.date).toBe("2026-12-11");
    expect(applyRunTweaks(W, [{ kind: "run-shorten", run: ref(4), km: 20 }], km).at(-1)?.km).toBe(20);
    const easy = applyRunTweaks(W, [{ kind: "run-easy", run: ref(2) }], km)[2];
    expect(easy.kind).toBe("easy");
    expect(easy.title).toBe("Easy run 12 km (was Over and Unders)");
    expect(applyRunTweaks(W, [{ kind: "run-skip", run: ref(1) }], km)).toHaveLength(4);
  });
  it("chains tweaks, and stops applying once Runna has the change", () => {
    const moved = applyRunTweaks(W, [{ kind: "run-move", run: ref(2), to: "2026-12-11" }, { kind: "run-shorten", run: { date: "2026-12-11", title: W[2].title }, km: 8 }], km);
    expect(moved.find((r) => r.kind === "tempo")).toMatchObject({ date: "2026-12-11", km: 8 });
    // GT moved it in Runna: the run sits on Friday, so the Wednesday tweak matches nothing.
    const runna = W.map((r, i) => (i === 2 ? { ...r, date: "2026-12-11" } : r));
    expect(applyRunTweaks(runna, [{ kind: "run-move", run: ref(2), to: "2026-12-11" }], km)).toEqual([...runna].sort((a, b) => a.date.localeCompare(b.date)));
  });
});

describe("rule check", () => {
  it("warns about hard days back to back and a quality day before the long run", () => {
    const c = checkRunTweak(W, { kind: "run-move", run: ref(2), to: "2026-12-11" }, "2026-12-07");
    expect(c.warnings.join(" ")).toMatch(/day before Long Run|48 h/);
    expect(c.lines[0]).toBe("Over and Unders moves from Wednesday to Friday.");
    const b2b = checkRunTweak(W, { kind: "run-move", run: ref(2), to: "2026-12-08" }, "2026-12-07");
    expect(b2b.warnings.join(" ")).toMatch(/back to back/);
    expect(b2b.warnings.join(" ")).toMatch(/two runs that day/);
  });
  it("a safe move has no warnings", () => {
    expect(checkRunTweak(W, { kind: "run-move", run: ref(1), to: "2026-12-11" }, "2026-12-07").warnings).toEqual([]);
  });
  it("moving onto the rest day after the long run", () => {
    expect(checkRunTweak(W, { kind: "run-move", run: ref(3), to: "2026-12-13" }, "2026-12-07").warnings.join(" ")).toMatch(/rest day after the long run/);
  });
  it("shortening the long run a lot warns; the week's km changes", () => {
    const c = checkRunTweak(W, { kind: "run-shorten", run: ref(4), km: 15 }, "2026-12-07");
    expect(c.warnings[0]).toMatch(/key endurance session/);
    expect(c.lines).toContain("This week: 69 → 59 km.");
  });
  it("tells GT exactly what to change in Runna", () => {
    expect(runnaLine({ kind: "run-move", run: ref(2), to: "2026-12-11" }, W[2])).toBe('In Runna: open "Over and Unders" on Wednesday → ⋯ → Move, and pick Friday.');
    expect(runnaLine({ kind: "run-easy", run: ref(2) }, W[2])).toContain("easy run of 12 km");
  });
});

describe("strength re-plan lines, undo window, swaps", () => {
  it("names the strength sessions that moved", () => {
    expect(strengthDiff([{ date: "2026-12-09", title: "Lower" }, { date: "2026-12-11", title: null }], [{ date: "2026-12-09", title: null }, { date: "2026-12-11", title: "Lower" }]))
      .toEqual(["Strength: Lower moves from Wednesday to Friday."]);
    expect(strengthDiff([{ date: "2026-12-09", title: "Lower" }], [{ date: "2026-12-09", title: "Upper + Core" }])).toEqual(["Strength: Wednesday becomes Upper + Core (was Lower)."]);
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

describe("run names", () => {
  it("keeps the session type when the name is only a distance", async () => {
    const { runName } = await import("./rules");
    expect(runName("W7 Sat Long Run - 25km")).toBe("Long Run 25km");
    expect(runName("W7 Wed Tempo - Over and Unders")).toBe("Over and Unders");
  });
});

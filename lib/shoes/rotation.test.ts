import { describe, expect, it } from "vitest";
import { DEFAULT_PAIRS, assignShoes, pairStatus, runKind, shoeAlerts, testVerdict, TEST_SEED, type SRun } from "./rotation";

let n = 0;
const r = (date: string, kind: SRun["kind"], p: Partial<SRun> = {}): SRun => ({ id: ++n, date, km: 12, kind, travel: false, pace: kind === "tempo", stated: null, longTomorrow: false, ...p });
const shoe = (runs: SRun[], race: Record<string, string> = {}) => { const a = assignShoes(runs, DEFAULT_PAIRS, race); return runs.map((x) => a.get(x.id)?.pair); };

describe("which shoe was worn: default rules", () => {
  it("follows the table in order", () => {
    // Mon 21 Dec intervals, Tue easy (first of week), Wed tempo, Thu easy, Fri easy before Sat long, Sat long.
    expect(shoe([r("2026-12-21", "intervals"), r("2026-12-22", "easy"), r("2026-12-23", "tempo"), r("2026-12-24", "easy"),
      r("2026-12-25", "easy", { longTomorrow: true }), r("2026-12-26", "long")]))
      .toEqual(["speed5", "novablast6", "speed5", "azura", "novablast6", "azura"]);
  });
  it("travel runs go in the Azura, stated shoes win", () => {
    expect(shoe([r("2026-12-28", "easy", { travel: true })])).toEqual(["azura"]);
    expect(shoe([r("2026-12-29", "easy", { stated: "adios4" })])).toEqual(["adios4"]);
    const a = assignShoes([r("2026-12-30", "easy", { stated: "novablast6" })], DEFAULT_PAIRS);
    expect([...a.values()][0].assumed).toBe(false);
  });
  it("logged exceptions: the 16 Dec tempo in the Adios, New York in the Novablast", () => {
    expect(shoe([r("2026-12-16", "tempo"), r("2026-11-12", "long", { travel: true })])).toEqual(["adios4", "novablast6"]);
  });
  it("no pair on back-to-back days for easy and long runs", () => {
    // Tue easy is first of week (Novablast); Wed easy default Azura; Thu easy default Azura again → Novablast.
    expect(shoe([r("2027-01-05", "easy"), r("2027-01-06", "easy"), r("2027-01-07", "easy")])).toEqual(["novablast6", "azura", "novablast6"]);
    // Easy run before a long run in the Novablast, so the long run keeps the Azura.
    expect(shoe([r("2027-01-08", "easy", { longTomorrow: true }), r("2027-01-09", "long")]).at(-1)).toBe("azura");
  });
  it("races use the chosen race shoe, else the Speed 5; never the Speed 5 for easy or long", () => {
    expect(shoe([r("2026-12-26", "race", { race: "São Silvestre" })])).toEqual(["speed5"]);
    expect(shoe([r("2026-12-26", "race", { race: "São Silvestre" })], { "São Silvestre": "adios4" })).toEqual(["adios4"]);
  });
  it("a pair past its retire km stops getting runs", () => {
    const pairs = DEFAULT_PAIRS.map((p) => (p.id === "azura" ? { ...p, baseKm: 795 } : p));
    const runs = [r("2027-01-12", "long", { km: 10 }), r("2027-01-16", "long", { km: 30 })];
    const a = assignShoes(runs, pairs);
    expect(runs.map((x) => a.get(x.id)?.pair)).toEqual(["azura", "novablast6"]);
  });
  it("Runna kinds and titles", () => {
    expect(runKind("threshold", null)).toBe("tempo");
    expect(runKind(null, "W8 Mon Intervals - Fast 8-4-2s")).toBe("intervals");
    expect(runKind(null, "W7 Sat Long Run - 24km Long Run")).toBe("long");
  });
});

describe("km, projections and heads-ups", () => {
  const today = "2026-12-16";
  // Two weeks of Runna: ~48 km a week on the Azura (long + easy), quality on the Speed 5.
  const plan: SRun[] = [];
  for (let w = 0; w < 6; w++) {
    const mon = new Date(Date.UTC(2026, 11, 21 + w * 7));
    const d = (k: number) => new Date(mon.getTime() + k * 864e5).toISOString().slice(0, 10);
    plan.push(r(d(0), "intervals", { km: 13, id: -100 - w * 10 }), r(d(1), "easy", { id: -101 - w * 10 }), r(d(2), "tempo", { km: 11, id: -102 - w * 10 }),
      r(d(3), "easy", { id: -103 - w * 10 }), r(d(4), "easy", { longTomorrow: true, id: -104 - w * 10 }), r(d(5), "long", { km: 26, id: -105 - w * 10 }));
  }
  const st = pairStatus(DEFAULT_PAIRS, [r("2026-12-16", "tempo", { km: 11.26 })], plan, {}, today);
  const by = (id: string) => st.find((x) => x.pair.id === id)!;
  it("starts from the log's km; the log-day run isn't counted twice", () => {
    expect(by("speed5").km).toBe(432);
    expect(by("adios4").km).toBe(11);
    expect(by("alphafly3").state).toBe("new");
  });
  it("projects when the Azura hits 600 and the order-by date", () => {
    expect(by("azura").warnOn! > today).toBe(true);
    expect(by("azura").warnOn).toBe("2027-01-02"); // 38 km a week in this plan
    expect(by("azura").orderBy).not.toBeNull();
  });
  it("cards: order the Azura, pick a São Silvestre shoe, no debut of the Adios", () => {
    const races = [{ name: "São Silvestre de Lisboa", short: "São Silvestre", date: "2026-12-26", distanceKm: 10 }];
    const near = pairStatus(DEFAULT_PAIRS.map((p) => (p.id === "azura" ? { ...p, baseKm: 575 } : p)), [], plan, {}, today);
    const ids = shoeAlerts({ today, status: near, raceShoes: {}, races, todayRun: null }).map((a) => a.id);
    expect(ids).toContain("shoe-order:azura");
    expect(ids).toContain("shoe-race-pick:2026-12-26");
    const ids2 = shoeAlerts({ today, status: st, raceShoes: { "São Silvestre de Lisboa": "adios4" }, races, todayRun: null }).map((a) => a.id);
    expect(ids2).toContain("shoe-debut:2026-12-26");
    const ordered = pairStatus(DEFAULT_PAIRS.map((p) => (p.id === "azura" ? { ...p, baseKm: 575, ordered: today } : p)), [], plan, {}, today);
    expect(shoeAlerts({ today, status: ordered, raceShoes: {}, races: [], todayRun: null }).map((a) => a.id)).not.toContain("shoe-order:azura");
  });
  it("first run in a new pair: only on an easy day", () => {
    expect(shoeAlerts({ today, status: st, raceShoes: {}, races: [], todayRun: { kind: "easy", pace: false } }).map((a) => a.id)).toContain("shoe-first:alphafly3");
    expect(shoeAlerts({ today, status: st, raceShoes: {}, races: [], todayRun: { kind: "tempo", pace: true } }).map((a) => a.id)).not.toContain("shoe-first:alphafly3");
  });
  it("weeks 11-13: marathon-pace work in the race shoe", () => {
    const a = shoeAlerts({ today: "2027-01-06", status: st, raceShoes: {}, races: [], todayRun: { kind: "tempo", pace: true } });
    expect(a.find((x) => x.id === "shoe-mp-block")?.title).toMatch(/Adios Pro 4 or Alphafly 3/);
  });
});

describe("super shoe test", () => {
  it("compares the Adios to the Speed 5 at the same pace", () => {
    expect(testVerdict(TEST_SEED, DEFAULT_PAIRS)[0]).toBe("Adios Pro 4 (1 run): −3 bpm, −8 W, −8 ms contact, −1 effort vs the Speed 5 at the same pace.");
  });
});

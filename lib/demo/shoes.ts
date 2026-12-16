/** Shoe log fixtures for /demo (DEMO_MODE=1 only): Wed 16 Dec 2026, GT's log, and a Runna-like plan to London. */
import { DEFAULT_PAIRS, TEST_SEED, assignShoes, pairStatus, shoeAlerts, testVerdict, type SRun } from "../shoes/rotation";
import type { ShoeBook } from "../shoes/load";

export function demoShoeBook(raceShoes: Record<string, string> = {}): ShoeBook {
  const today = "2026-12-16";
  const done: SRun[] = [
    { id: 1, date: "2026-12-14", km: 13.9, kind: "intervals", travel: false, pace: false, stated: null, longTomorrow: false },
    { id: 2, date: "2026-12-15", km: 11.6, kind: "easy", travel: false, pace: false, stated: null, longTomorrow: false },
    { id: 3, date: "2026-12-16", km: 11.3, kind: "tempo", travel: false, pace: true, stated: null, longTomorrow: false },
  ];
  const planned: SRun[] = [];
  let id = -1;
  const add = (date: string, kind: SRun["kind"], km: number, extra: Partial<SRun> = {}) => planned.push({ id: id--, date, km, kind, travel: false, pace: kind === "tempo", stated: null, longTomorrow: false, ...extra });
  const d = (base: number, k: number) => new Date(Date.UTC(2026, 11, base + k)).toISOString().slice(0, 10);
  add("2026-12-17", "easy", 12); add("2026-12-18", "easy", 12, { longTomorrow: true }); add("2026-12-19", "long", 26);
  for (let w = 0; w < 18; w++) {
    const m = 21 + w * 7;
    if (m === 28) { add(d(m, 0), "easy", 14, { travel: true }); continue; } // ski week
    add(d(m, 0), "intervals", 13); add(d(m, 1), "easy", 12); add(d(m, 2), "tempo", 12); add(d(m, 3), "easy", 12);
    add(d(m, 4), "easy", 10, { longTomorrow: m !== 21 }); if (m === 21) add(d(m, 5), "race", 10, { race: "São Silvestre de Lisboa" }); else add(d(m, 5), "long", 28, { pace: true });
  }
  const races = [
    { name: "São Silvestre de Lisboa", short: "São Silvestre", date: "2026-12-26", distanceKm: 10 },
    { name: "Cascais Half", short: "Cascais", date: "2027-02-07", distanceKm: 21.1 },
    { name: "TCS London Marathon", short: "London", date: "2027-04-25", distanceKm: 42.2 },
  ];
  const status = pairStatus(DEFAULT_PAIRS, done, planned, raceShoes, today);
  const a = assignShoes(done, DEFAULT_PAIRS, raceShoes);
  const short = new Map(DEFAULT_PAIRS.map((p) => [p.id, p.short]));
  const tags = Object.fromEntries(done.map((r) => { const x = a.get(r.id)!; return [r.id, { activityId: r.id, date: r.date, pair: x.pair, short: short.get(x.pair)!, assumed: x.assumed, why: x.why }]; }));
  return {
    today, pairs: DEFAULT_PAIRS, status, raceShoes, races, tags,
    options: status.map((x) => ({ id: x.pair.id, short: x.pair.short })),
    alerts: shoeAlerts({ today, status, raceShoes, races, todayRun: null }),
    test: TEST_SEED, verdict: testVerdict(TEST_SEED, DEFAULT_PAIRS),
  };
}

/**
 * GT's shoe log and rotation rules (from "Shoe log and rotation rules - for coach", 16 Dec 2026). Pure.
 *
 * Garmin has no shoe on most runs, so the app infers the shoe from the default rules below, and GT corrects it
 * with one tap in the run review only when it differs. Km are the full Garmin distance (warm-up and cool-down in),
 * added on top of each pair's logged km as of the log date.
 */

/** speed: intervals, tempo, races. daily: long, easy, travel. easy: easy runs. super: race shoes on test. */
export type Role = "speed" | "daily" | "easy" | "super";

export type Pair = {
  id: string; name: string; short: string; role: Role; roleLabel: string;
  /** Purchase date: km count from here. */
  bought: string;
  warnKm: number | null; retireKm: number | null;
  /** Km already on the pair at `baseAsOf` (end of that day). Runs after it are added. */
  baseKm: number; baseAsOf: string;
  /** Date GT ordered its replacement (stops the "order" card). */
  ordered?: string | null;
  /** Set when GT retires it by hand (or a replacement takes over). */
  retired?: string | null;
  /** For a replacement pair: the id of the pair it replaces. */
  replaces?: string | null;
};

export const LOG_DATE = "2026-12-16";
/** The order card shows once Runna's plan takes a pair to its warn km within this many days (GT's log: order the Azura ~1.5 weeks out, the Speed 5 ~3-4 weeks out). */
export const ORDER_LEAD_DAYS = 28;

export const DEFAULT_PAIRS: Pair[] = [
  { id: "speed5", name: "Saucony Endorphin Speed 5", short: "Speed 5", role: "speed", roleLabel: "Intervals, tempo, races", bought: "2026-05-23", warnKm: 500, retireKm: 650, baseKm: 432, baseAsOf: LOG_DATE },
  { id: "azura", name: "Saucony Endorphin Azura", short: "Azura", role: "daily", roleLabel: "Long, easy, travel", bought: "2026-08-10", warnKm: 600, retireKm: 800, baseKm: 531, baseAsOf: LOG_DATE },
  { id: "novablast6", name: "Asics Novablast 6", short: "Novablast 6", role: "easy", roleLabel: "Easy (first of the week, day before a long run)", bought: "2026-08-08", warnKm: 600, retireKm: 800, baseKm: 248, baseAsOf: LOG_DATE },
  { id: "adios4", name: "Adidas Adizero Adios Pro 4", short: "Adios Pro 4", role: "super", roleLabel: "Super shoe, marathon pace (on test)", bought: "2026-11-12", warnKm: 300, retireKm: 400, baseKm: 11, baseAsOf: LOG_DATE },
  { id: "alphafly3", name: "Nike Alphafly 3 (UK 9)", short: "Alphafly 3", role: "super", roleLabel: "Super shoe candidate (on test)", bought: "2026-11-27", warnKm: null, retireKm: null, baseKm: 0, baseAsOf: LOG_DATE },
];

/** Runs from GT's log that broke the default rules. */
export const EXCEPTIONS: { from: string; to: string; kind?: RunKind; travel?: boolean; pair: string; note: string }[] = [
  { from: "2026-11-01", to: "2026-11-30", travel: true, pair: "novablast6", note: "New York trip, run in the Novablast 6" },
  { from: "2026-12-16", to: "2026-12-16", kind: "tempo", pair: "adios4", note: "First run in the Adios Pro 4" },
];

export type RunKind = "easy" | "long" | "tempo" | "intervals" | "race" | "other";

export type SRun = {
  id: number; date: string; km: number; kind: RunKind;
  /** Started more than 50 km from London. */
  travel: boolean;
  /** Has marathon-pace or faster work in it (tempo, race, a long run with pace blocks). */
  pace: boolean;
  /** The shoe GT stated (run tag, check-in or Garmin gear), as a pair id. */
  stated: string | null;
  /** Runna has a long run the next day. */
  longTomorrow: boolean;
  /** Race name, for race runs. */
  race?: string | null;
};

export type Assigned = { pair: string; assumed: boolean; why: string };

/** Runna kind (or the Garmin title, when Runna has none) to a rotation kind. */
export function runKind(runnaKind: string | null | undefined, title: string | null | undefined): RunKind {
  const k = (runnaKind ?? "").toLowerCase();
  if (k === "long" || k === "easy" || k === "tempo" || k === "intervals" || k === "race") return k;
  if (k === "threshold") return "tempo";
  const t = title ?? "";
  if (/long run/i.test(t)) return "long";
  if (/interval|repeat|fartlek|\d+\s*x\s*\d/i.test(t)) return "intervals";
  if (/tempo|threshold|marathon pace|progress/i.test(t)) return "tempo";
  if (/\brace\b|parkrun|half marathon|10k\b/i.test(t)) return "race";
  return "easy";
}

const add = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monday = (d: string) => add(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));

/** The pair that holds a role on a date: bought by then, not retired, under its retire km. Oldest first. */
function holder(pairs: Pair[], role: Role, date: string, km: Map<string, number>): Pair | null {
  return pairs.filter((p) => p.role === role && p.bought <= date && !(p.retired && p.retired <= date) && !(p.retireKm != null && (km.get(p.id) ?? 0) >= p.retireKm))
    .sort((a, b) => a.bought.localeCompare(b.bought))[0] ?? null;
}

/**
 * The default rules, first match wins: stated > travel (daily) > long (daily) > race (race shoe, else speed) >
 * intervals and tempo (speed) > first easy run of the Mon-Sun week (easy) > other easy (daily, or easy the day
 * before a long run). Easy and long runs never go in the same pair as yesterday: they swap to the other easy shoe.
 * The speed shoe is never used for easy or long runs. Runs are assigned in date order; km run up as they go so a
 * pair past its retire km stops getting runs.
 */
export function assignShoes(runs: SRun[], pairs: Pair[], raceShoes: Record<string, string> = {}, startKm?: Map<string, number>): Map<number, Assigned> {
  const out = new Map<number, Assigned>();
  const km = new Map(startKm ?? pairs.map((p) => [p.id, p.baseKm]));
  const worn = new Map<string, Set<string>>(); // date -> pair ids
  const easyWeeks = new Set<string>();
  const byId = new Map(pairs.map((p) => [p.id, p]));
  for (const r of [...runs].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
    const role = (x: Role) => holder(pairs, x, r.date, km);
    let a: Assigned | null = null;
    const ex = EXCEPTIONS.find((e) => r.date >= e.from && r.date <= e.to && (!e.kind || e.kind === r.kind) && (e.travel === undefined || e.travel === r.travel));
    if (r.stated && byId.has(r.stated)) a = { pair: r.stated, assumed: false, why: "You set this shoe" };
    else if (ex) a = { pair: ex.pair, assumed: false, why: ex.note };
    else if (r.travel) a = pick(role("daily") ?? role("easy"), "Travel run: the Azura");
    else if (r.kind === "long") a = pick(role("daily") ?? role("easy"), "Long run: the Azura");
    else if (r.kind === "race") {
      const chosen = r.race ? raceShoes[r.race] : undefined;
      a = chosen && byId.has(chosen) ? { pair: chosen, assumed: true, why: "Your race shoe for this race" } : pick(role("speed"), "Race: the Speed 5 until a race shoe is chosen");
    } else if (r.kind === "intervals" || r.kind === "tempo") a = pick(role("speed"), r.kind === "tempo" ? "Tempo: the Speed 5 (a super shoe only when you say so)" : "Intervals: the Speed 5");
    else {
      const wk = monday(r.date);
      const first = !easyWeeks.has(wk);
      a = first ? pick(role("easy") ?? role("daily"), "First easy run of the week: the Novablast")
        : r.longTomorrow ? pick(role("easy") ?? role("daily"), "Easy run before a long run: the Novablast")
        : pick(role("daily") ?? role("easy"), "Easy run: the Azura");
    }
    if (r.kind === "easy" || r.kind === "other") easyWeeks.add(monday(r.date));
    // 48-72 h between uses: an easy or long run swaps to the other easy shoe if the default was worn yesterday.
    if (a && a.assumed && !r.travel && (r.kind === "easy" || r.kind === "other" || r.kind === "long") && worn.get(add(r.date, -1))?.has(a.pair)) {
      const p = byId.get(a.pair)!;
      const other = p.role === "daily" ? role("easy") : p.role === "easy" ? role("daily") : null;
      if (other && !worn.get(add(r.date, -1))?.has(other.id)) a = { pair: other.id, assumed: true, why: `${p.short} was worn yesterday, so the ${other.short}` };
    }
    if (!a) continue;
    out.set(r.id, a);
    if (!worn.has(r.date)) worn.set(r.date, new Set());
    worn.get(r.date)!.add(a.pair);
    const p = byId.get(a.pair);
    if (p && r.date > p.baseAsOf) km.set(p.id, (km.get(p.id) ?? 0) + r.km);
  }
  return out;
}

const pick = (p: Pair | null, why: string): Assigned | null => (p ? { pair: p.id, assumed: true, why } : null);

export type PairStatus = {
  pair: Pair; km: number;
  state: "new" | "ok" | "warn" | "retire" | "retired";
  /** Runs counted since the log date, the first and last of them, and how many had pace work. */
  runs: number; firstRun: string | null; lastRun: string | null; paceRuns: number;
  /** From Runna's plan: when the pair reaches its warn and retire km, and the date to order by. */
  warnOn: string | null; retireOn: string | null; orderBy: string | null;
};

/**
 * Km and state per pair. `done` are the Garmin runs (assigned), `planned` are Runna's future runs, assigned with
 * the same rules, to project when each pair hits its limits. Order by = 14 days before it retires (delivery plus
 * a couple of easy runs to break the new pair in), never before today.
 */
export function pairStatus(pairs: Pair[], done: SRun[], planned: SRun[], raceShoes: Record<string, string>, today: string): PairStatus[] {
  const a = assignShoes(done, pairs, raceShoes);
  const km = new Map(pairs.map((p) => [p.id, p.baseKm]));
  const counted = done.filter((r) => { const x = a.get(r.id); const p = x && pairs.find((q) => q.id === x.pair); return p && r.date > p.baseAsOf; });
  for (const r of counted) { const id = a.get(r.id)!.pair; km.set(id, (km.get(id) ?? 0) + r.km); }
  // Project: assign the plan on top of today's km (so the swap rules see yesterday's real shoe too).
  const ahead = assignShoes([...done.filter((r) => r.date >= add(today, -1)), ...planned.filter((r) => r.date > today)], pairs, raceShoes, km);
  const run = new Map(km);
  const warnOn = new Map<string, string>(), retireOn = new Map<string, string>();
  for (const r of [...planned].filter((x) => x.date > today).sort((x, y) => x.date.localeCompare(y.date))) {
    const id = ahead.get(r.id)?.pair; if (!id) continue;
    const p = pairs.find((q) => q.id === id)!;
    run.set(id, (run.get(id) ?? 0) + r.km);
    if (p.warnKm != null && !warnOn.has(id) && run.get(id)! >= p.warnKm) warnOn.set(id, r.date);
    if (p.retireKm != null && !retireOn.has(id) && run.get(id)! >= p.retireKm) retireOn.set(id, r.date);
  }
  return pairs.map((p) => {
    const mine = counted.filter((r) => a.get(r.id)!.pair === p.id);
    const all = done.filter((r) => a.get(r.id)?.pair === p.id);
    const k = Math.round(km.get(p.id) ?? 0);
    const retired = Boolean(p.retired && p.retired <= today);
    const state: PairStatus["state"] = retired ? "retired" : p.retireKm != null && k >= p.retireKm ? "retire" : p.warnKm != null && k >= p.warnKm ? "warn" : k === 0 && !all.length ? "new" : "ok";
    const wOn = p.warnKm != null && k >= p.warnKm ? today : warnOn.get(p.id) ?? null;
    const rOn = p.retireKm != null && k >= p.retireKm ? today : retireOn.get(p.id) ?? null;
    const orderBy = rOn ? (add(rOn, -14) < today ? today : add(rOn, -14)) : wOn;
    return { pair: p, km: k, state, runs: mine.length, firstRun: all[0]?.date ?? (p.baseKm > 0 ? p.baseAsOf : null), lastRun: all.at(-1)?.date ?? null,
      paceRuns: all.filter((r) => r.pace).length, warnOn: wOn, retireOn: rOn, orderBy };
  });
}

// ---------- Heads-ups ----------

export type ShoeRace = { name: string; short: string; date: string; distanceKm: number };
export type ShoeAlert = { id: string; priority: number; title: string; why: string[] };

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const daysTo = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/**
 * The shoe heads-ups from GT's log: order a replacement at the warn km (or when Runna's plan gets there within
 * ORDER_LEAD_DAYS), retire at the retire km, a new pair's first run easy, no debuts within 2 weeks of a race, the race
 * shoe used at marathon pace by 4 weeks out, marathon-pace segments in the race shoe in weeks 11-13, and the
 * race shoe on race day.
 */
export function shoeAlerts(s: { today: string; status: PairStatus[]; raceShoes: Record<string, string>; races: ShoeRace[];
  /** Today's Runna run (not done yet): its kind and whether it has marathon-pace work. */
  todayRun: { kind: RunKind; pace: boolean } | null }): ShoeAlert[] {
  const out: ShoeAlert[] = [];
  const { today } = s;
  const live = s.status.filter((x) => x.state !== "retired");
  const byId = new Map(s.status.map((x) => [x.pair.id, x]));
  const name = (id: string | undefined) => (id ? byId.get(id)?.pair.short ?? id : null);

  for (const x of live) {
    const p = x.pair;
    const replaced = s.status.some((y) => y.pair.replaces === p.id);
    if (x.state === "retire" && !replaced) {
      out.push({ id: `shoe-retire:${p.id}`, priority: 2, title: `Retire the ${p.short}: ${x.km} km, past its ${p.retireKm} km limit`,
        why: ["The app has stopped assigning runs to it.", "Old foam loses its rebound and cushioning, which shows up as sore legs and niggles before it shows on the shoe.",
          "Add the new pair under Running → Shoes when it arrives."] });
    } else if (p.warnKm != null && !p.ordered && !replaced && x.warnOn && x.warnOn <= add(today, ORDER_LEAD_DAYS)) {
      const by = x.orderBy ?? today;
      out.push({ id: `shoe-order:${p.id}`, priority: by <= add(today, 3) ? 2 : 3,
        title: `Order a new ${p.short} ${by <= today ? "now" : `by ${fmt(by)}`}: ${x.km} km${x.km >= p.warnKm ? `, past ${p.warnKm}` : ` of ${p.warnKm}`}`,
        why: [x.retireOn ? `At Runna's plan it reaches ${p.retireKm} km around ${fmt(x.retireOn)}.` : `It reaches its ${p.warnKm} km warning ${x.warnOn <= today ? "now" : `around ${fmt(x.warnOn)}`}.`,
          "Ordering now leaves time for delivery and two or three easy runs to break the new pair in.",
          "Tap Ordered under Running → Shoes and this card goes away."] });
    }
  }

  // A new pair: first run easy, not a quality session.
  const unworn = live.filter((x) => x.state === "new");
  if (unworn.length && s.todayRun && (s.todayRun.kind === "easy" || s.todayRun.kind === "other")) {
    const p = unworn[0].pair;
    out.push({ id: `shoe-first:${p.id}`, priority: 4, title: `Easy run today: a good first run for the ${p.short}`,
      why: ["A new pair's first run should be easy, not a quality session: check fit, hot spots and heel slip at low stakes.",
        "Then tag it in the run review so the km count."] });
  }

  // Races: pick a shoe, no debuts within 2 weeks, race shoe on race day.
  for (const r of s.races) {
    const d = daysTo(today, r.date);
    if (d < 0 || d > 14) continue;
    const chosen = s.raceShoes[r.name];
    const st = chosen ? byId.get(chosen) : undefined;
    if (!chosen) {
      out.push({ id: `shoe-race-pick:${r.date}`, priority: 2, title: `Pick your shoe for ${r.short} (${fmt(r.date)})`,
        why: ["Options: Speed 5 (proven), Adios Pro 4 (one tempo so far) or Alphafly 3 (not worn yet).",
          "Whatever you pick needs a race-pace run in it before race day.", "Set it under Running → Shoes; until then race runs count on the Speed 5."] });
    } else if (st && (st.state === "new" || (st.firstRun && daysTo(st.firstRun, r.date) <= 14) || st.km < 30)) {
      out.push({ id: `shoe-debut:${r.date}`, priority: 2, title: `${st.pair.short} is new for ${r.short}: don't debut shoes close to a race`,
        why: [st.state === "new" ? "It hasn't been worn yet." : `First worn ${fmt(st.firstRun ?? today)}, ${st.km} km so far.`,
          "Shoes need 20-40 km, with some at race pace, to check fit, blisters and how they feel when tired.",
          "Race in a pair you trust (the Speed 5) or get a race-pace session in this one first."] });
    }
    if (d <= 2 && chosen) out.push({ id: `shoe-raceday:${r.date}`, priority: 3, title: `${r.short} ${d === 0 ? "today" : d === 1 ? "tomorrow" : `on ${fmt(r.date)}`}: race in the ${name(chosen)}`,
      why: ["Lay them out with the kit, bib and gels the night before.", "Double-knot the laces; check the insoles sit flat."] });
  }

  // The marathon shoe: chosen by 6 weeks out, used at marathon pace by 4 weeks out.
  const london = s.races.find((r) => r.distanceKm >= 40);
  if (london) {
    const d = daysTo(today, london.date);
    const chosen = s.raceShoes[london.name];
    if (!chosen && d <= 42 && d > 0) out.push({ id: "shoe-marathon-pick", priority: 2, title: `Pick your London shoe: ${Math.ceil(d / 7)} weeks to go`,
      why: ["Use the Adios Pro 4 vs Alphafly 3 test under Running → Shoes.", "Keep the more stable, comfortable one for race-pace work and race day; fallback: Endorphin Pro 5."] });
    const st = chosen ? byId.get(chosen) : undefined;
    if (st && d <= 28 && d > 0 && st.paceRuns === 0) out.push({ id: "shoe-marathon-pace", priority: 2, title: `The ${st.pair.short} hasn't done marathon pace yet: ${Math.ceil(d / 7)} weeks to London`,
      why: ["Wear it for the next marathon-pace session.", "Race day should be at least the third time it has run at goal pace."] });
  }

  // Runna weeks 11-13 (4-24 Jan): marathon-pace segments in the race shoe.
  if (today >= "2027-01-04" && today <= "2027-01-24" && s.todayRun?.pace) {
    const c = london ? s.raceShoes[london.name] : undefined;
    out.push({ id: "shoe-mp-block", priority: 3, title: `Marathon-pace work today: wear the ${c ? name(c) : "Adios Pro 4 or Alphafly 3"}`,
      why: ["Weeks 11-13: get 2-3 marathon-pace segments in the race shoe.", c ? "It needs goal-pace kilometres before Cascais and London." : "Alternate the two candidates so the test compares like with like."] });
  }
  return out;
}

// ---------- Super shoe test ----------

export type TestRow = { date: string; pair: string; pace: string; hr: number | null; power: number | null; gct: number | null; effort: number | null; logged?: boolean };

/** GT's reference sessions (final kilometre of the same marathon-pace tempo). */
export const TEST_SEED: TestRow[] = [
  { date: "2026-11-18", pair: "speed5", pace: "3:56", hr: 187, power: 452, gct: 237, effort: 8, logged: true },
  { date: "2026-11-23", pair: "speed5", pace: "3:57", hr: 186, power: 439, gct: 236, effort: 8, logged: true },
  { date: "2026-11-30", pair: "speed5", pace: "3:53", hr: 186, power: 463, gct: 230, effort: 8, logged: true },
  { date: "2026-12-16", pair: "adios4", pace: "3:57", hr: 183, power: 443, gct: 226, effort: 7, logged: true },
];

const sec = (p: string) => { const m = p.match(/(\d+):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const mean = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

/** One line per super shoe against the Speed 5 average at about the same pace (within 5 s/km). */
export function testVerdict(rows: TestRow[], pairs: Pair[]): string[] {
  const base = rows.filter((r) => r.pair === "speed5");
  if (!base.length) return [];
  const bPace = mean(base.map((r) => sec(r.pace)));
  const short = (id: string) => pairs.find((p) => p.id === id)?.short ?? id;
  const out: string[] = [];
  for (const id of [...new Set(rows.filter((r) => r.pair !== "speed5").map((r) => r.pair))]) {
    const xs = rows.filter((r) => r.pair === id && bPace != null && Math.abs((sec(r.pace) ?? 0) - bPace) <= 5);
    if (!xs.length) continue;
    const d = (k: "hr" | "power" | "gct" | "effort") => { const a = mean(xs.map((r) => r[k])), b = mean(base.map((r) => r[k])); return a != null && b != null ? Math.round(a - b) : null; };
    const s = (n: number | null, unit: string) => (n == null ? null : `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}${unit}`);
    const parts = [s(d("hr"), " bpm"), s(d("power"), " W"), s(d("gct"), " ms contact"), s(d("effort"), " effort")].filter(Boolean);
    out.push(`${short(id)} (${xs.length} run${xs.length > 1 ? "s" : ""}): ${parts.join(", ")} vs the Speed 5 at the same pace.`);
  }
  return out;
}

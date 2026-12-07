/**
 * v3 step 4: heads-up cards that catch mistakes before they happen. A rules table (data, not prose): each rule has
 * a trigger, a timing, a one-line card, a "Why?" (3-5 lines, from GT's knowledge docs) and an action button.
 * Pure: lib/headsup/load.ts gathers the context. Today shows at most 2, most important first.
 */

export type HRun = { date: string; title: string; kind: string; km: number | null; easyPaceLimit: string | null;
  /** Long run with pace work in it (block, hotspot, marathon-pace segments). */
  paceWork: boolean; done: boolean; avgPace: string | null; repsFast: number; repsTotal: number; backpack: boolean };
export type HGym = { date: string; title: string; legs: boolean; heavy: boolean; done: boolean };
export type HeadsUpCtx = {
  date: string; hour: number;
  /** Runna sessions from 14 days back to 8 days ahead (not stretch/strength). */
  runs: HRun[];
  /** Garmin runs in the last 14 days (date, km), to spot extra runs. Backpack commutes are flagged and don't count as extras. */
  garminRuns: { date: string; km: number; backpack?: boolean }[];
  gym: HGym[];
  /** Today's gym session: loads the progression capped, a short-muscle note if time is cut to 30 min, primer present. */
  todayGym: { capped: string[]; shortAt30: string | null } | null;
  /** Logged gym sessions, newest first: did each include the ankle primer? */
  primerLog: { date: string; primer: boolean }[];
  /** Hours asleep for the last nights, newest first (last night first). */
  sleepH: (number | null)[];
  /** Calendar events today and tomorrow (primary calendar), for dinners out. */
  events: { date: string; title: string; startMin: number | null }[];
  races: { name: string; short: string; date: string; distanceKm: number }[];
  /** Race shoe km so far (Garmin gear or check-ins). */
  raceShoe: { name: string; km: number } | null;
  bloodsDue: string | null;
  weightTrend: null | { pctPerWeek: number };
  /** v3 step 8: the gel GT's gut likes best, from the gel log (null = none rated 7+ yet). */
  gel?: string | null;
};

export type HeadsUp = {
  id: string; area: "training" | "strength" | "fuel" | "race" | "travel";
  /** Lower = more important. */
  priority: number;
  title: string;
  why: string[];
  action: { label: string; href?: string; proposal?: { type: string; from: string; to: string } } | null;
};

const QUALITY = ["tempo", "intervals", "threshold", "race"];
const sec = (p: string | null) => { const m = p?.match(/(\d+):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const add = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const between = (d: string, a: string, b: string) => d >= a && d <= b;
const monday = (d: string) => add(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
const short = (t: string) => t.split(" - ").pop()!.trim();
const evening = (c: HeadsUpCtx) => c.hour >= 15;

export type Rule = { id: string; area: HeadsUp["area"]; timing: string; priority: number; fire: (c: HeadsUpCtx) => Omit<HeadsUp, "id" | "area" | "priority"> | null };

/** The rules table. Timing says when the card shows; `fire` returns null when it doesn't apply. */
export const RULES: Rule[] = [
  // ---------- Training ----------
  {
    id: "legs-before-long", area: "training", priority: 2, timing: "Day of a legs session within ~48 h before a long run with pace work",
    fire: (c) => {
      const g = c.gym.find((x) => x.date === c.date && x.legs && x.heavy && !x.done);
      const long = g && c.runs.find((r) => r.kind === "long" && r.paceWork && !r.done && r.date > c.date && r.date <= add(c.date, 2));
      if (!g || !long) return null;
      return { title: `Keep ${c.hour >= 15 ? "tonight's" : "today's"} legs light: ${short(long.title)} is ${dayName(long.date)}`,
        why: ["Heavy squats and step-ups leave the legs sore for 24-72 h, right when the long run's pace blocks need them.",
          "Either keep the lifts at about 70% for 2 sets with no plyos, or swap to upper body + core with leg curls only.",
          "You keep the habit and the movement practice without paying for it on the long run."],
        action: { label: "Swap to upper + leg curl", proposal: { type: "swap-strength", from: g.title, to: "Upper + Core + leg curl" } } };
    },
  },
  {
    id: "easy-too-fast", area: "training", priority: 3, timing: "Morning after the 2nd easy run this week faster than the pace limit (backpack runs excluded)",
    fire: (c) => {
      if (c.hour >= 12) return null;
      const week = c.runs.filter((r) => r.kind === "easy" && r.done && !r.backpack && r.date >= monday(c.date) && r.date < c.date && sec(r.avgPace) !== null && sec(r.easyPaceLimit) !== null && sec(r.avgPace)! < sec(r.easyPaceLimit)!);
      if (week.length < 2 || week.at(-1)!.date !== add(c.date, -1)) return null;
      const lim = week.at(-1)!.easyPaceLimit;
      return { title: `${week.length} easy runs faster than ${lim}/km this week: slow down today`,
        why: ["Easy runs build the aerobic base and recover you for the key sessions. Faster doesn't add fitness, it adds fatigue.",
          `Runna's limit (${lim}/km) is a ceiling, not a target. Run by feel and breathing; let the watch be slow.`,
          "Most marathon PBs come from easy days kept easy and hard days kept hard."], action: null };
    },
  },
  {
    id: "dont-win-workout", area: "training", priority: 3, timing: "Next quality day (evening before or that morning) after reps run faster than the target range",
    fire: (c) => {
      const next = c.runs.find((r) => QUALITY.includes(r.kind) && r.kind !== "race" && !r.done && (r.date === c.date || (evening(c) && r.date === add(c.date, 1))));
      const last = [...c.runs].reverse().find((r) => QUALITY.includes(r.kind) && r.done && r.date < c.date && r.repsTotal > 0);
      if (!next || !last || last.repsFast < Math.max(2, Math.ceil(last.repsTotal / 2))) return null;
      return { title: `Don't win the workout: ${short(next.title)} at target pace, not faster`,
        why: [`Last time (${short(last.title)}), ${last.repsFast} of ${last.repsTotal} reps were faster than the target.`,
          "Running reps faster than prescribed shifts the session to a different system and costs recovery for the next one.",
          "The adaptation comes from the target pace repeated, not from the fastest rep."], action: null };
    },
  },
  {
    id: "km-jump", area: "training", priority: 3, timing: "Any day the week's km runs above Runna's plan (extra runs or a run on a rest day)",
    fire: (c) => {
      const mon = monday(c.date);
      const planned = c.runs.filter((r) => between(r.date, mon, add(mon, 6))).reduce((t, r) => t + (r.km ?? 0), 0);
      const own = c.garminRuns.filter((r) => !r.backpack);
      const done = own.filter((r) => between(r.date, mon, c.date)).reduce((t, r) => t + r.km, 0);
      const left = c.runs.filter((r) => between(r.date, c.date, add(mon, 6)) && !r.done).reduce((t, r) => t + (r.km ?? 0), 0);
      const extra = own.filter((r) => between(r.date, mon, c.date) && r.km >= 3 && !c.runs.some((p) => p.date === r.date));
      if (planned < 10 || (done + left <= planned * 1.1 && !extra.length)) return null;
      return { title: `This week is heading for ${Math.round(done + left)} km, above Runna's ${Math.round(planned)} km`,
        why: [extra.length ? `Extra run${extra.length > 1 ? "s" : ""} on ${extra.map((e) => dayName(e.date)).join(" and ")}, a rest day in the plan.` : "The runs so far are longer than planned.",
          "Weekly volume jumps of more than ~10% are the most common route to running injuries.",
          "Keep the rest of the week as written, or trim an easy run to land on the plan."], action: null };
    },
  },
  {
    id: "missed-training", area: "training", priority: 1, timing: "Morning after 4+ days with no run while runs were planned",
    fire: (c) => {
      const lastRun = [...c.garminRuns].map((r) => r.date).sort().at(-1) ?? null;
      const gap = lastRun ? Math.round((Date.parse(c.date) - Date.parse(lastRun)) / 864e5) - 1 : null;
      const missed = c.runs.filter((r) => r.date < c.date && (!lastRun || r.date > lastRun) && !r.done).length;
      if (gap === null || gap < 4 || missed < 2) return null;
      const verdict = gap <= 7 ? "Repeat the previous week at about 70%" : "Re-plan the block";
      return { title: `${gap} days without a run: ${verdict.toLowerCase()}`,
        why: ["Your missed-training rule: 1-3 days off → resume; 4-7 days → repeat the previous week at ~70%; more than 7 → re-plan.",
          "Jumping straight back into the planned week after a break is how niggles start.",
          "In Runna: use 'Adjust plan' to repeat the week, or tell it about the break."],
        action: { label: "Open Running", href: "/running" } };
    },
  },
  // ---------- Strength ----------
  {
    id: "load-capped", area: "strength", priority: 4, timing: "Gym day, when the progression capped a jump",
    fire: (c) => !c.todayGym?.capped.length ? null : ({
      title: `${c.todayGym.capped.join(", ")}: weight raised by the most for one session`,
      why: ["The model suggested a bigger jump from your last sets, but the plan caps any lift at +5 kg (about 5%) a session.",
        "Smaller steps keep the reps clean and leave the legs fresh for running.", "Hit every rep at this weight and it goes up again next time."],
      action: { label: "Open the session", href: "/strength" } }),
  },
  {
    id: "short-muscle-trim", area: "strength", priority: 4, timing: "Gym day, when cutting to 30 min would drop work for a muscle under its weekly target",
    fire: (c) => !c.todayGym?.shortAt30 ? null : ({
      title: "Short on time today? Keep the short muscles' work",
      why: [c.todayGym.shortAt30, "The trimmer drops arms and over-target work first, and keeps squat, plyos, step-ups, hip thrust, leg curl, Copenhagen and the ankle primer.",
        "Pick 30 min in the session and it re-trims around this."],
      action: { label: "Open the session", href: "/strength" } }),
  },
  {
    id: "ankle-primer", area: "strength", priority: 3, timing: "Next gym session after the ankle primer was skipped 2+ sessions",
    fire: (c) => {
      const g = c.gym.find((x) => (x.date === c.date || (evening(c) && x.date === add(c.date, 1))) && !x.done);
      const recent = c.primerLog.slice(0, 2);
      if (!g || recent.length < 2 || recent.some((r) => r.primer)) return null;
      return { title: `Ankle primer first in ${g.date === c.date ? "today's" : "tomorrow's"} ${g.title}: skipped the last 2 sessions`,
        why: ["Two left-ankle episodes (Sep and ~1 Nov): a previous sprain is the biggest risk factor for the next one.",
          "Balance and strength work cuts re-sprain risk by about a third. It's 4-6 minutes: single-leg balance, band eversion, hop-and-stick.",
          "In Hevy, log it as the first exercise so the coach can see it."], action: { label: "Open the session", href: "/strength" } };
    },
  },
  // ---------- Fuel and recovery ----------
  {
    id: "pack-gels", area: "fuel", priority: 2, timing: "Evening before a run over 90 min",
    fire: (c) => {
      if (!evening(c)) return null;
      const r = c.runs.find((x) => x.date === add(c.date, 1) && !x.done && (x.km ?? 0) >= 16);
      if (!r) return null;
      const n = Math.max(2, Math.round(((r.km ?? 16) * 5.3) / 40));
      return { title: `Pack ${n} ${c.gel ? `${c.gel.replace(/ gel$/i, "")} gels` : "gels"} + electrolyte for ${short(r.title)}`,
        why: ["Runs over 90 minutes drain glycogen; 60-90 g of carbs an hour keeps the pace in the last third.",
          "Every long run is gut training for race day: same gels, same timings.", "Put them by the door tonight so the morning is automatic."],
        action: { label: "See the gel plan", href: "/nutrition#gels" } };
    },
  },
  {
    id: "carbs-up", area: "fuel", priority: 3, timing: "The day before a long run",
    fire: (c) => {
      const r = c.runs.find((x) => x.date === add(c.date, 1) && x.kind === "long" && !x.done);
      if (!r) return null;
      return { title: `Carbs up today for ${short(r.title)} tomorrow`,
        why: ["Swap: a big plate of rice, pasta or potatoes at dinner; white bread over wholegrain; juice or honey with breakfast.",
          "About 7-8 g of carbs per kg today, most of it at lunch and dinner. Keep fibre and fat lower tonight.", "No new foods the night before."],
        action: null };
    },
  },
  {
    id: "dinner-out", area: "fuel", priority: 2, timing: "Day of a dinner out in the calendar the night before a long run or quality session",
    fire: (c) => {
      const tm = c.runs.find((x) => x.date === add(c.date, 1) && (x.kind === "long" || QUALITY.includes(x.kind)) && !x.done);
      const ev = c.events.find((e) => e.date === c.date && /dinner|restaurant|jantar|drinks|bar\b|pub\b|supper/i.test(e.title) && (e.startMin === null || e.startMin >= 17 * 60));
      if (!tm || !ev) return null;
      return { title: `${ev.title} tonight: carb main, 1-2 drinks max, eat by 20:30`,
        why: [`${short(tm.title)} is tomorrow morning.`, "Pick a pasta, risotto or rice main over a steak-and-salad plate.",
          "Alcohol costs sleep quality and HRV; two drinks is the ceiling, water in between.", "Eating by 20:30 leaves time to digest before bed."], action: null };
    },
  },
  {
    id: "short-sleep", area: "fuel", priority: 1, timing: "Morning of (or evening before) a quality session after 2 nights under 6 h",
    fire: (c) => {
      const q = c.runs.find((x) => QUALITY.includes(x.kind) && !x.done && (x.date === c.date || (evening(c) && x.date === add(c.date, 1))));
      const nights = c.sleepH.slice(0, 2);
      if (!q || nights.length < 2 || nights.some((h) => h === null || h >= 6)) return null;
      return { title: `Two short nights before ${short(q.title)}: keep it easy or swap`,
        why: [`Last two nights: ${nights.map((h) => `${h!.toFixed(1)} h`).join(" and ")} asleep, against your 7.5 h target.`,
          "Sleep debt cuts time to exhaustion and raises perceived effort; quality work on it gives less and costs more.",
          "Run it as easy, or do it a day later after a full night."], action: { label: "Run it easy", proposal: { type: "swap-run", from: short(q.title), to: "Easy run, same distance" } } };
    },
  },
  {
    id: "weight-drop", area: "fuel", priority: 2, timing: "When entered weights drop faster than 0.5% a week",
    fire: (c) => !c.weightTrend || c.weightTrend.pctPerWeek > -0.5 ? null : ({
      title: `Weight down ${Math.abs(c.weightTrend.pctPerWeek).toFixed(1)}% a week: add carbs on easy days`,
      why: ["Losing weight in a marathon build usually means under-fuelling, which slows recovery and raises injury risk.",
        "Add about 50 g of carbs on easy and rest days (a bagel or a bowl of rice).", "Weight loss waits until after London."],
      action: null }),
  },
  // ---------- Race and season ----------
  {
    id: "race-shoe", area: "race", priority: 2, timing: "Within 14 days of a race, if the race shoe has under 30 km",
    fire: (c) => {
      const race = c.races.find((r) => between(r.date, c.date, add(c.date, 14)));
      if (!race || !c.raceShoe || c.raceShoe.km >= 30) return null;
      return { title: `${c.raceShoe.name} has ${Math.round(c.raceShoe.km)} km before ${race.short}: use it in the next pace session`,
        why: ["Nothing new on race day: shoes need 20-40 km to check fit, blisters and how they feel at race pace.",
          "Wear them for the next quality run or marathon-pace segment, not a long easy run."], action: null };
    },
  },
  {
    id: "race-week", area: "race", priority: 1, timing: "The 7 days before a race",
    fire: (c) => {
      const race = c.races.find((r) => between(r.date, c.date, add(c.date, 7)));
      if (!race) return null;
      const d = Math.round((Date.parse(race.date) - Date.parse(c.date)) / 864e5);
      return { title: d === 0 ? `${race.short} today: same breakfast, same gels, start controlled` : `${race.short} in ${d} day${d > 1 ? "s" : ""}: nothing new from here`,
        why: ["No new shoes, gels or breakfasts this week. Everything on race day is something you've already tested.",
          race.distanceKm >= 40 ? "Carb load 8-10 g/kg a day for the last 36-48 h; nitrate shot 2-3 h before the start." : "Normal carbs, a bigger carb dinner the night before; nitrate shot 2-3 h before if you've tested it.",
          "Lay out the kit, bib and gels the night before."], action: null };
    },
  },
  {
    id: "bloods", area: "race", priority: 3, timing: "From 3 days before the bloods due date until done",
    fire: (c) => {
      if (!c.bloodsDue || c.bloodsDue > add(c.date, 3)) return null;
      const late = c.bloodsDue < c.date;
      return { title: late ? "Bloods are overdue: book them this week" : `Bloods ${c.bloodsDue === c.date ? "today" : `on ${dayName(c.bloodsDue)}`}: fasted, after a rest day`,
        why: ["Ferritin, iron panel, vitamin D, full blood count, B12 and folate.", "First thing, fasted, after the Sunday rest: training the day before can skew iron and ferritin.",
          "Low ferritin is common in high-mileage runners and slows every adaptation."], action: null };
    },
  },
];

/** Dated items from GT's season checklist: a card on the right day. */
export const SEASON: { from: string; to: string; title: string; why: string[] }[] = [
  { from: "2026-12-16", to: "2026-12-16", title: "First run in the Adios Pro 4 today (tempo)", why: ["Race shoes need race-pace kilometres before São Silvestre and Cascais.", "Check fit and any hot spots at pace."] },
  { from: "2027-01-04", to: "2027-01-08", title: "This week: InBody rescan and buy 3-4 Beet It Nitrate 400 shots", why: ["The InBody sets the body-composition baseline for the build.", "The nitrate shots are for the gut test in mid-January, before Cascais."] },
  { from: "2027-01-13", to: "2027-01-16", title: "Rebuy vitamin D: the bottle runs out mid-January", why: ["Vitamin D through March (Oct-Mar in the UK): low levels slow recovery and bone adaptation."] },
  { from: "2027-01-15", to: "2027-01-16", title: "Test a Nitrate 400 shot 2-3 h before Saturday's long run", why: ["Gut tolerance first: never use it for the first time on race day.", "Note how the stomach felt in the run review."] },
  { from: "2027-01-24", to: "2027-01-25", title: "Dry from today until Cascais (7 Feb)", why: ["Alcohol costs sleep quality and HRV; two weeks dry before a key race is a cheap gain."] },
  { from: "2027-02-03", to: "2027-02-06", title: "Nitrate loading: a pint of Beet It with dinner, every day to Cascais", why: ["Four days of dietary nitrate improves running economy by a few percent.", "Race morning: one Nitrate 400 shot 2-3 h before."] },
  { from: "2027-03-26", to: "2027-03-27", title: "Dress rehearsal tomorrow: race shoes, kit, breakfast and gels at race timings", why: ["38 km with 20 km at 4:00/km.", "Everything you'll use in London, in race order."] },
  { from: "2027-04-04", to: "2027-04-05", title: "Dry from today until London (25 Apr)", why: ["Three weeks of better sleep and recovery into the taper."] },
  { from: "2027-04-21", to: "2027-04-24", title: "Nitrate loading: a pint of Beet It with dinner, every day to London", why: ["Same as before Cascais.", "Race morning: one Nitrate 400 shot 2-3 h before the start."] },
  { from: "2027-04-23", to: "2027-04-24", title: "Carb load: 8-10 g/kg a day until race day", why: ["36-48 h of high carbs fills glycogen; low fibre and fat so it sits well.", "Rice, pasta, bagels, juice, sweets: it'll feel like a lot."] },
];

/** Every card that applies now, most important first. Today shows the first 2. */
export function headsUps(c: HeadsUpCtx): HeadsUp[] {
  const out: HeadsUp[] = [];
  for (const r of RULES) {
    const x = r.fire(c);
    if (x) out.push({ id: r.id, area: r.area, priority: r.priority, ...x });
  }
  for (const s of SEASON) if (between(c.date, s.from, s.to)) out.push({ id: `season:${s.from}`, area: "race", priority: 3, title: s.title, why: s.why, action: null });
  return out.sort((a, b) => a.priority - b.priority);
}

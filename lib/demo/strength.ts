/**
 * Demo data for the Strength and Food screens (preview builds and screenshots): GT's real Hevy logs from the
 * strength doc (23-30 Nov), the Runna week of 30 Nov, and the menu. Pure: no database, no clock.
 */
import { swapTake } from "../coach-memory";
import { judgeSwap } from "../coach/substitutions";
import { buildDayPlan, type DayPlan } from "../day-plan";
import type { ActivitySummary } from "../garmin";
import type { MenuItem } from "../meals-list";
import { muscleStatus, phaseOf, planFromHistory, type Logged } from "../muscles";
import { targets } from "../nutrition";
import { answerNote } from "../coach/notes";
import { hevyNames } from "../hevy/names";
import { gymRows } from "../hevy/format";
import { plannedVsDone } from "../hevy/match";
import type { Metrics } from "../metrics";
import { buildLogged, EMPTY_CHECKIN, reviewLogged, type CheckIn } from "../strength-log";
import type { LoggedView } from "../strength-log-load";
import { defaultSession, toExercise } from "../strength-templates";
import type { NoteView } from "../session-notes";
import { buildWeek, homeSessions, parseSession, todayWorkout, type StrengthPlan, type TodayWorkout } from "../strength-plan";

export const DEMO_STRENGTH_TODAY = "2026-12-02";

const act = (id: number, date: string, name: string, lines: string[]): ActivitySummary =>
  ({ id, name, type: "strength_training", start_local: `${date} 18:30`, description: `🏋️ ${name}\n\n${lines.map((l) => `• ${l}`).join("\n")}\n\n— synced by hevy2garmin` } as ActivitySummary);

export function demoStrengthHistory(): ActivitySummary[] {
  return [
    act(201, "2026-11-30", "Lower", ["Single Leg Press (Machine): 77×24, 85×20, 85×24", "Dumbbell Step Up: 24×16, 24×18, 24×20", "Seated Calf Raise: 60×6, 40×9, 40×12", "Pogo Hops: 15, 20, 15", "Copenhagen Plank: 2min, 1min30s, 1min"]),
    act(202, "2026-11-29", "Upper + Core", ["Incline Bench Press (Dumbbell): 40×15, 52×12, 60×8, 60×8", "Seated Row (Machine): 70×8, 70×8, 70×8", "Pull Up: 7, 8, 8", "Chest Dip: 8, 12, 8", "Bicep Curl (Cable): 40×10, 40×8", "Triceps Pushdown: 35×15, 40×12, 45×6"]),
    act(203, "2026-11-26", "Full Body", ["Hip Thrust (Machine): 60×10, 80×8, 80×10, 80×10", "Lying Leg Curl (Machine): 50×12, 50×12, 60×10", "Back Extension (Weighted Hyperextension): 26.5×12, 26.5×12, 32×8"]),
    act(204, "2026-11-24", "Upper + Core", ["Bench Press (Barbell): 60×12, 70×8, 80×5, 70×8", "Lat Pulldown (Cable): 65×8, 70×7, 70×6", "Shoulder Press (Dumbbell): 40×10, 44×8, 48×7", "Hanging Knee Raise: 20, 15, 15"]),
    act(205, "2026-11-23", "Lower", ["Squat (Barbell): 20×20, 60×10, 80×5", "Dumbbell Step Up: 24×16, 24×18, 24×20", "Seated Calf Raise: 50×8, 50×10, 50×12", "Copenhagen Plank: 1min5s, 1min5s"]),
  ];
}

const RUNS = {
  "2026-11-30": { title: "Over and Unders 2km", kind: "tempo", km: 12 },
  "2026-12-01": { title: "12km Easy Run", kind: "easy", km: 12 },
  "2026-12-02": { title: "800m Repeats", kind: "intervals", km: 11.2 },
  "2026-12-03": { title: "10km Easy Run", kind: "easy", km: 10 },
  "2026-12-04": { title: "23km Block Long Run", kind: "long", km: 23 },
  "2026-12-05": { title: "8km Easy Run", kind: "easy", km: 8 },
};

/** The Strength tab's plan for Wed 2 Dec, with the coach's muscle notes as the page adds them. */
export function demoStrengthPlan(today = DEMO_STRENGTH_TODAY): StrengthPlan {
  const hist = demoStrengthHistory();
  const start = "2026-11-30";
  const week = buildWeek(start, today, {
    runs: RUNS, mobility: {}, done: { "2026-11-30": "Lower" },
    saved: { [start]: { modes: { "2026-11-30": "gym", "2026-12-02": "gym", "2026-12-05": "gym" }, kinds: { "2026-11-30": "lower", "2026-12-02": "full", "2026-12-05": "upper" } } },
  });
  const done: Logged[] = hist.map((a) => ({ date: a.start_local!.slice(0, 10), exercises: parseSession(a.description!).map((e) => ({ name: e.name, sets: e.weighted?.length || e.reps.length || 3 })) }));
  const workouts: Record<string, TodayWorkout> = {};
  for (const d of week.days.filter((x) => x.date >= today)) {
    const w = todayWorkout(d, hist);
    if (!w) continue;
    const st = muscleStatus(done, d.date, phaseOf(d.date));
    const p = planFromHistory(w.exercises.map((e) => e.name), st, null);
    w.why.unshift(...p.lines);
    for (const e of w.exercises) if (p.notes[e.name]) e.coach = p.notes[e.name];
    w.muscles = st;
    workouts[d.date] = w;
  }
  const home = homeSessions();
  const logged = [...hist].reverse().flatMap((a) => (a.description ? parseSession(a.description).map((e) => e.name) : []));
  return {
    today, weeks: [{ start, days: week.days }], preview: week.days.filter((d) => d.date >= today), workouts,
    hevy: hevyNames([...Object.values(workouts).flatMap((w) => w.exercises), ...home.legs, ...home.upper], {}, logged),
    home, workout: workouts[today] ?? null, next: week.days.find((d) => d.date > today && d.session && !d.done) ?? null,
  };
}

/** The 30 Nov swap note, answered by the rules, with its proposal card. */
export function demoSwapNote(): NoteView {
  const a = answerNote({ kind: "swap", planned: "Back squat", done: "Single Leg Press (Machine)", text: "Swapped back squats for single leg leg press, was that right?" });
  return {
    id: 1, date: "2026-11-30", sessionRef: "strength:2026-11-30", kind: "swap", data: { planned: "Back squat", done: "Single Leg Press (Machine)" },
    text: "Swapped back squats for single leg leg press, was that right?", reply: a.reply, status: a.status, createdAt: "2026-11-30T19:40:00.000Z",
    proposal: a.proposal ? { id: 1, type: "plan-accessory", date: "2026-11-30", title: a.proposal.title, body: a.proposal.body, payload: a.proposal.payload, status: "pending", runnaDone: false, dedupeKey: "swap:demo" } : null,
  } as NoteView;
}

const m = (id: number, slot: MenuItem["slot"], title: string, carbsG: number, proteinG: number, fatG: number, details: string | null = null): MenuItem =>
  ({ id, slot, title, details, carbsG, proteinG, fatG, kcal: null });

/** A slice of GT's menu (from the seed), enough for a realistic plan. */
const MENU: MenuItem[] = [
  m(1, "breakfast", "Protein porridge, skyr, blueberries and honey", 60, 26, 5), m(2, "breakfast", "Protein porridge + 2 toast with honey", 115, 33, 7),
  m(3, "breakfast", "Kefir protein pot, blueberries, honey and banana", 62, 31, 4), m(4, "snack", "Pre-run bagel with honey", 62, 9, 2),
  m(5, "snack", "Rice cakes and honey", 41, 3, 1), m(6, "snack", "Pre-gym snack: rice cakes, honey, banana and biltong", 67, 17, 3),
  m(7, "snack", "Skyr 150 g and a banana", 31, 17, 0), m(8, "lunch", "Farmer J harissa chicken, 2 bases + easy peeler", 108, 41, 25),
  m(9, "lunch", "Atis Blackened Chicken Grains + easy peeler", 92, 45, 40), m(10, "lunch", "Joe's Club + extra chicken + easy peeler", 56, 40, 24),
  m(11, "dinner", "Salmon, rice (2 fists), veg soup and sourdough", 120, 45, 20), m(12, "dinner", "Chicken pasta (2 fists), veg soup", 115, 50, 14),
  m(13, "dinner", "Beef mince and potatoes (1 fist), veg soup", 70, 45, 16),
];

/** "Plan my day" for a quality day with the gym (Wed 2 Dec). */
export function demoDayPlan(): DayPlan {
  const t = targets("quality", 75.3);
  return buildDayPlan({
    date: DEMO_STRENGTH_TODAY, weekday: 3, type: "quality", typeLabel: t.label, carbsG: t.carbsG, weightKg: 75.3,
    runs: [{ title: "800m Repeats", kind: "intervals", durationMin: 60, done: false }], gymToday: true,
    meals: [], history: [], weightChangeKg: null, menu: MENU, proteinG: t.proteinG,
  });
}

/** H1 demo: Mon 30 Nov's Lower as logged in Hevy, against the plan (the squat → single-leg press swap). */
export function demoLoggedView(): LoggedView {
  const hist = demoStrengthHistory();
  const a = hist.find((x) => x.start_local?.startsWith("2026-11-30"))!;
  const session = buildLogged(a, hist, null, []);
  const recent = [...hist].reverse().flatMap((x) => (x.description ? parseSession(x.description).map((e) => e.name) : []));
  const planEx = defaultSession("lower").items.map((i) => toExercise(i, []));
  const vsPlan = plannedVsDone(gymRows(planEx, hevyNames(planEx, {}, recent)), session.exercises);
  const c: CheckIn = { ...EMPTY_CHECKIN, rpe: 8, feel: "ok" };
  return {
    session, checkIn: c, review: reviewLogged(session, c), saved: true, notes: [demoSwapNote()],
    planned: ["Back squat", "Step-ups", "Seated calf raise", "Copenhagen plank"], loggedNames: [...new Set(recent)],
    suggestedSwap: vsPlan.swap, swapTake: vsPlan.swap ? swapTake(judgeSwap(vsPlan.swap.planned, vsPlan.swap.done).text) : null, vsPlan, hevyId: null, watch: { rpe: 8, feel: 75 }, ask: false,
  };
}

/** U0 demo: the Recovery row's numbers (7-night sleep, HRV and resting HR against the 60-day normal, steps). */
export function demoRecoveryMetrics(): Metrics {
  return {
    sleep: { avg7H: 7.1, targetH: 7.5 },
    hrv: { avg7: 58, baseline: 62, delta: -4, swc: 3, trend: "down", daysOff: 2 },
    rhr: { avg7: 46, baseline: 47, delta: -1, swc: 1.5, trend: "flat", daysOff: 0 },
    steps: { avg7: 11400, trend: "up" },
  } as unknown as Metrics;
}

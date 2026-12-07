/** Running dashboard: plan progress, weekly km vs plan, long runs, easy-run pace, VO2 max, and rule-based notes. */
import { cache } from "react";
import { vo2Metrics, type Vo2Metrics } from "../metrics/defs";
import { predictMarathon, vdotFrom, type Prediction, type Workout } from "../predict";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, daysBetween, londonDate, PLAN_START, planWeek, RACES } from "../dates";
import { commentsFor } from "../replies";
import { getRaces, mergeRaces, tuneUp, type Race, type TuneUp } from "../races";
import { effortCells } from "../effort";
import { backpackTag, type BackpackTag } from "../loops/backpack";
import { activities, daySummaries, withSteps, type ActivitySummary, type DaySummary } from "../garmin";
import { byPriority, type Insight } from "../insights";
import { describe, isQuality } from "../runna";
import { runKind, workoutNotes } from "../review";
import { coachReview, type CoachReview, type ReviewCheckIn } from "../session-review";
import { reviewCheckIns } from "../loops/load";
import { ATHLETE } from "../athlete";
import { readinessOf, standAfter, weekShape, type Readiness } from "../run-coach";
import { runPhaseOf, type RunPhase } from "../run-objective";
import type { RunnaSegment } from "@/db/schema";
import { avg, inWeek, lastWeeks, paceSec, round1, shortDate, weekdayShort } from "../weeks";

export const PLAN_WEEKS = 26;
export const GOAL_PACE = "4:01"; // sub-2:50 marathon = 4:01.7/km

export type PlannedRun = { date: string; kind: string; title: string; distanceKm: number | null; completed: boolean; easyPaceLimit?: string | null; segments?: RunnaSegment[]; actual?: { laps?: { km: number; pace: string }[] } | null };

export type RunWeek = {
  start: string; label: string;
  km: number; plannedKm: number | null; longestKm: number;
  easyPaceSec: number | null; easyHr: number | null; easyHardShare: number | null; // share of easy-run minutes in HR zone 3+
};

export type RunningDash = {
  today: string; planWeek: number;
  races: Race[];
  /** B races other than Cascais (e.g. São Silvestre), each read against the London forecast. */
  tuneUps: TuneUp[];
  weeks: RunWeek[];
  thisWeek: { km: number; plannedKm: number; done: number; planned: number; missed: PlannedRun[] };
  adherence: { done: number; due: number };
  longest4w: number;
  /** C8: what the endurance part of the forecast rests on (longest run in 6 weeks, average weekly km over 4 full weeks). */
  endurance?: { longestKm: number; weeklyKm: number };
  vo2: { label: string; value: number | null }[];
  vo2Metrics: Vo2Metrics;
  nextQuality: PlannedRun | null;
  nextKey: PlannedRun | null; // next quality session or long run
  tomorrow: PlannedRun | null;
  todayRun: PlannedRun | null; // today's planned run, if any
  lastRun: ActivitySummary | null; // most recent run in the last 3 days
  lastPlanned: PlannedRun | null; // what the plan asked for that day
  weekSoFar: { km: number; plannedKm: number; done: number; due: number };
  prediction: Prediction | null;
  notes: Insight[];
  /** This week's Runna runs, Monday to Sunday, with what was done. */
  week: { date: string; title: string; kind: string; plannedKm: number | null; doneKm: number | null; done: boolean; past: boolean; session: Reviewed | null }[];
  /** The most recent run in the last 7 days, with the coach's review. */
  lastSession: Reviewed | null;
  /** Runna's runs from a week back to two weeks ahead: what the coach reads to explain where a session sits. */
  plan: PlannedRun[];
  /** This morning's body: sleep, HRV, readiness. */
  ready: Readiness | null;
  phase: RunPhase;
  /** This week's shape in one line: km, key sessions, easy share. */
  weekShape: string | null;
};

export type Reviewed = { date: string; title: string; stats: string; review: CoachReview | null;
  /** v3: the one-tap backpack tag, on weekday easy runs (on = detected or tagged as a backpack commute). */
  backpack?: BackpackTag | null };

const STD = [[5000, "5K"], [10000, "10K"], [21097, "half marathon"], [42195, "marathon"]] as const;
/** The best recent race in the activities (by VDOT), if any look like one. */
export function bestRace(runs: ActivitySummary[]) {
  let best: { name: string; metres: number; seconds: number; date: string; v: number } | null = null;
  for (const r of runs) {
    // A race is a real all-out effort, not a training run that happens to be called "Half Marathon".
    // Runna sessions (W15 Sun Long Run - Half Marathon) and easy/long/workout runs never count.
    const name = r.name ?? "";
    if (/long run|easy|recovery|base|pace|tempo|interval|progress|practice/i.test(name)) continue;
    const m = (r.distance_km ?? 0) * 1000, std = STD.find(([d]) => Math.abs(m - d) / d < 0.03);
    const named = /\b(race|parkrun|half|marathon|10k|5k)\b/i.test(name), hard = (r.avg_hr ?? 0) >= 175;
    if (!named && !hard) continue;
    if (!std || !r.duration_min) continue;
    const s = r.duration_min * 60 * (std[0] / m), v = vdotFrom(std[0], s);
    if (!best || v > best.v) best = { name: r.name ?? std[1], metres: std[0], seconds: s, date: shortDate(day(r)), v };
  }
  return best;
}

const isRun = (a: ActivitySummary) => /running/.test(a.type ?? "");
const isEasy = (a: ActivitySummary) => /easy|recovery/i.test(a.name ?? "") || (!/tempo|interval|long|repeat|threshold|race/i.test(a.name ?? "") && (a.avg_hr ?? 999) <= 140);
const day = (a: ActivitySummary) => (a.start_local ?? "").slice(0, 10);
const hardShare = (runs: ActivitySummary[]) => {
  let hard = 0, total = 0;
  for (const r of runs) {
    const z = r.hr_zones as Record<string, number> | undefined;
    if (!z) continue;
    const t = (z.z1_min ?? 0) + (z.z2_min ?? 0) + (z.z3_min ?? 0) + (z.z4_min ?? 0) + (z.z5_min ?? 0);
    hard += (z.z3_min ?? 0) + (z.z4_min ?? 0) + (z.z5_min ?? 0);
    total += t;
  }
  return total > 0 ? hard / total : null;
};

/** Quality sessions in the last 6 weeks with their hard reps, from Runna's laps: the reps' typical pace and whether the
 *  session was run mostly in zone 5 (near the limit rather than controlled). */
export function recentWorkouts(today: string, plan: PlannedRun[], runs: ActivitySummary[]): Workout[] {
  const out: Workout[] = [];
  for (const p of plan) {
    if (p.date < addDays(today, -42) || p.date > today || !isQuality(p.kind) || p.kind === "race" || !p.actual?.laps?.length) continue;
    // The main block: most hard km, and on a tie (over-unders) the faster pace.
    // Reps under 800 m say little about marathon fitness, so only longer reps and tempos count.
    const hard = (p.segments ?? []).filter((s) => s.effort === "hard" && s.km && s.km >= 0.8)
      .sort((a, b) => (b.km! * (b.reps ?? 1)) - (a.km! * (a.reps ?? 1)) || (paceSec(a.pace) ?? 999) - (paceSec(b.pace) ?? 999))[0];
    if (!hard) continue;
    const target = paceSec(hard.pace);
    const laps = p.actual.laps.filter((l) => Math.abs(l.km - hard.km!) / hard.km! <= 0.06 && (target === null || Math.abs((paceSec(l.pace) ?? 0) - target) <= 15)).slice(0, hard.reps ?? 1);
    const paces = laps.map((l) => paceSec(l.pace)).filter((v): v is number => v !== null).sort((a, b) => a - b);
    if (!paces.length || (paces.length < 2 && hard.km! < 3)) continue;
    const a = runs.find((r) => day(r) === p.date && (r.distance_km ?? 0) > 3);
    const z = (a?.hr_zones ?? {}) as Record<string, number>;
    const strained = (z.z5_min ?? 0) > ((z.z4_min ?? 0) + (z.z5_min ?? 0)) * 0.55;
    out.push({ title: p.title, date: p.date, repKm: hard.km!, reps: paces.length, pace: paces[paces.length >> 1], strained });
  }
  return out;
}

/** Pure: everything the page shows, from activities, the Runna plan and daily summaries. Tested without a database. */
export function buildRunning(today: string, acts: ActivitySummary[], plan: PlannedRun[], days: DaySummary[], future: { peakLongKm: number | null; peakWeekKm?: number | null } = { peakLongKm: null }, races: Race[] = mergeRaces(today, []), comments: Record<string, string[]> = {}, checkIns: Record<number, ReviewCheckIn> = {}): RunningDash {
  const runs = acts.filter(isRun);
  const weekStarts = lastWeeks(today, 12);
  const weeks: RunWeek[] = weekStarts.map((start) => {
    const wr = runs.filter((r) => inWeek(start, day(r)));
    const easy = wr.filter(isEasy);
    const wp = plan.filter((p) => inWeek(start, p.date) && p.distanceKm);
    return {
      start, label: shortDate(start),
      km: round1(wr.reduce((s, r) => s + (r.distance_km ?? 0), 0)),
      plannedKm: start >= PLAN_START.slice(0, 10) && wp.length ? round1(wp.reduce((s, p) => s + (p.distanceKm ?? 0), 0)) : null,
      longestKm: round1(Math.max(0, ...wr.map((r) => r.distance_km ?? 0))),
      easyPaceSec: avg(easy.map((r) => paceSec(r.avg_pace))),
      easyHr: avg(easy.map((r) => r.avg_hr)),
      easyHardShare: hardShare(easy),
    };
  });
  const cur = weeks[weeks.length - 1];

  const runDates = new Set(runs.map(day));
  const done = (p: PlannedRun) => p.completed || runDates.has(p.date);
  const thisWeekPlan = plan.filter((p) => inWeek(cur.start, p.date));
  const due = plan.filter((p) => p.date >= PLAN_START && p.date < today);
  const missed = thisWeekPlan.filter((p) => p.date < today && !done(p));

  const vo2ByWeek = weekStarts.map((start) => ({
    label: shortDate(start),
    value: avg(days.filter((d) => inWeek(start, d.date)).map((d) => d.training?.vo2max_running as number | undefined)),
  }));
  const longest4w = Math.max(0, ...weeks.slice(-4).map((w) => w.longestKm));
  const nextQuality = plan.find((p) => p.date >= today && isQuality(p.kind) && !done(p)) ?? null;
  const nextKey = plan.find((p) => p.date >= today && (isQuality(p.kind) || p.kind === "long") && !done(p)) ?? null;
  const tomorrow = plan.find((p) => p.date === addDays(today, 1)) ?? null;
  const lastRun = [...runs].filter((r) => day(r) >= addDays(today, -3) && day(r) <= today).sort((a, b) => (b.start_local ?? "").localeCompare(a.start_local ?? ""))[0] ?? null;
  const lastPlanned = lastRun ? plan.find((p) => p.date === day(lastRun)) ?? null : null;
  // Week to date: what was due up to now (today counts once it's done).
  const dueSoFar = thisWeekPlan.filter((p) => p.date < today || (p.date === today && done(p)));

  // One reviewed run per date (the longest that day), shared by the Last session card and the week list.
  const reviewed = new Map<string, Reviewed | null>();
  const runOn = (date: string) => [...runs].filter((r) => day(r) === date && (r.distance_km ?? 0) > 1).sort((x, y) => (y.distance_km ?? 0) - (x.distance_km ?? 0))[0];
  function sessionOn(date: string): Reviewed | null {
    if (reviewed.has(date)) return reviewed.get(date)!;
    const a = runOn(date);
    let out: Reviewed | null = null;
    if (a) {
      const p = plan.find((q) => q.date === date) ?? null;
      const planned = p ? { ...p, easyPaceLimit: p.easyPaceLimit ?? null } : null;
      const stats = [a.distance_km ? `${round1(a.distance_km)} km` : null, a.avg_pace ? a.avg_pace.replace("/km", "") + "/km" : null, a.avg_hr ? `HR ${Math.round(a.avg_hr)}` : null, ...effortCells(a.rpe, a.feel)].filter(Boolean).join(" · ");
      out = { date, title: (p?.title ?? (a.name ?? "Run").split(" - ").pop()!), stats, backpack: backpackTag(a, date, checkIns[a.id]?.backpack ?? null),
        review: coachReview(a, planned, runKind(a, planned), days.find((x) => x.date === date) ?? null, plan.filter((q) => q.date > date).map((q) => ({ ...q, easyPaceLimit: q.easyPaceLimit ?? null })), comments[date] ?? [], checkIns[a.id] ?? null) };
    }
    reviewed.set(date, out);
    return out;
  }

  const dash: RunningDash = {
    today, planWeek: planWeek(today),
    races, tuneUps: [],
    weeks,
    thisWeek: {
      km: cur.km, plannedKm: round1(thisWeekPlan.reduce((s, p) => s + (p.distanceKm ?? 0), 0)),
      done: thisWeekPlan.filter(done).length, planned: thisWeekPlan.length, missed,
    },
    adherence: { done: due.filter(done).length, due: due.length },
    longest4w, vo2: vo2ByWeek, vo2Metrics: vo2Metrics(days, today), nextQuality, nextKey, tomorrow, lastRun, lastPlanned,
    todayRun: plan.find((p) => p.date === today) ?? null,
    weekSoFar: { km: cur.km, plannedKm: round1(dueSoFar.reduce((s, p) => s + (p.distanceKm ?? 0), 0)), done: dueSoFar.filter(done).length, due: dueSoFar.length },
    prediction: null,
    notes: [],
    week: thisWeekPlan.map((p) => {
      const km = runs.filter((r) => day(r) === p.date).reduce((t, r) => t + (r.distance_km ?? 0), 0);
      return { date: p.date, title: p.title, kind: p.kind, plannedKm: p.distanceKm, doneKm: km ? round1(km) : null, done: done(p), past: p.date < today, session: p.date <= today ? sessionOn(p.date) : null };
    }),
    plan: plan.filter((p) => p.date >= addDays(today, -7)),
    ready: readinessOf(days.find((x) => x.date === today) ?? null),
    phase: runPhaseOf(today),
    weekShape: weekShape(thisWeekPlan),
    lastSession: (() => {
      const a = [...runs].filter((r) => day(r) >= addDays(today, -7) && day(r) <= today && (r.distance_km ?? 0) > 1).sort((x, y) => (y.start_local ?? "").localeCompare(x.start_local ?? ""))[0];
      return a ? sessionOn(day(a)) : null;
    })(),
  };
  const london = RACES.find((r) => r.name.includes("London"));
  const cascais = RACES.find((r) => r.name.includes("Cascais"));
  const recent = due.filter((p) => p.date >= addDays(today, -28));
  const vo2Now = [...days].reverse().map((d) => d.training?.vo2max_running as number | undefined).find((v) => typeof v === "number") ?? null;
  const full = weeks.slice(-5, -1);
  dash.endurance = { longestKm: Math.round(Math.max(0, ...weeks.slice(-6).map((w) => w.longestKm))), weeklyKm: Math.round(full.reduce((s, w) => s + w.km, 0) / Math.max(1, full.length)) };
  dash.prediction = london ? predictMarathon({
    vo2max: vo2Now, race: bestRace(runs.filter((r) => day(r) >= addDays(today, -112))),
    longestKm: Math.max(0, ...weeks.slice(-6).map((w) => w.longestKm)),
    weeklyKm: full.reduce((s, w) => s + w.km, 0) / Math.max(1, full.length),
    adherence: due.length ? due.filter(done).length / due.length : 1,
    weeksLeft: daysBetween(today, london.date) / 7, peakLongKm: future.peakLongKm, peakWeekKm: future.peakWeekKm ?? null,
    vo2Peak: Math.max(0, ...days.filter((d) => d.date >= addDays(today, -56)).map((d) => Number(d.training?.vo2max_running) || 0)) || null,
    workouts: recentWorkouts(today, plan, runs),
    recentAdherence: recent.length >= 4 ? recent.filter(done).length / recent.length : null,
    sleepH: avg(days.filter((d) => d.date >= addDays(today, -14)).map((d) => Number(d.sleep?.total_h) || undefined)),
    checkpoint: cascais && cascais.date < london.date ? {
      name: cascais.name, date: cascais.date, weeksToRace: daysBetween(cascais.date, london.date) / 7,
      resultSeconds: (() => { const r = runs.find((a) => day(a) === cascais.date && (a.distance_km ?? 0) > 20.5 && (a.distance_km ?? 0) < 21.8); return r?.duration_min ? r.duration_min * 60 * 21.0975 / r.distance_km! : null; })(),
    } : null,
  }) : null;
  if (dash.prediction && london) {
    const weeksLeft = daysBetween(today, london.date) / 7;
    dash.tuneUps = races.filter((r) => r.priority === "B" && !r.name.includes("Cascais") && r.distanceKm > 0).map((r) => tuneUp(dash.prediction!, r, weeksLeft));
  }
  // Where each reviewed run leaves GT against the objective, now that the forecast is known.
  for (const r of reviewed.values()) {
    if (!r?.review) continue;
    const a = runOn(r.date)!, p = plan.find((q) => q.date === r.date) ?? null;
    r.review.stand = standAfter({ a, plan: p, kind: runKind(a, p ? { ...p, easyPaceLimit: p.easyPaceLimit ?? null } : null), prediction: dash.prediction,
      weeks: weeks.slice(0, -1), longest: Math.max(0, ...weeks.slice(-6).map((w) => w.longestKm)), peakLongKm: future.peakLongKm });
  }
  dash.notes = runningNotes(dash);
  return dash;
}

/** Comments on the most recent run, from the same rules as the Today card. */
function lastSessionNotes(d: RunningDash): Insight[] {
  if (!d.lastRun) return [];
  const a = d.lastRun, date = day(a);
  const when = date === d.today ? "today" : date === addDays(d.today, -1) ? "yesterday" : weekdayShort(date);
  const notes = workoutNotes(a, d.lastPlanned ? { ...d.lastPlanned, easyPaceLimit: d.lastPlanned.easyPaceLimit ?? null } : null, date).slice(0, 3);
  return notes.map((n, i) => ({ ...n, code: `run-last-${n.code}`, group: "last" as const, text: i === 0 ? `Last run (${when}): ${n.text}` : n.text }));
}

/** What's next and how to nail it. */
function nextNotes(d: RunningDash): Insight[] {
  const out: Insight[] = [];
  const k = d.nextKey;
  if (k) {
    const when = k.date === d.today ? "today" : k.date === addDays(d.today, 1) ? "tomorrow" : `${weekdayShort(k.date)} ${shortDate(k.date)}`;
    const work = k.segments?.length ? describe({ segments: k.segments, easyPaceLimit: k.easyPaceLimit ?? null, distanceKm: k.distanceKm }) : "";
    const race = k.kind === "race" ? d.races.find((r) => r.date === k.date) : undefined;
    if (race) {
      const ms = (x: number) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, "0")}`;
      const t = race.target;
      out.push({ code: "run-next-race", level: "info", group: "next", text: `Next key session: ${race.name}, ${when}. ${t ? `Runna's target is ${ms(t.paceLo)}-${ms(t.paceHi)}/km, ${ms(t.timeLo)} to ${ms(t.timeHi)}. ` : ""}Pacing and race-week tips are on its card under Race forecast.` });
    } else if (k.kind === "long") {
      out.push({ code: "run-next-long", level: "info", group: "next", text: `Next key session: ${k.title}, ${when}. Keep it conversational${k.easyPaceLimit ? ` (no faster than ${k.easyPaceLimit}/km)` : ""} unless the plan has pace blocks.${work && /@/.test(work) ? ` The work: ${work}.` : ""}` });
      out.push({ code: "run-next-long-fuel", level: "info", group: "next", text: `For it: a big-carb day before (see Food), breakfast 2-3 h before, and 60-90 g carbs an hour from about 45 min. Use it to practise your gels for Cascais.` });
    } else {
      out.push({ code: "run-next-quality", level: "info", group: "next", text: `Next key session: ${k.title}, ${when}.${work ? ` The work: ${work}.` : ""} Marathon goal pace is ${GOAL_PACE}/km.` });
      out.push({ code: "run-next-quality-tips", level: "info", group: "next", text: `To nail it: sleep 7 h+ the night before, carbs at dinner, a full warm-up, and hit the paces rather than beat them. Faster than planned costs you the next session.` });
    }
  }
  const t = d.tomorrow;
  if (t && t.kind === "easy" && (!k || k.date !== t.date)) {
    out.push({ code: "run-next-easy", level: "info", group: "next", text: `Tomorrow: ${t.title}. Truly easy${t.easyPaceLimit ? `: no faster than ${t.easyPaceLimit}/km` : ""}, HR in zone 2, so the key sessions land fresh.` });
  }
  return out;
}

export function runningNotes(d: RunningDash): Insight[] {
  const out: Insight[] = [];
  const w = d.weekSoFar;
  if (w.due > 0) {
    const ratio = w.plannedKm ? d.thisWeek.km / w.plannedKm : 1;
    out.push({
      code: "run-week-so-far", level: ratio >= 0.9 && w.done === w.due ? "good" : "watch",
      text: `Week ${d.planWeek} so far: ${d.thisWeek.km} of ${w.plannedKm} km planned to date, ${w.done} of ${w.due} runs done. ${d.thisWeek.plannedKm} km planned for the whole week.`,
    });
  }
  for (const m of d.thisWeek.missed) {
    out.push({ code: `run-missed-${m.date}`, level: "act", text: `Missed ${weekdayShort(m.date)}'s ${m.title}. Don't squeeze it in on top of the next session: move on, or ask the coach how to rearrange the week.` });
  }
  if (d.adherence.due >= 4) {
    const pct = Math.round((d.adherence.done / d.adherence.due) * 100);
    out.push(pct >= 90
      ? { code: "run-adherence", level: "good", text: `${d.adherence.done} of ${d.adherence.due} Runna runs done since the plan started (${pct}%). Consistency is the main driver of marathon fitness.` }
      : { code: "run-adherence", level: "watch", text: `${d.adherence.done} of ${d.adherence.due} Runna runs done (${pct}%). Prioritise the long run and one quality session each week if time is short.` });
  }

  const full = d.weeks.slice(0, -1).filter((w) => w.km > 0);
  const last = full[full.length - 1];
  // Against the biggest of the 3 weeks before, so a short travel or recovery week doesn't look like a jump.
  const prev3 = Math.max(0, ...full.slice(-4, -1).map((w) => w.km));
  if (last && prev3 && last.km > prev3 * 1.15 && last.km - prev3 > 6) {
    out.push({ code: "run-ramp", level: "watch", text: `Last week was ${last.km} km, ${Math.round((last.km / prev3 - 1) * 100)}% more than any of the 3 weeks before (${Math.round(prev3)} km). Big jumps are where niggles start: keep easy runs truly easy this week.` });
  }

  const recentEasy = d.weeks.slice(-2);
  const share = avg(recentEasy.map((w) => w.easyHardShare));
  const easyHr = avg(recentEasy.map((w) => w.easyHr));
  if (easyHr !== null) {
    // Against GT's easy ceiling from threshold HR: Garmin's max-HR zones call most of GT's easy running zone 3.
    out.push(easyHr > ATHLETE.easyCeil
      ? { code: "run-easy-too-hard", level: "watch", text: `Easy runs averaged HR ${Math.round(easyHr)} over the last 2 weeks, above your easy ceiling of about ${ATHLETE.easyCeil}. Slow these down so the tempo and long runs land fresh.` }
      : { code: "run-easy-ok", level: "good", text: `Easy runs are staying easy: average HR ${Math.round(easyHr)} over the last 2 weeks, under your ceiling of about ${ATHLETE.easyCeil}.` });
  } else if (share !== null) {
    out.push(share > 0.3
      ? { code: "run-easy-too-hard", level: "watch", text: `${Math.round(share * 100)}% of your easy-run time in the last 2 weeks was zone 3 or higher${easyHr ? ` (avg HR ${Math.round(easyHr)})` : ""}. Slow these down so the tempo and long runs land fresh.` }
      : { code: "run-easy-ok", level: "good", text: `Easy runs are staying easy: ${Math.round((1 - share) * 100)}% of the time in zones 1-2.` });
  }

  const easyPaces = d.weeks.map((w) => w.easyPaceSec).filter((v): v is number => v !== null);
  if (easyPaces.length >= 6) {
    const early = avg(easyPaces.slice(0, 3))!, late = avg(easyPaces.slice(-3))!;
    const lateHr = avg(d.weeks.slice(-3).map((w) => w.easyHr)), earlyHr = avg(d.weeks.slice(0, 3).map((w) => w.easyHr));
    if (early - late >= 5 && lateHr !== null && earlyHr !== null && lateHr <= earlyHr + 1) {
      out.push({ code: "run-aerobic-gain", level: "good", text: `Easy pace is ${Math.round(early - late)} s/km quicker than 12 weeks ago at the same heart rate: your aerobic base is improving.` });
    }
  }

  // One VO2 max figure everywhere: Garmin's raw latest value and its 28-day change (lib/metrics/defs vo2Metrics).
  const v = d.vo2Metrics;
  if (v.value !== null && v.change28 !== null && Math.abs(v.change28) >= 0.5) {
    out.push({ code: "run-vo2", level: v.change28 > 0 ? "good" : "info", text: `Garmin VO2 max ${v.value.toFixed(1)} (${v.change28 > 0 ? "+" : "−"}${Math.abs(v.change28).toFixed(1)} in 4 weeks). It moves slowly and backpack commutes pull it down, so read the trend, not the day.` });
  }

  if (d.longest4w > 0) {
    const london = d.races.find((r) => r.name.includes("London"));
    out.push({ code: "run-long", level: "info", text: `Longest run in the last 4 weeks: ${d.longest4w} km.${london ? ` ${Math.round(london.daysToGo / 7)} weeks to London; the plan builds the long run towards 32-35 km.` : ""}` });
  }

  return [...lastSessionNotes(d), ...byPriority(out).map((n) => ({ ...n, group: "plan" as const })), ...nextNotes(d)];
}

/** Cached per request: Today, Running and the metrics service all read the same dashboard. */
export const getRunning = cache((today?: string) => getRunningUncached(today ?? londonDate()));

async function getRunningUncached(today: string): Promise<RunningDash> {
  const from = addDays(lastWeeks(today, 12)[0], 0);
  const [allActs, plan, days, races] = await Promise.all([
    activities(from, today, "running", 400).catch(() => [] as ActivitySummary[]),
    db().select({
      date: schema.runnaSessions.date, kind: schema.runnaSessions.kind, title: schema.runnaSessions.title,
      distanceKm: schema.runnaSessions.distanceKm, completed: schema.runnaSessions.completed,
      easyPaceLimit: schema.runnaSessions.easyPaceLimit, segments: schema.runnaSessions.segments, actual: schema.runnaSessions.actual,
    }).from(schema.runnaSessions)
      .where(and(gte(schema.runnaSessions.date, from), lte(schema.runnaSessions.date, addDays(today, 21))))
      .orderBy(asc(schema.runnaSessions.date))
      // v3: GT's run tweaks on top of Runna's plan.
      .then((rs) => import("@/lib/tweaks/load").then((m) => m.overlayRunna(rs))).then((rs) => rs.filter((r) => r.date <= addDays(today, 14))),
    daySummaries(from, today).catch(() => [] as DaySummary[]),
    getRaces(today),
  ]);
  const [comments, checkIns] = await Promise.all([commentsFor(Array.from({ length: 8 }, (_, i) => addDays(today, -i))), reviewCheckIns(addDays(today, -8), today).catch(() => ({}))]);
  // The last week's runs get the watch's workout steps, so the session review can tell warm-up from reps.
  const recent = allActs.filter((a) => (a.start_local ?? "") >= addDays(today, -7));
  const stepped = new Map((await withSteps(recent).catch(() => recent)).map((a) => [a.id, a]));
  const acts = allActs.map((a) => stepped.get(a.id) ?? a);
  const [peak] = await db().select({ km: sql<number | null>`max(${schema.runnaSessions.distanceKm})` }).from(schema.runnaSessions)
    .where(and(gte(schema.runnaSessions.date, today), eq(schema.runnaSessions.kind, "long")));
  const weeksAhead = await db().select({ wk: sql<string>`date_trunc('week', ${schema.runnaSessions.date}::date)`, km: sql<number>`sum(${schema.runnaSessions.distanceKm})` })
    .from(schema.runnaSessions).where(gte(schema.runnaSessions.date, today)).groupBy(sql`1`);
  const peakWeekKm = Math.max(0, ...weeksAhead.map((w) => Number(w.km) || 0)) || null;
  return buildRunning(today, acts, plan.filter((p) => !["stretch", "strength"].includes(p.kind)), days, { peakLongKm: peak?.km ?? null, peakWeekKm }, races, comments, checkIns);
}

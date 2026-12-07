/**
 * Day review: coach commentary on each finished workout and on anything notable that day (sleep, HRV,
 * resting HR, Body Battery, supplements). Rule-based for now; each comment is an Insight with a stable
 * code so GT can reply to it and the chat can later rewrite it.
 */
import { effortCells } from "./effort";
import { backpackTag, type BackpackTag } from "./loops/backpack";
import { aerobicByHr, ATHLETE } from "./athlete";
import { and, asc, gte, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, londonDate } from "./dates";
import { activities, daySummaries, withSteps, type ActivitySummary, type DaySummary } from "./garmin";
import { byPriority, type Insight } from "./insights";
import { isQuality, repReview } from "./runna";
import { coachReview, type CoachReview, type ReviewCheckIn } from "./session-review";
import { reviewCheckIns } from "./loops/load";
import { commentsFor } from "./replies";
import type { RunnaSegment } from "@/db/schema";
import { takenOn } from "./supplements";
import { supplementsFor } from "./food/season-food";
import { KEY_LIFTS, topSet } from "./dash/strength";
import { avg, paceSec } from "./weeks";

export type Planned = { date: string; kind: string; title: string; distanceKm: number | null; easyPaceLimit: string | null; segments?: RunnaSegment[] | null; actual?: { laps?: { km: number; pace: string }[] } | null };

export type WorkoutReview = {
  id: number; title: string; type: string; time: string | null;
  stats: string; // "12.3 km · 4:50/km · HR 158"
  notes: Insight[];
  review?: CoachReview | null;
  /** v3: the one-tap backpack tag on weekday easy runs. */
  backpack?: BackpackTag | null;
};

export type DayReview = {
  date: string;
  workouts: WorkoutReview[];
  missed: Planned[];
  notes: Insight[]; // day-level: sleep, HRV, RHR, Body Battery, supplements
  supplements: string[]; // items taken
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const zones = (a: ActivitySummary) => {
  const z = (a.hr_zones ?? {}) as Record<string, number>;
  const v = [z.z1_min ?? 0, z.z2_min ?? 0, z.z3_min ?? 0, z.z4_min ?? 0, z.z5_min ?? 0];
  const total = v.reduce((s, x) => s + x, 0);
  return total > 0 ? { easy: (v[0] + v[1]) / total, z3up: (v[2] + v[3] + v[4]) / total, z45: (v[3] + v[4]) / total, z45min: v[3] + v[4] } : null;
};
const pct = (x: number) => `${Math.round(x * 100)}%`;
const isRun = (a: ActivitySummary) => /running/.test(a.type ?? "");
const isGym = (a: ActivitySummary) => (a.type ?? "").includes("strength");

/** The run type: the plan's, backed up by the Garmin name ("W5 Thu Intervals - Broken Miles") when the plan's is vague. */
export function runKind(a: ActivitySummary, plan: Planned | null): string {
  const n = a.name ?? "";
  const byName = /race|parkrun|half|marathon/i.test(n) ? "race" : /long/i.test(n) ? "long" : /interval|repeat|fartlek|broken|hill/i.test(n) ? "intervals" : /tempo|threshold|over.?under|progression/i.test(n) ? "tempo" : /easy|recovery/i.test(n) ? "easy" : null;
  return plan && plan.kind !== "other" ? plan.kind : byName ?? (plan ? "other" : "easy");
}

/** Pure: the coach's comments on one activity, given what the plan asked for that day (if anything). */
export function workoutNotes(a: ActivitySummary, plan: Planned | null, date: string): Insight[] {
  const out: Insight[] = [];
  const code = (k: string) => `wo-${a.id}-${k}`;
  if (isGym(a)) {
    const lifts = a.description ? KEY_LIFTS.map((l) => ({ l, t: topSet(a.description!, l.match) })).filter((x) => x.t) : [];
    out.push({ code: code("gym"), level: "good", text: `Gym session banked${a.sets ? `: ${a.sets} sets` : ""}${a.duration_min ? ` in ${Math.round(a.duration_min)} min` : ""}.${lifts.length ? ` Top sets: ${lifts.map((x) => `${x.l.label.toLowerCase()} ${x.t!.kg} kg × ${x.t!.reps}`).join(", ")}.` : ""}` });
    if (!a.description) out.push({ code: code("gym-nohevy"), level: "info", text: "Recorded on the watch only, so the sets aren't here. Log it in Hevy and hevy2garmin will fill them in." });
    return out;
  }
  if (!isRun(a)) {
    out.push({ code: code("other"), level: "info", text: `${a.name ?? "Activity"} logged${a.duration_min ? `: ${Math.round(a.duration_min)} min` : ""}. Cross-training counts as load: keep it easy on run days.` });
    return out;
  }

  const z = zones(a);
  const km = a.distance_km ?? 0;
  const te = num(a.aerobic_te);
  const kind = runKind(a, plan);

  if (!plan) {
    out.push({ code: code("unplanned"), level: "info", text: `Extra run, not in the Runna plan (${km.toFixed(1)} km). Fine if it was easy; extras shouldn't eat into the key sessions.` });
  } else if (plan.distanceKm) {
    const ratio = km / plan.distanceKm;
    if (ratio >= 0.95 && ratio <= 1.1) out.push({ code: code("dist-ok"), level: "good", text: `${plan.title}: done as planned, ${km.toFixed(1)} of ${plan.distanceKm} km.` });
    else if (ratio < 0.9) out.push({ code: code("dist-short"), level: "watch", text: `${plan.title}: ${km.toFixed(1)} of ${plan.distanceKm} km. Short by ${(plan.distanceKm - km).toFixed(1)} km: fine if it was deliberate. Tell me why below.` });
    else if (ratio > 1.15) out.push({ code: code("dist-long"), level: "watch", text: `${plan.title}: ${km.toFixed(1)} km against ${plan.distanceKm} planned. Extra distance adds up: stick to the plan unless it's an easy cool-down.` });
    else out.push({ code: code("dist-ok"), level: "good", text: `${plan.title}: done, ${km.toFixed(1)} km.` });
  }

  if (kind === "easy") {
    // Judged by heart rate against GT's easy ceiling (from threshold), not Garmin's max-HR zones.
    const byHr = aerobicByHr(a.avg_hr, z?.z45 ?? 0);
    if (byHr === true) {
      out.push({ code: code("easy-ok"), level: "good", text: `Properly easy: average HR ${Math.round(a.avg_hr!)}, under your easy ceiling of about ${ATHLETE.easyCeil}. This is exactly how aerobic base gets built.` });
    } else if (byHr === false) {
      out.push({ code: code("easy-hard"), level: "watch", text: `Too hard for an easy run: average HR ${Math.round(a.avg_hr!)}, above your easy ceiling of about ${ATHLETE.easyCeil}. Easy days build the engine only if they're easy: next time slow down until HR settles under ${ATHLETE.easyCeil}.` });
    } else if (z && z.z3up > 0.3) {
      out.push({ code: code("easy-hard"), level: "watch", text: `Too hard for an easy run: ${pct(z.z3up)} of the time in zone 3+. Easy days build the engine only if they're easy: next time slow down until HR stays in zone 2.` });
    } else if (z) {
      out.push({ code: code("easy-ok"), level: "good", text: `Properly easy: ${pct(z.easy)} in zones 1-2${a.avg_hr ? `, avg HR ${Math.round(a.avg_hr)}` : ""}. This is exactly how aerobic base gets built.` });
    }
    const limit = paceSec(plan?.easyPaceLimit), pace = paceSec(a.avg_pace);
    if (limit && pace && pace < limit) out.push({ code: code("easy-fast"), level: "watch", text: `Averaged ${a.avg_pace} against an easy limit of ${plan!.easyPaceLimit}/km. Faster isn't better on easy days.` });
  } else if (kind === "long") {
    out.push({ code: code("long"), level: "good", text: `Long run done: ${km.toFixed(1)} km at ${a.avg_pace ?? "?"}${a.avg_hr ? `, avg HR ${Math.round(a.avg_hr)}` : ""}. The most important session of the week.` });
    if (z && z.z45 > 0.4 && !/progress/i.test(`${plan?.title ?? ""} ${a.name ?? ""}`)) out.push({ code: code("long-hard"), level: "watch", text: `${pct(z.z45)} of the long run was in zones 4-5. Unless it had marathon-pace blocks, most of it should be conversational.` });
    if ((a.duration_min ?? 0) >= 90) out.push({ code: code("long-fuel"), level: "info", text: "Over 90 minutes: did you take 60-90 g carbs an hour? Note what you used below so race-day fuelling gets practised." });
  } else if (isQuality(kind)) {
    out.push({ code: code("quality"), level: "good", text: `Quality session done${z ? `: ${Math.round(z.z45min)} min in zones 4-5` : ""}${a.avg_hr ? `, avg HR ${Math.round(a.avg_hr)}` : ""}${a.te_label ? ` (Garmin: ${String(a.te_label).toLowerCase().replace(/_/g, " ")})` : ""}.` });
    for (const r of repReview(plan?.segments ?? [], plan?.actual?.laps, a.steps)) {
      const dist = r.km >= 1 ? `${r.km} km` : `${Math.round(r.km * 1000)} m`;
      const all = r.done === r.planned ? `all ${r.done}` : `${r.done} of ${r.planned}`;
      if (r.onPace === r.done) out.push({ code: code(`reps-${r.km}`), level: "good", text: `${dist} reps: ${all} on target (${r.range}/km vs ${r.target}).` });
      else {
        const parts = [`${r.onPace} on target`, r.fast ? `${r.fast} faster` : "", r.slow ? `${r.slow} slower` : ""].filter(Boolean).join(", ");
        const tip = r.fast > r.slow ? " Hit the pace rather than beat it: the extra speed costs recovery for the next key session." : r.slow > r.fast ? " Check sleep and fuelling before the next one; if it keeps happening, the paces may be a step too fast for now." : " Aim for even reps next time.";
        out.push({ code: code(`reps-${r.km}`), level: r.onPace >= r.done / 2 ? "good" : "watch", text: `${dist} reps: ${r.range}/km vs ${r.target} target (${parts}).${tip}` });
      }
    }
    if (kind === "race") {
      const p = paceSec(a.avg_pace);
      out.push({ code: code("race"), level: "good", text: `Race done! ${km.toFixed(1)} km at ${a.avg_pace ?? "?"}.${p ? ` Marathon goal pace is 4:01/km; this was ${p <= 241 ? "at or faster than" : `${p - 241} s/km slower than`} that.` : ""} Take 2-3 easy days before the next hard session.` });
    }
  }
  if (te !== null && te >= 4.5) out.push({ code: code("te-high"), level: "watch", text: `Big training effect (${te.toFixed(1)}/5). Make the next 24-48 hours genuinely easy: sleep, carbs and protein.` });
  return out;
}

/** Pure: day-level comments from that day's Garmin summary, the 28 days before it, and supplements. */
export function dayNotes(date: string, day: DaySummary | null, prior: DaySummary[], supplementsTaken: string[], isToday: boolean): Insight[] {
  const out: Insight[] = [];
  if (day) {
    const sleep = num(day.sleep?.total_h), score = num(day.sleep?.score);
    if (sleep !== null) {
      if (sleep < 6) out.push({ code: `day-${date}-sleep-short`, level: "act", text: `Short night: ${sleep.toFixed(1)} h${score ? ` (score ${score})` : ""}. ${isToday ? "Keep today easy if the plan allows, a 20-min nap helps, and no caffeine after 2 pm." : "Aim for an early night to catch up."}` });
      else if (sleep < 7 || (score !== null && score < 60)) out.push({ code: `day-${date}-sleep-meh`, level: "watch", text: `${sleep.toFixed(1)} h of sleep${score ? `, score ${score}` : ""}. A bit under what training needs: try lights out 30 min earlier tonight.` });
      else if (sleep >= 8) out.push({ code: `day-${date}-sleep-great`, level: "good", text: `Great night: ${sleep.toFixed(1)} h${score ? `, score ${score}` : ""}.` });
    }
    const hrv = num(day.hrv?.last_night_avg_ms), lo = num(day.hrv?.baseline_low_ms);
    if (hrv !== null && lo !== null && hrv < lo) out.push({ code: `day-${date}-hrv-low`, level: "watch", text: `HRV ${hrv} ms, below your normal range (from ${lo}). One low night is noise; three in a row means back off.` });
    const rhr = num(day.daily?.resting_hr), rhrAvg = avg(prior.slice(-28).map((d) => num(d.daily?.resting_hr)));
    if (rhr !== null && rhrAvg !== null && rhr >= rhrAvg + 3) out.push({ code: `day-${date}-rhr-high`, level: "watch", text: `Resting HR ${rhr}, ${Math.round(rhr - rhrAvg)} above your 4-week average. Often fatigue, alcohol, heat or a cold coming on.` });
    const bb = num(day.daily?.body_battery_at_wake);
    if (bb !== null && bb < 40) out.push({ code: `day-${date}-bb-low`, level: "watch", text: `Body Battery only ${bb} at wake: you're starting the day low on energy.` });
  }
  const missing = supplementsFor(date).filter((s) => !supplementsTaken.includes(s.key));
  if (!isToday && missing.length) out.push({ code: `day-${date}-supps`, level: "info", text: `Not ticked: ${missing.map((s) => s.label).join(" and ")}. ${missing.some((m) => m.key === "creatine") ? "Creatine works by saturation, so one missed day doesn't matter: just take today's." : "Easy to forget: keep them next to your coffee."}` });
  return byPriority(out);
}

export function buildDayReview(date: string, acts: ActivitySummary[], plan: Planned[], days: DaySummary[], supplementsTaken: string[], today: string, upcoming: Planned[] = [], comments: string[] = [], checkIns: Record<number, ReviewCheckIn> = {}): DayReview {
  const dayActs = acts.filter((a) => (a.start_local ?? "").startsWith(date)).sort((a, b) => (a.start_local ?? "").localeCompare(b.start_local ?? ""));
  const dayPlan = plan.filter((p) => p.date === date);
  const usedPlans = new Set<Planned>();
  const workouts = dayActs.map((a) => {
    const p = isRun(a) ? dayPlan.find((x) => !usedPlans.has(x)) ?? null : null;
    if (p) usedPlans.add(p);
    const stats = isRun(a)
      ? [a.distance_km ? `${a.distance_km.toFixed(1)} km` : null, a.avg_pace, a.avg_hr ? `HR ${Math.round(a.avg_hr)}` : null, ...effortCells(a.rpe, a.feel)].filter(Boolean).join(" · ")
      : [a.duration_min ? `${Math.round(a.duration_min)} min` : null, a.sets ? `${a.sets} sets` : null, a.avg_hr ? `HR ${Math.round(a.avg_hr)}` : null].filter(Boolean).join(" · ");
    return { id: a.id, title: p?.title ?? a.name ?? a.type ?? "Workout", type: a.type ?? "", time: a.start_local?.slice(11, 16) ?? null, stats,
      backpack: isRun(a) ? backpackTag(a, date, checkIns[a.id]?.backpack ?? null) : null, notes: byPriority(workoutNotes(a, p, date)),
      review: isRun(a) ? coachReview(a, p, runKind(a, p), days.find((d) => d.date === date) ?? null, upcoming.filter((u) => u.date > date), comments, checkIns[a.id] ?? null) : null };
  });
  const missed = date < today ? dayPlan.filter((p) => !usedPlans.has(p)) : [];
  const day = days.find((d) => d.date === date) ?? null;
  const prior = days.filter((d) => d.date < date);
  return { date, workouts, missed, notes: dayNotes(date, day, prior, supplementsTaken, date === today), supplements: supplementsTaken };
}

export async function getDayReviews(today = londonDate()): Promise<{ today: DayReview; yesterday: DayReview }> {
  const y = addDays(today, -1);
  const [rawActs, plan, days, taken] = await Promise.all([
    activities(y, today, undefined, 50).catch(() => [] as ActivitySummary[]),
    db().select({ date: schema.runnaSessions.date, kind: schema.runnaSessions.kind, title: schema.runnaSessions.title, distanceKm: schema.runnaSessions.distanceKm, easyPaceLimit: schema.runnaSessions.easyPaceLimit, segments: schema.runnaSessions.segments, actual: schema.runnaSessions.actual })
      .from(schema.runnaSessions).where(and(gte(schema.runnaSessions.date, y), lte(schema.runnaSessions.date, addDays(today, 10)))).orderBy(asc(schema.runnaSessions.date)),
    daySummaries(addDays(today, -30), today).catch(() => [] as DaySummary[]),
    takenOn([y, today]),
  ]);
  const [comments, acts, checkIns] = await Promise.all([commentsFor([y, today]), withSteps(rawActs).catch(() => rawActs), reviewCheckIns(y, today).catch(() => ({}))]);
  const all = plan.filter((p) => !["stretch", "strength"].includes(p.kind));
  const runPlan = all.filter((p) => p.date <= today), upcoming = all.filter((p) => p.date > y);
  return {
    today: buildDayReview(today, acts, runPlan, days, taken[today] ?? [], today, upcoming, comments[today] ?? [], checkIns),
    yesterday: buildDayReview(y, acts, runPlan, days, taken[y] ?? [], today, upcoming, comments[y] ?? [], checkIns),
  };
}


/**
 * v3 step 4: gathers what the heads-up rules need, then creates the proposal behind any card whose action changes
 * the plan (deduped per rule and day, so a reload doesn't make a second one).
 */
import { and, gte, inArray, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { activities, daySummaries } from "@/lib/garmin";
import { repReview } from "@/lib/runna";
import { addDays } from "@/lib/dates";
import { getRaces } from "@/lib/races";
import { bodyEntries, reviewCheckIns } from "@/lib/loops/load";
import { shoeBook } from "@/lib/shoes/load";
import { getFeatures } from "@/lib/features";
import { bodyTrend, weeklyPct } from "@/lib/loops/body";
import { getBloods } from "@/lib/food/load";
import { fitToTime } from "@/lib/workout-time";
import { createProposal, type ProposalView } from "@/lib/proposals";
import type { StrengthPlan } from "@/lib/strength-plan";
import { headsUps, type HeadsUp, type HeadsUpCtx, type HRun } from "./rules";

const LEGS = ["lower", "full", "a", "b", "one", "home-legs"];
const londonMin = (d: Date) => {
  const [h, m] = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" }).split(":").map(Number);
  return (h % 24) * 60 + m;
};

/** Pure: the strength part of the context, from the plan already loaded for Today. */
export function gymContext(plan: StrengthPlan | null, today: string): Pick<HeadsUpCtx, "gym" | "todayGym"> {
  if (!plan) return { gym: [], todayGym: null };
  const gym = plan.preview.filter((d) => d.session && d.mode !== "off").map((d) => ({
    date: d.date, title: d.title ?? "Strength", legs: LEGS.includes(d.session!), heavy: d.mode === "gym" && !d.light, done: Boolean(d.done),
  }));
  const w = plan.workouts[today] ?? (plan.workout?.day.date === today ? plan.workout : null);
  if (!w || w.day.done) return { gym, todayGym: null };
  const capped = w.exercises.filter((e) => /the most for one session/.test(e.rx ?? "")).map((e) => e.name.replace(/\s*\(.*\)$/, ""));
  const fit = fitToTime(w.exercises, 30, { light: w.day.light, hardRunToday: null, legsLight: false, tired: false, home: w.day.mode === "home", status: w.muscles });
  const shortAt30 = fit.notes.find((n) => /short this week/i.test(n)) ?? null;
  return { gym, todayGym: { capped, shortAt30 } };
}

export async function headsUpContext(today: string, hour: number, plan: StrengthPlan | null): Promise<HeadsUpCtx> {
  const from = addDays(today, -14), to = addDays(today, 8);
  const [runna, checks, garminRuns, strength, days, events, races, book, bloods, body] = await Promise.all([
    db().select().from(schema.runnaSessions).where(and(gte(schema.runnaSessions.date, from), lte(schema.runnaSessions.date, to))).catch(() => []),
    reviewCheckIns(from, today).catch(() => ({} as Awaited<ReturnType<typeof reviewCheckIns>>)),
    activities(from, today, "running", 60).catch(() => []),
    activities(addDays(today, -35), today, "strength", 20).catch(() => []),
    daySummaries(addDays(today, -2), today).catch(() => []),
    db().select().from(schema.calendarEvents).where(and(inArray(schema.calendarEvents.calendar, ["primary"]), gte(schema.calendarEvents.startDate, today), lte(schema.calendarEvents.startDate, addDays(today, 1)))).catch(() => []),
    getRaces(today).catch(() => []),
    // GT, 16 Dec: no shoe cards on Today (Settings → Hidden features brings them back); the Shoes card on Running has it all.
    getFeatures().then((f) => (f.shoeHeadsUps ? shoeBook(today) : null)).catch(() => null),
    getBloods().catch(() => null),
    bodyEntries(today).catch(() => []),
  ]);
  const runs: HRun[] = runna.filter((r) => !["stretch", "strength"].includes(r.kind)).map((r) => {
    const reps = r.completed ? repReview(r.segments, r.actual?.laps) : [];
    const c = r.garminActivityId ? checks[r.garminActivityId] : undefined;
    return {
      date: r.date, title: r.title, kind: r.kind, km: r.distanceKm, easyPaceLimit: r.easyPaceLimit,
      paceWork: r.segments.some((s) => s.effort === "hard" || (s.effort === "steady" && Boolean(s.pace))),
      done: r.completed, avgPace: r.actual?.avgPace ?? null,
      repsFast: reps.reduce((t, x) => t + x.fast, 0), repsTotal: reps.reduce((t, x) => t + x.done, 0),
      backpack: Boolean(c?.backpack ?? c?.backpackDetected),
    };
  }).sort((a, b) => a.date.localeCompare(b.date));
  const sleep = [...days].sort((a, b) => b.date.localeCompare(a.date)).map((d) => (typeof d.sleep?.total_h === "number" ? d.sleep.total_h : null));
  const pct = weeklyPct(bodyTrend(body, today));
  return {
    date: today, hour, runs,
    garminRuns: garminRuns.map((a) => ({ date: (a.start_local ?? "").slice(0, 10), km: a.distance_km ?? 0, backpack: Boolean(checks[a.id]?.backpack ?? checks[a.id]?.backpackDetected) })),
    ...gymContext(plan, today),
    primerLog: strength.filter((a) => a.description).map((a) => ({ date: (a.start_local ?? "").slice(0, 10), primer: /ankle/i.test(a.description ?? "") })),
    sleepH: sleep,
    events: events.map((e) => ({ date: e.startDate, title: e.title, startMin: e.allDay || !e.startAt ? null : londonMin(e.startAt) })),
    races: races.map((r) => ({ name: r.name, short: r.short, date: r.date, distanceKm: r.distanceKm })),
    shoes: book?.alerts ?? [],
    bloodsDue: bloods?.due && !(bloods.done && bloods.done >= bloods.due) ? bloods.due : null,
    weightTrend: pct == null ? null : { pctPerWeek: pct },
  };
}

export type HeadsUpView = HeadsUp & { proposal: ProposalView | null };

/** The cards for Today, most important first, each with its proposal when its button changes the plan. */
export async function headsUpCards(today: string, hour: number, plan: StrengthPlan | null): Promise<HeadsUpView[]> {
  const cards = headsUps(await headsUpContext(today, hour, plan));
  return Promise.all(cards.map(async (c) => {
    const p = c.action?.proposal;
    if (!p) return { ...c, proposal: null };
    const proposal = await createProposal({ type: p.type, date: today, dedupeKey: `headsup:${c.id}:${today}`, title: `${p.from} → ${p.to}`,
      body: c.title, payload: { from: p.from, to: p.to, target: p.to, headsUp: c.id } }).catch(() => null);
    return { ...c, proposal };
  }));
}

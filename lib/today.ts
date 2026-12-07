import { range } from "@/lib/nutrition";
/** Everything the Today tab, the morning briefing and the coach's daily context need. */
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, londonDate, planWeek, weekday } from "./dates";
import { getRaces, type Race } from "./races";
import type { Flag } from "./flags";
import { getMetrics, type Metrics } from "./metrics";
import { headline, said, type Said } from "./coach/rules";
import type { PlanContext } from "./coach/engine";
import { activities, daySummaries, lastSync, type ActivitySummary, type DaySummary } from "./garmin";
import { dayType, targets } from "./nutrition";
import { describe, isQuality } from "./runna";
import { isRecoveryWeek } from "./loops/recovery-week";
import { lastRunForRules, loopSettings, type LoopSettings } from "./loops/load";

export type Baseline = { now: number | null; avg7: number | null; avg28: number | null };

export type TodayData = {
  date: string;
  weekday: string;
  planWeek: number;
  races: Race[];
  readiness: {
    sleepH: number | null; sleepScore: number | null; hrv: Baseline; hrvStatus: string | null;
    hrvBaselineLow: number | null; hrvBaselineHigh: number | null;
    rhr: Baseline; bodyBatteryWake: number | null; readinessScore: number | null; readinessLevel: string | null;
    recoveryTimeH: number | null; acwr: number | null; vo2max: number | null; weightKg: number | null; steps: number | null;
  } | null;
  runs: { title: string; kind: string; summary: string; distanceKm: number | null; easyPaceLimit: string | null; completed: boolean; actual: unknown; segments: unknown }[];
  strength: { title: string; description: string | null }[];
  otherEvents: { calendar: string; title: string; start: string | null; location: string | null }[];
  nutrition: ReturnType<typeof targets>;
  flags: Flag[];
  todaysActivities: ActivitySummary[];
  garminSyncedAt: string | null;
  briefing: { text: string; flags: string[] } | null;
  /** The metrics service's numbers for today: the only source for any figure shown. */
  metrics: Metrics;
  /** The coach engine's findings, with their messages. */
  findings: Said[];
  call: { tone: "go" | "easy" | "rest"; text: string };
  context: PlanContext;
  /** Tomorrow at a glance (U4 strip). */
  tomorrow: { date: string; runs: { title: string; kind: string; distanceKm: number | null }[]; gym: string | null; dayLabel: string; carbs: [number, number] };
  /** Trips in the next 7 days, from the travel calendar (Life folded into Today, U0). */
  trips: { title: string; startDate: string; endDate: string }[];
  /** Phase 3 settings (recovery weeks, timing overrides, meal checks). */
  loops: LoopSettings;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const mean = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};

function baseline(days: DaySummary[], pick: (d: DaySummary) => number | null): Baseline {
  return { now: pick(days[days.length - 1]), avg7: mean(days.slice(-7).map(pick)), avg28: mean(days.slice(-28).map(pick)) };
}

export async function getToday(date = londonDate()): Promise<TodayData> {
  const d = db();
  const tomorrow = addDays(date, 1);
  const [days, sessions, events, acts, sync, brief, races, metrics, ahead, loops, lastRun] = await Promise.all([
    daySummaries(addDays(date, -30), date).catch(() => [] as DaySummary[]),
    // v3: GT's run tweaks on top (a run moved in from another day counts here).
    d.select().from(schema.runnaSessions).where(and(gte(schema.runnaSessions.date, addDays(date, -7)), lte(schema.runnaSessions.date, addDays(tomorrow, 7)))).orderBy(asc(schema.runnaSessions.date))
      .then((rs) => import("./tweaks/load").then((m) => m.overlayRunna(rs))).then((rs) => rs.filter((r) => r.date >= date && r.date <= tomorrow)),
    d.select().from(schema.calendarEvents).where(and(lte(schema.calendarEvents.startDate, date), gte(schema.calendarEvents.endDate, date))),
    activities(date, date).catch(() => [] as ActivitySummary[]),
    lastSync().catch(() => ({ lastSyncUtc: null, lastError: null })),
    d.select().from(schema.briefings).where(eq(schema.briefings.date, date)),
    getRaces(date),
    getMetrics(date),
    d.select({ calendar: schema.calendarEvents.calendar, title: schema.calendarEvents.title, startDate: schema.calendarEvents.startDate, endDate: schema.calendarEvents.endDate })
      .from(schema.calendarEvents)
      .where(and(gte(schema.calendarEvents.endDate, tomorrow), lte(schema.calendarEvents.startDate, addDays(date, 7)))).orderBy(asc(schema.calendarEvents.startDate)).catch(() => []),
    loopSettings(),
    lastRunForRules(date).catch(() => null),
  ]);
  const recoveryWeek = isRecoveryWeek(date, loops.recoveryWeeks);
  const tomorrowGym = ahead.find((e) => e.calendar === "strength" && e.startDate === tomorrow)?.title ?? null;

  const todayRuns = sessions.filter((s) => s.date === date && s.kind !== "stretch");
  const tomorrowKinds = sessions.filter((s) => s.date === tomorrow).map((s) => s.kind);
  const strength = events.filter((e) => e.calendar === "strength");
  const t = days.find((x) => x.date === date) ?? null;
  const weight = metrics.weight.forTargets;
  const tomorrowRun = sessions.find((x) => x.date === tomorrow && x.kind !== "stretch");
  const strengthDone = acts.some((a) => (a.type ?? "").includes("strength"));
  const run = todayRuns[0];
  const context: PlanContext = {
    date, hour: Number(new Date().toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" })) % 24,
    run: run ? { title: run.title, kind: run.kind, km: run.distanceKm, easyPaceLimit: run.easyPaceLimit, done: run.completed } : null,
    tomorrowRun: tomorrowRun ? { title: tomorrowRun.title, kind: tomorrowRun.kind } : null,
    gym: strength[0] ? { title: strength[0].title, done: strengthDone } : null,
    tomorrowGym: tomorrowGym ? { title: tomorrowGym } : null,
    recoveryWeek,
    lastRun,
  };
  const found = said(metrics, context);
  const call = headline(metrics, context, found);
  // The old flag shape, for screens not yet on the engine.
  const flags: Flag[] = found.filter((x) => x.severity !== "info").map((x) => ({
    level: x.severity === "stop" ? "stop" : x.severity === "warning" ? "warn" : "info", text: x.text,
    code: x.action.kind === "swap-strength" ? "back-off-strength" : x.id,
  }));

  return {
    date,
    weekday: weekday(date),
    planWeek: planWeek(date),
    races,
    readiness: t ? {
      sleepH: num(t.sleep?.total_h), sleepScore: num(t.sleep?.score),
      hrv: baseline(days, (x) => num(x.hrv?.last_night_avg_ms)), hrvStatus: (t.hrv?.status as string) ?? null,
      hrvBaselineLow: num(t.hrv?.baseline_low_ms), hrvBaselineHigh: num(t.hrv?.baseline_high_ms),
      rhr: baseline(days, (x) => num(x.daily?.resting_hr)),
      bodyBatteryWake: num(t.daily?.body_battery_at_wake),
      readinessScore: num(t.training_readiness?.score), readinessLevel: (t.training_readiness?.level as string) ?? null,
      recoveryTimeH: num(t.training_readiness?.recovery_time_h), acwr: num(t.training?.acwr_ratio),
      vo2max: num(t.training?.vo2max_running), weightKg: num(t.body?.weight_kg), steps: num(t.daily?.steps),
    } : null,
    runs: todayRuns.map((s) => ({
      title: s.title, kind: s.kind, summary: describe(s), distanceKm: s.distanceKm, easyPaceLimit: s.easyPaceLimit,
      completed: s.completed, actual: s.actual, segments: s.segments,
    })),
    strength: strength.map((e) => ({ title: e.title, description: e.description })),
    otherEvents: events.filter((e) => e.calendar === "primary" || e.calendar === "travel").map((e) => ({
      calendar: e.calendar, title: e.title, start: e.startAt ? e.startAt.toISOString() : null, location: e.location,
    })),
    nutrition: targets(dayType(todayRuns.map((s) => s.kind), tomorrowKinds), weight, metrics.targets, recoveryWeek),
    flags,
    todaysActivities: acts,
    garminSyncedAt: sync.lastSyncUtc,
    briefing: brief[0] ? { text: brief[0].text, flags: brief[0].flags } : null,
    metrics, findings: found, call: { tone: call.tone, text: call.text }, context,
    tomorrow: (() => {
      const runs = sessions.filter((x) => x.date === tomorrow && !["stretch", "strength"].includes(x.kind));
      // The day after tomorrow is only needed to tell a pre-long day; the runs query covers today and tomorrow.
      const tt = targets(dayType(runs.map((x) => x.kind), []), weight, metrics.targets, isRecoveryWeek(tomorrow, loops.recoveryWeeks));
      return { date: tomorrow, runs: runs.map((x) => ({ title: x.title, kind: x.kind, distanceKm: x.distanceKm })), gym: tomorrowGym, dayLabel: tt.label, carbs: tt.carbsG };
    })(),
    loops,
    trips: ahead.filter((e) => e.calendar === "travel" && e.startDate <= addDays(date, 7)).map((e) => ({ title: e.title, startDate: e.startDate, endDate: e.endDate ?? e.startDate })).slice(0, 2),
  };
}

/** Compact text version for the coach's per-turn context and the briefing prompt. */
export function todayAsText(t: TodayData): string {
  const r = t.readiness;
  const lines = [
    `Today: ${t.weekday} ${t.date}, Runna plan week ${t.planWeek} of 26. ${t.races.map((x) => `${x.name} in ${x.daysToGo} days`).join("; ")}.`,
    r ? `Last night: sleep ${r.sleepH ?? "?"} h (score ${r.sleepScore ?? "?"}); HRV ${r.hrv.now ?? "?"} ms (${r.hrvStatus ?? "?"}, baseline ${r.hrvBaselineLow ?? "?"}-${r.hrvBaselineHigh ?? "?"}, 7d ${r.hrv.avg7 ?? "?"}, 28d ${r.hrv.avg28 ?? "?"}); RHR ${r.rhr.now ?? "?"} (7d ${r.rhr.avg7 ?? "?"}, 28d ${r.rhr.avg28 ?? "?"}); Body Battery at wake ${r.bodyBatteryWake ?? "?"}; readiness ${r.readinessScore ?? "?"} ${r.readinessLevel ?? ""}, recovery time ${r.recoveryTimeH ?? "?"} h; ACWR ${r.acwr ?? "?"}; VO2 max ${r.vo2max ?? "?"}.`
      : "No Garmin data for today yet.",
    t.runs.length ? `Runna today: ${t.runs.map((x) => `${x.title} [${x.kind}] ${x.summary}${x.completed ? " (done)" : ""}`).join("; ")}.` : "No Runna run today.",
    t.strength.length ? `Strength plan today: ${t.strength.map((s) => s.title).join("; ")}.` : "No gym session planned today.",
    t.otherEvents.length ? `Calendar: ${t.otherEvents.map((e) => `${e.title}${e.start ? ` at ${new Date(e.start).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" })}` : ""}`).join("; ")}.` : "",
    `Nutrition day type: ${t.nutrition.label}, carbs ${range(t.nutrition.carbsG)} g, protein ${t.nutrition.proteinG.join("-")} g in ${t.nutrition.proteinHits} hits.`,
    t.flags.length ? `Flags: ${t.flags.map((f) => f.text).join(" ")}` : "No flags.",
    t.todaysActivities.length ? `Recorded today: ${t.todaysActivities.map((a) => `${a.name} ${a.distance_km ? `${a.distance_km} km ` : ""}${a.avg_pace ? `@ ${a.avg_pace} ` : ""}${a.avg_hr ? `HR ${a.avg_hr}` : ""}`).join("; ")}.` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

import Link from "next/link";
import { CoachNotes, Stat } from "@/components/dash";
import { FitnessCard, LastRunCard, SessionCard, WeekRunsCard } from "@/components/running-deep";
import { PacesInline, RaceForecastCard } from "@/components/race-forecast";
import { londonDate, PLAN_START } from "@/lib/dates";
import { getRunning } from "@/lib/dash/running";
import { lastSyncLabel } from "@/lib/dash/updated";
import { syncCalendars } from "@/lib/calendar-sync";
import { getSetting } from "@/lib/settings";
import { repliesFor } from "@/lib/replies";

/** True when the latest run (London local time) started after the last calendar sync, and that sync is over 10 minutes old. */
function calendarBehind(runStartLocal: string | null, at: string | null): boolean {
  if (!runStartLocal) return false;
  if (!at) return true;
  const synced = new Date(at).getTime();
  const local = new Date(synced).toLocaleString("sv-SE", { timeZone: "Europe/London" }).replace(" ", "T");
  return runStartLocal.replace(" ", "T") > local && Date.now() - synced > 10 * 60 * 1000;
}
import { weekdayShort } from "@/lib/weeks";
import { RunObjectiveCard } from "@/components/run-objective";
import { getRunObjective } from "@/lib/run-objective";
import { UpdatedAt } from "@/components/service-worker";
import { RunCheckInCard } from "@/components/loops";
import { getFeatures } from "@/lib/features";
import { runCheckIns, runToCheckIn, shoes } from "@/lib/loops/load";
import { openQuestions, sessionLoad } from "@/lib/loops/run-checkin";
import { mondayOf } from "@/lib/weeks";
import { after } from "next/server";
import { ForecastChart, IntensityBar } from "@/components/forecast-chart";
import { forecastSeries, missingWeekEnds } from "@/lib/forecast-series";
import { getMetrics, snapshots } from "@/lib/metrics";

import { planWeek } from "@/lib/dates";

export const dynamic = "force-dynamic";


export default async function Running({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const { open } = await searchParams;
  // Everything that only needs today's date loads in one round, so a tab switch waits for one batch, not six.
  const today = londonDate();
  const [d, updated, objective, ft, weekChecks, shoeList, m, snaps, syncedAt] = await Promise.all([
    getRunning(), lastSyncLabel(), getRunObjective(), getFeatures(),
    runCheckIns(mondayOf(today), today).catch(() => []), shoes(today).catch(() => []),
    getMetrics(today), snapshots(PLAN_START, today).catch(() => []), getSetting("calendar_synced_at").catch(() => null),
  ]);
  // A run newer than the last Runna calendar sync: pull the calendar after the page is sent (laps, completed flags),
  // so the tab never waits on Google; the next visit shows it.
  if (calendarBehind(d.lastRun?.start_local ?? null, syncedAt)) after(() => syncCalendars().catch((e) => console.error("calendar sync", e)));
  // Comments on each run's review, for the Last session card and the week list; the run check-in if it's switched on.
  const reviewDates = [...new Set([...(d.lastSession ? [d.lastSession.date] : []), ...d.week.filter((w) => w.session).map((w) => w.date)])];
  const [allReplies, runCheck] = await Promise.all([
    reviewDates.length ? repliesFor(reviewDates) : Promise.resolve({} as Awaited<ReturnType<typeof repliesFor>>),
    !ft.runCheckIn ? Promise.resolve(null) : runToCheckIn(d.today, Object.fromEntries(d.week.map((w) => [w.date, w.kind]))).catch(() => null),
  ]);
  const weekReplies = Object.fromEntries(reviewDates.map((dt) => [dt, (allReplies[`${dt}|session-review`] ?? []).map((r) => ({ reply: r.reply, response: r.response, resolved: r.resolved }))]));
  const reviewReplies = d.lastSession ? weekReplies[d.lastSession.date] ?? [] : [];
  const lastRunLabel = d.lastRun ? `${weekdayShort((d.lastRun.start_local ?? "").slice(0, 10))} ${(d.lastRun.name ?? "run").split(" - ").pop()}` : null;
  const adherence = d.adherence.due ? Math.round((d.adherence.done / d.adherence.due) * 100) : null;
  // C6: the run check-in, this week's session load (RPE × minutes) and shoe mileage.
  const load = weekChecks.reduce((t, r) => t + (sessionLoad(r.c.rpe, r.minutes) ?? 0), 0);
  // C8: the forecast by week from the daily snapshots; missing past weeks are filled in after the page is sent.
  const points = forecastSeries(snaps.map((x) => ({ date: x.date, mid: x.data.forecast?.mid ?? null, fe: x.data.forecast?.fitnessEquivalent ?? null })));
  const missing = missingWeekEnds(snaps.map((x) => x.date), d.today, PLAN_START);
  if (missing.length) after(async () => { for (const day of missing.slice(-3)) await getMetrics(day).catch(() => null); });
  const z = m.zones;
  return (
    <div className="space-y-3 pb-6">
      <header className="flex items-end justify-between">
        <h1 className="large-title">Running</h1>
        <Link href="/learn" className="text-accent mb-1 text-sm font-medium">Learn ›</Link>
      </header>

      <RunObjectiveCard objective={objective} tiers={null /* v3: the targets live in the Race forecast card */} phase={d.phase}
        forecast={null /* U2: the forecast lives in Race forecast below */}
        checkpoint={d.prediction?.checkpoint && !d.prediction.checkpoint.result ? { target: d.prediction.checkpoint.target, daysToGo: d.races.find((r) => r.name.includes("Cascais"))?.daysToGo ?? null } : null} />

      <WeekRunsCard d={d} replies={weekReplies} />
      {d.lastSession && <LastRunCard s={d.lastSession} today={d.today} replies={reviewReplies} />}
      {runCheck && (!runCheck.checkIn || openQuestions(runCheck.checkIn).length > 0) && <RunCheckInCard run={runCheck.run} initial={runCheck.checkIn} />}
      {(load > 0 || shoeList.some((x) => x.km > 0) || z.easyMin + z.moderateMin + z.hardMin > 0) && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Intensity, load and shoes</h2>
          <IntensityBar easy={z.easyMin} moderate={z.moderateMin} hard={z.hardMin} band={m.targets.easyShare} />
          {load > 0 && <p className="text-sm">Session load this week: <span className="font-semibold tabular-nums">{load}</span> <span className="muted">(effort × minutes, from {weekChecks.length} check-in{weekChecks.length === 1 ? "" : "s"})</span></p>}
          <ul className="divide-y divide-[var(--line)] text-sm">
            {shoeList.map((x) => (
              <li key={x.shoe.name} className="py-2">
                <div className="flex justify-between gap-3"><span>{x.shoe.name} <span className="muted text-xs">{x.shoe.role}</span></span><span className={`tabular-nums ${x.state === "retire" ? "text-bad" : x.state === "near" ? "text-warn" : ""}`}>{x.km} km</span></div>
                {x.note && <p className="text-warn text-xs">{x.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {(() => {
        const todayRun = d.todayRun && !d.week.some((w) => w.date === d.today && w.done) ? d.todayRun : null;
        return (
          <>
            {todayRun && <SessionCard d={d} k={todayRun} title="Today's session" id="session" open={open === "session"} />}
            {d.nextKey && d.nextKey.date !== todayRun?.date && <SessionCard d={d} k={d.nextKey} title="Next key session" id={todayRun ? undefined : "session"} open={!todayRun && open === "session"} />}
          </>
        );
      })()}
      {(() => { const plan = d.notes.filter((n) => n.group !== "last" && n.group !== "next"); const flagged = plan.filter((n) => n.level === "watch" || n.level === "act").length;
        return <CoachNotes date={d.today} items={plan} tab="running" updated={updated} fold={flagged ? `${flagged} to watch, ${plan.length - flagged} going well` : `${plan.length} notes, all going well`} />; })()}

      {d.prediction && (
        <RaceForecastCard p={d.prediction} tuneUps={d.tuneUps} londonDays={d.races.find((r) => r.name.includes("London"))?.daysToGo ?? null}
          cascaisDays={d.races.find((r) => r.name.includes("Cascais"))?.daysToGo ?? null}>
          {points.length > 0 && <ForecastChart points={points} tiers={m.targets.marathon} nowWeek={Math.min(26, planWeek(d.today))} />}
          <FitnessCard p={d.prediction} inline />
          <PacesInline p={d.prediction} />
        </RaceForecastCard>
      )}

      <section className="grid grid-cols-3 gap-2">
        <Stat label="Runs done" value={adherence !== null ? `${adherence}%` : "–"} sub={`${d.adherence.done} of ${d.adherence.due}`}
          tone={adherence === null ? undefined : adherence >= 90 ? "good" : "warn"} />
        <Stat label="Longest run" value={`${d.longest4w} km`} sub="last 4 wks" />
        <Stat label="VO2 max" value={d.vo2Metrics.value !== null ? d.vo2Metrics.value.toFixed(1) : "–"}
          sub={d.vo2Metrics.change28 !== null ? `${d.vo2Metrics.change28 >= 0 ? "+" : "−"}${Math.abs(d.vo2Metrics.change28).toFixed(1)} in 4 wks` : "Garmin"} />
      </section>

      <UpdatedAt at={new Date().toISOString()} />
    </div>
  );
}

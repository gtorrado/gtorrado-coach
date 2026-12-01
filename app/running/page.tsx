import { CoachNotes, PredictionCard, Progress, Stat } from "@/components/dash";
import { CascaisCard, FitnessCard, TuneUpCard, LastRunCard, SessionCard, PacesCard, WeekRunsCard } from "@/components/running-deep";
import { PLAN_START } from "@/lib/dates";
import { getRunning, PLAN_WEEKS } from "@/lib/dash/running";
import { lastSyncLabel } from "@/lib/dash/updated";
import { syncCalendars } from "@/lib/calendar-sync";
import { getSetting } from "@/lib/settings";
import { repliesFor } from "@/lib/replies";

/** True when the latest run (London local time) started after the last calendar sync, and that sync is over 10 minutes old. */
async function calendarBehind(runStartLocal: string | null): Promise<boolean> {
  if (!runStartLocal) return false;
  const at = await getSetting("calendar_synced_at").catch(() => null);
  if (!at) return true;
  const synced = new Date(at).getTime();
  const local = new Date(synced).toLocaleString("sv-SE", { timeZone: "Europe/London" }).replace(" ", "T");
  return runStartLocal.replace(" ", "T") > local && Date.now() - synced > 10 * 60 * 1000;
}
import { weekdayShort } from "@/lib/weeks";
import { RunObjectiveCard } from "@/components/run-objective";
import { getRunObjective, tierStates } from "@/lib/run-objective";

export const dynamic = "force-dynamic";

const rank = (r: { name: string }) => (r.name.includes("London") ? 0 : r.name.includes("Cascais") ? 1 : 2);

export default async function Running({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const { open } = await searchParams;
  let [d, updated, objective] = await Promise.all([getRunning(), lastSyncLabel(), getRunObjective()]);
  // A run newer than the last Runna calendar sync: pull the calendar now (laps, completed flags) so the levers reflect it.
  if (await calendarBehind(d.lastRun?.start_local ?? null)) {
    const synced = await Promise.race([syncCalendars().then(() => true).catch(() => false), new Promise<boolean>((r) => setTimeout(() => r(false), 8000))]);
    if (synced) d = await getRunning();
  }
  const reviewReplies = d.lastSession ? ((await repliesFor([d.lastSession.date]))[`${d.lastSession.date}|session-review`] ?? []).map((r) => ({ reply: r.reply, response: r.response, resolved: r.resolved })) : [];
  const lastRunLabel = d.lastRun ? `${weekdayShort((d.lastRun.start_local ?? "").slice(0, 10))} ${(d.lastRun.name ?? "run").split(" - ").pop()}` : null;
  const adherence = d.adherence.due ? Math.round((d.adherence.done / d.adherence.due) * 100) : null;
  const vo2 = d.vo2.map((v) => v.value).filter((v): v is number => v !== null);
  return (
    <div className="space-y-3 pb-6">
      <header>
        <h1 className="large-title">Running</h1>
      </header>

      <RunObjectiveCard objective={objective} tiers={tierStates(d.prediction)} phase={d.phase}
        forecast={d.prediction ? { mid: d.prediction.endMid, lo: d.prediction.end[0], hi: d.prediction.end[1] } : null}
        checkpoint={d.prediction?.checkpoint && !d.prediction.checkpoint.result ? { target: d.prediction.checkpoint.target, daysToGo: d.races.find((r) => r.name.includes("Cascais"))?.daysToGo ?? null } : null} />

      <section className="card space-y-3">
        <Progress label="Runna plan" value={Math.min(d.planWeek, PLAN_WEEKS)} max={PLAN_WEEKS} right={`week ${d.planWeek} of ${PLAN_WEEKS}`} sub={`Started ${PLAN_START.slice(8)}/${PLAN_START.slice(5, 7)}`} />
        <div className="flex gap-2">
          {/* London first, then Cascais, then the other B races. */}
          {[...d.races].sort((x, y) => rank(x) - rank(y) || x.date.localeCompare(y.date)).map((r) => (
            <div key={r.name} className="min-w-0 flex-1 rounded-xl bg-[var(--bg)] px-3 py-2">
              <div className="text-sm"><span className="font-semibold tabular-nums">{r.daysToGo}</span> <span className="muted">days</span></div>
              <div className="muted truncate text-xs">{r.short}</div>
            </div>
          ))}
        </div>
      </section>

      <WeekRunsCard d={d} />
      {d.lastSession && <LastRunCard s={d.lastSession} today={d.today} replies={reviewReplies} />}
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

      <h2 className="px-1 pt-3 text-[22px]">Race forecast</h2>
      {d.prediction && (
        <>
          <PredictionCard p={d.prediction} deep><FitnessCard p={d.prediction} inline /></PredictionCard>
          <CascaisCard p={d.prediction} daysToGo={d.races.find((r) => r.name.includes("Cascais"))?.daysToGo ?? null} />
          {d.tuneUps.map((u) => <TuneUpCard key={u.race.date} u={u} goal={d.prediction!.goal} />)}
          <PacesCard p={d.prediction} />
        </>
      )}

      <section className="grid grid-cols-3 gap-2">
        <Stat label="Runs done" value={adherence !== null ? `${adherence}%` : "–"} sub={`${d.adherence.done} of ${d.adherence.due}`}
          tone={adherence === null ? undefined : adherence >= 90 ? "good" : "warn"} />
        <Stat label="Longest run" value={`${d.longest4w} km`} sub="last 4 wks" />
        <Stat label="VO2 max" value={vo2.length ? `${vo2[vo2.length - 1].toFixed(0)}` : "–"}
          sub={vo2.length > 1 ? `${vo2[vo2.length - 1] - vo2[0] >= 0 ? "+" : ""}${(vo2[vo2.length - 1] - vo2[0]).toFixed(1)} in 12 wks` : "Garmin"} />
      </section>

    </div>
  );
}

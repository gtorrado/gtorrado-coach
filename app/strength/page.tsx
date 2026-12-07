import { CoachNotes, Stat, Stats } from "@/components/dash";
import { after } from "next/server";
import { syncStrengthCalendarIfDue, calendarStatus, NO_CALENDAR } from "@/lib/strength-calendar";
import { getStrength } from "@/lib/dash/strength";
import { lastSyncLabel } from "@/lib/dash/updated";
import { StreakChip } from "@/components/game";
import { getGame } from "@/lib/game";
import { shortDate } from "@/lib/weeks";
import { getStrengthPlan } from "@/lib/strength-plan";
import { WeekPicker } from "@/components/strength-week";
import { StrengthPlanner } from "@/components/strength-sheet";
import { getStrengthCoach } from "@/lib/strength-coach";
import { StrengthCoachCards } from "@/components/strength-coach";
import { getLoggedSessions } from "@/lib/strength-log-load";
import { carryForward } from "@/lib/strength-log";
import { muscleStatus, phaseOf, planFromHistory, type Logged } from "@/lib/muscles";
import { getObjective } from "@/lib/strength-objective";
import { ObjectiveCard, MuscleMap } from "@/components/strength-objective";
import { addDays } from "@/lib/dates";
import { UpdatedAt } from "@/components/service-worker";
import { deletedItems, KEY as MEMORY_KEY, mergeMemory, parseStored, swapItems, topReasons } from "@/lib/coach-memory";
import { CoachMemory } from "@/components/coach-memory";
import { getSetting } from "@/lib/settings";

export const dynamic = "force-dynamic";
// Room for the Google Calendar sync that runs after the page is sent.
export const maxDuration = 120;

export default async function Strength() {
  const [d, updated, game, plan, coach, logged] = await Promise.all([getStrength(), lastSyncLabel(), getGame().catch(() => null), getStrengthPlan().catch((e) => { console.error(e); return null; }), getStrengthCoach().catch(() => null), getLoggedSessions().catch((e) => { console.error(e); return []; })]);
  const [objective, cal, memRaw] = await Promise.all([getObjective(), calendarStatus(), getSetting(MEMORY_KEY).catch(() => null)]);
  // A session just logged in Hevy moves its calendar event to the real time when GT opens the app.
  after(() => syncStrengthCalendarIfDue());
  const today = plan?.today ?? d.today;
  const phase = phaseOf(today);
  // Plan from history like a coach: what each muscle has done in the last 7 days (and what's planned before the
  // session), what's still recovering, and any pain GT flagged in the last week.
  const done: Logged[] = logged.map((l) => ({ date: l.session.date, exercises: l.session.exercises.map((e) => ({ name: e.name, sets: e.sets.length })) }));
  const pained = logged.find((l) => l.saved && (l.checkIn.pain === "yes" || l.checkIn.pain === "little") && l.checkIn.painWhere.trim() && l.session.date >= addDays(today, -7));
  const pain = pained ? { where: pained.checkIn.painWhere.trim(), date: pained.session.date } : null;
  const muscles = muscleStatus(done, today, phase);
  if (plan) {
    const ws = Object.values(plan.workouts).sort((a, b) => a.day.date.localeCompare(b.day.date));
    const planned: Logged[] = [];
    for (const w of ws) {
      const st = muscleStatus([...done, ...planned], w.day.date, phase);
      const p = planFromHistory(w.exercises.map((e) => e.name), st, pain);
      w.muscles = st;
      w.why.unshift(...p.lines);
      for (const e of w.exercises) if (p.notes[e.name]) e.coach = p.notes[e.name];
      planned.push({ date: w.day.date, exercises: w.exercises.map((e) => ({ name: e.name, sets: Number(e.target.match(/(\d+)\s*(x|rounds)/)?.[1]) || 2 })) });
    }
  }
  // What GT told the coach after the last session carries into the next workouts.
  const lastSaid = logged.find((l) => l.saved);
  const carry = lastSaid ? carryForward(lastSaid.session.date, lastSaid.checkIn) : null;
  if (plan && carry) for (const w of Object.values(plan.workouts)) if (w.day.date > lastSaid!.session.date) w.why.unshift(carry);
  // v3 step 7: what the coach knows (seeds, swaps from the log, GT's own), and the top reasons that cite it.
  const stored = parseStored(memRaw);
  const auto = swapItems(logged.filter((l) => l.suggestedSwap).map((l) => ({ date: l.session.date, ...l.suggestedSwap! })));
  const memory = mergeMemory(auto, stored);
  if (plan) for (const w of Object.values(plan.workouts)) w.reasons = topReasons(w.why, w.exercises, memory);
  const lift = (k: string) => d.lifts.find((l) => l.key === k)!;
  const top = (k: string) => { const p = lift(k).points; return p.length ? p[p.length - 1] : null; };
  return (
    <div className="space-y-3 pb-6">
      <header>
        <h1 className="large-title">Strength</h1>
        <p className="muted text-sm">2027 London Strength Plan, logged in Hevy</p>
      </header>
      <ObjectiveCard objective={objective} phase={phase} />
      {game && <StreakChip s={game.streaks.find((x) => x.key === "gym")!} />}

      {plan && <StrengthPlanner plan={plan} logged={logged} weekPicker={<WeekPicker calendar={cal.allowed ? (cal.last && !cal.last.ok ? (cal.last.message === NO_CALENDAR ? "create" : "error") : "on") : "connect"} today={plan.today} weeks={plan.weeks.map((w, i) => ({ start: w.start, label: i === 0 ? "This week" : "Next week", modes: Object.fromEntries(w.days.map((x) => [x.date, x.mode])) }))} />} />}

      <MuscleMap muscles={muscles} />

      <CoachMemory items={memory} deleted={deletedItems(auto, stored)} />

      {coach && <StrengthCoachCards c={coach} />}

      <CoachNotes fold="Consistency and what's coming up" date={d.today} items={d.notes} tab="strength" updated={updated} />

      <Stats>
        <Stat label="This week" value={`${d.thisWeek.done} of ${d.thisWeek.planned}`} sub="sessions done"
          tone={d.thisWeek.planned && d.thisWeek.done >= d.thisWeek.planned ? "good" : undefined} />
        <Stat label="Last 4 weeks" value={`${d.last4.done} of ${d.last4.planned}`} sub="sessions done"
          tone={d.last4.planned ? (d.last4.done / d.last4.planned >= 0.85 ? "good" : "warn") : undefined} />
        {["squat", "bench"].map((k) => {
          const t = top(k);
          return <Stat key={k} label={`${lift(k).label} top set`} value={t ? `${t.topKg} kg` : "–"} sub={t ? `× ${t.reps} · ${shortDate(t.date)}` : "no Hevy data yet"} />;
        })}
      </Stats>

      <UpdatedAt at={new Date().toISOString()} />
    </div>
  );
}

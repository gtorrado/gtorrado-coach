import { after } from "next/server";
import Link from "next/link";
import { calendarAlert, syncStrengthCalendarIfDue } from "@/lib/strength-calendar";
import { getDayReviews } from "@/lib/review";
import { getToday } from "@/lib/today";
import { nextAction } from "@/lib/today/next-action";
import { clock } from "@/lib/metrics/defs";
import { range } from "@/lib/nutrition";
import { NextActionCard } from "@/components/today-v2";
import { SupplementChecklist } from "@/components/supplements";
import { UpdatedAt } from "@/components/service-worker";
import { ProposalCard } from "@/components/proposal-card";
import { MealChecks, RecoveryWeekCard, RunCheckInCard, TravelCard, WeighIn } from "@/components/loops";
import { loopCards, mealCheckData, runToCheckIn } from "@/lib/loops/load";
import { dayTiming, reached } from "@/lib/loops/timing";
import { backToTraining, postRaceLines } from "@/lib/loops/recovery-week";
import { openQuestions } from "@/lib/loops/run-checkin";
import { LessonCard, RecallCard } from "@/components/learn";
import { BloodsCard, DrinksRow, RedsCheckCard, RedsRaiseCard } from "@/components/insight";
import { StoryCard } from "@/components/story-card";
import { learnCards } from "@/lib/learn/load";
import { drinksOn, fuellingFlags, getBloods, redsState } from "@/lib/food/load";
import { fuelPlan } from "@/lib/food/gut-plan";
import { caffeine } from "@/lib/food/drinks";
import { bloodsCard, dinnerCarbs, nitrateLine } from "@/lib/food/season-food";
import { storyTime } from "@/lib/story";
import { storyData } from "@/lib/story-load";
import { addDays } from "@/lib/dates";
import { activities } from "@/lib/garmin";
import { getFeatures } from "@/lib/features";
import { getStrengthPlan } from "@/lib/strength-plan";
import { recoveryNums, recoveryVerdict, recoveryWhy, trainingCard, weekStrip } from "@/lib/today/v3";
import { FooterLinks, HeadsUpCard, RecoveryLine, TrainingCardView, WeekStrip } from "@/components/today-v3";
import { headsUpCards } from "@/lib/headsup/load";
import { ChangesCard } from "@/components/tweaks";
import { recentTweaks } from "@/lib/tweaks/load";

export const dynamic = "force-dynamic";
// Room for the Google Calendar sync that runs after the page is sent.
export const maxDuration = 120;

const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
const greeting = (h: number) => (h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");

/** Today (v3): recovery line → heads-up (max 2) → today's training → this week → decisions → supplements → footer links. */
export default async function Today() {
  // The strength plan only needs today's date, so it loads alongside Today's data rather than after it.
  const [t, days, ft, plan] = await Promise.all([getToday(), getDayReviews().catch(() => null), getFeatures(), getStrengthPlan().catch(() => null)]);
  after(() => syncStrengthCalendarIfDue());
  const hour = t.context.hour;
  const nowMin = Number(new Date().toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" })) % 24 * 60 + new Date().getUTCMinutes();
  const race = [...t.races].sort((x, y) => x.daysToGo - y.daysToGo).find((r) => r.daysToGo >= 0) ?? null;
  const weekdayNum = new Date(`${t.date}T12:00:00Z`).getUTCDay();
  const [loops, meals, runCheck, learn, reds, drinks, bloods, story, rules, changes, weekRuns, calAlert] = await Promise.all([
    fuellingFlags(t.date, t.metrics).catch(() => 0).then((ff) => loopCards(t.date, t.findings, t.loops, ff)).catch(() => null),
    ft.mealChecks ? mealCheckData(t.date, nowMin, t.loops.mealChecks).catch(() => null) : Promise.resolve(null),
    ft.runCheckIn ? runToCheckIn(t.date, Object.fromEntries(t.runs.map((r) => [t.date, r.kind]))).catch(() => null) : Promise.resolve(null),
    // Phase 4: today's lesson and recall, the fuelling check, drinks, bloods and Sunday's story.
    learnCards({ date: t.date, hour, planWeek: t.planWeek, todayRun: t.runs[0] ? { kind: t.runs[0].kind, done: t.runs[0].completed } : null,
      tomorrowRunKind: t.tomorrow.runs[0]?.kind ?? null, recoveryWeek: t.context.recoveryWeek, raceInDays: race && race.daysToGo <= 7 ? race.daysToGo : null }, t.metrics).catch(() => null),
    redsState(t.date, t.metrics).catch(() => null),
    ft.drinks ? drinksOn(t.date).catch(() => ({ coffee: 0, alcohol: 0 })) : Promise.resolve({ coffee: 0, alcohol: 0 }),
    getBloods().then((b) => bloodsCard(b, t.date)).catch(() => null),
    ft.story && storyTime(weekdayNum, hour) ? storyData(t.date, t.metrics).catch(() => null) : Promise.resolve(null),
    // Heads-up slot: the rules table (lib/headsup/rules.ts); merged with recovery, travel, RED-S and bloods below.
    headsUpCards(t.date, hour, plan).catch(() => []), ft.changesCard ? recentTweaks().catch(() => []) : Promise.resolve([]),
    // This week's runs so far, so the strip can tick off Monday's run on Tuesday.
    activities(plan?.weeks[0]?.start ?? t.date, t.date, "running", 30).catch(() => []),
    // Safety net: a done session still not on the calendar an hour later shows here, with the reason.
    calendarAlert(t.date).catch(() => null),
  ]);
  // Phase 3 timing: wake, bedtime and wind-down from GT's data (cards only, no pushes).
  const tomorrowTrip = loops?.travel.find((p) => p.trip.date === t.tomorrow.date && p.trip.departMin != null);
  const timing = dayTiming({
    date: t.date, wake: t.metrics.wake, sleepH: t.metrics.targets.sleepH, fallAsleepMin: t.metrics.targets.fallAsleepMin,
    runToday: t.runs.length > 0, departTomorrowMin: tomorrowTrip?.trip.departMin ?? null, overrides: t.loops.timing,
  });
  const rec = loops?.recovery;
  const recCard = rec?.kind === "recovery-week" && rec.lastDay
    ? { eyebrow: "Recovery week · last day", ...backToTraining(t.tomorrow.runs.map((r) => ({ date: t.tomorrow.date, title: r.title })), t.findings.filter((x) => x.severity !== "info").map((x) => x.text)) }
    : rec?.kind === "recovery-week" ? { eyebrow: "Recovery week", title: "Sleep, HRV and resting HR back to normal", lines: ["No prescribed strength: optional 15-20 min of mobility or bodyweight core.", "Activities like skiing count in your load, with no targets. Protein stays at 4 servings."] }
      : rec?.kind === "post-race" ? { eyebrow: "Race recovery", title: `${rec.day === 1 ? "The day after" : "Two days after"} ${rec.race}`, lines: postRaceLines(rec.race, rec.day) } : null;
  // The run's check-in shows until it's answered (yesterday's only if nothing was answered at all).
  const showRunCheck = runCheck && (runCheck.checkIn ? runCheck.run.date === t.date && openQuestions(runCheck.checkIn).length > 0 : true);
  const run = t.runs[0] ?? null;
  const gymDone = t.todaysActivities.some((a) => (a.type ?? "").includes("strength"));
  const verdict = days?.today.workouts.find((w) => w.review && /running/i.test(w.type))?.review?.headline ?? null;
  // N6 gel plan (today's long run, or tomorrow's in the evening), N8 caffeine, N9 nitrate, N10 carb timing.
  const longRun = run?.kind === "long" && !run.completed ? run : hour >= 17 ? t.tomorrow.runs.find((r) => r.kind === "long") ?? null : null;
  const fp = longRun?.distanceKm ? fuelPlan(Math.round(longRun.distanceKm * 5.6), t.planWeek) : null;
  const caf = caffeine(t.metrics.weight.forTargets, timing.bedtimeMin);
  const a = nextAction({
    hour, recoveryWeek: t.context.recoveryWeek,
    run: run ? { title: run.title, kind: run.kind, summary: run.summary, km: run.distanceKm, done: run.completed } : null,
    gym: t.strength[0] ? { title: t.strength[0].title, done: gymDone } : null,
    tomorrowRun: t.tomorrow.runs[0] ?? null, tomorrowGym: t.tomorrow.gym,
    dayLabel: t.nutrition.label, carbs: range(t.nutrition.carbsG),
    bedtime: ft.windDown && timing.bedtimeMin != null ? clock(timing.bedtimeMin) : null, runVerdict: verdict,
    windDownNow: ft.windDown && reached(nowMin, timing.windDownMin) && !reached(nowMin, timing.bedtimeMin), timingNote: ft.windDown ? timing.note : null,
    fuelLine: fp ? `Gels: ${fp.count} × ${fp.product.name} at ${fp.times.join(", ")} min (${fp.gph} g an hour).` : null,
    caffeineLine: `Caffeine: one strong coffee (about ${caf.mg} mg) 45-60 min before.`,
    nitrateLine: nitrateLine({ raceInDays: race?.daysToGo ?? null, raceName: race?.short ?? null, raceKm: race?.distanceKm ?? null, planWeek: t.planWeek, longRunToday: run?.kind === "long" }),
    dinnerCarbs: dinnerCarbs(t.nutrition.type, t.tomorrow.runs.map((r) => r.kind)),
  });
  // ---------- v3: the 10-second screen ----------
  const nums = recoveryNums(t.metrics);
  const verdictV3 = recoveryVerdict(nums, t.flags);
  const todayPlan = plan?.preview.find((d) => d.date === t.date) ?? null;
  const gymTitle = todayPlan?.title ?? t.strength[0]?.title ?? null;
  const card = trainingCard({
    hour, week: t.planWeek, recoveryWeek: t.context.recoveryWeek,
    run: run ? { title: run.title, kind: run.kind, summary: run.summary, km: run.distanceKm, done: run.completed, easyPaceLimit: run.easyPaceLimit } : null,
    gym: gymTitle ? { title: gymTitle, done: gymDone || Boolean(todayPlan?.done), why: todayPlan?.why ?? null } : null,
    tomorrowRun: t.tomorrow.runs[0] ? { title: t.tomorrow.runs[0].title, kind: t.tomorrow.runs[0].kind, km: t.tomorrow.runs[0].distanceKm } : null,
  });
  const ranOn = new Set(weekRuns.map((a) => (a.start_local ?? "").slice(0, 10)));
  const stripDays = plan?.weeks[0]?.days ?? plan?.preview ?? [];
  const strip = weekStrip(t.date, stripDays.map((d) => ({ date: d.date, run: d.run, gym: d.title ?? d.done, gymDone: Boolean(d.done),
    runDone: d.date === t.date ? Boolean(run?.completed) : d.date < t.date && ranOn.has(d.date) })), t.trips, stripDays[0]?.date ?? t.date);
  // Heads-up slot: the rules table (lib/headsup/rules.ts) plus recovery, travel, RED-S and bloods. At most 2, most important first.
  const slot: { p: number; node: React.ReactNode }[] = [
    ...(recCard ? [{ p: 0, node: <RecoveryWeekCard key="rec" {...recCard} /> }] : []),
    ...(loops ? loops.travel.filter((p) => p.trip.date <= addDays(t.date, 1)).map((p) => ({ p: 1, node: <TravelCard key={p.trip.key} plan={p} proposal={p.proposal} /> })) : []),
    ...(reds?.last?.verdict.raise && reds.last.date >= addDays(t.date, -7) ? [{ p: 1, node: <RedsRaiseCard key="reds" text={reds.last.verdict.text} flags={reds.last.flags} doctor={reds.last.verdict.doctor} /> }] : []),
    ...(bloods ? [{ p: 3, node: <BloodsCard key="bloods" {...bloods} /> }] : []),
    // The bloods card above has Done and Change date, so the rule's own bloods card isn't needed with it.
    ...(calAlert ? [{ p: 0, node: <HeadsUpCard key={calAlert.id} h={{ ...calAlert, proposal: null }} /> }] : []),
    ...rules.filter((h) => !(bloods && h.id === "bloods")).map((h) => ({ p: h.priority, node: <HeadsUpCard key={h.id} h={h} /> })),
  ];
  const heads = slot.sort((x, y) => x.p - y.p).slice(0, 2).map((x) => x.node);
  return (
    <div className="space-y-3 pb-6">
      <header className="flex items-center justify-between">
        <div>
          <p className="eyebrow">{fmtDate(t.date)} · Week {t.planWeek} of 26</p>
          <h1 className="greeting mt-0.5 !text-[26px]">{greeting(hour)}, GT</h1>
        </div>
        <Link href="/settings" aria-label="Settings" className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--card)] muted">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
          </svg>
        </Link>
      </header>

      <RecoveryLine v={verdictV3} nums={nums} why={recoveryWhy(nums, t.flags, verdictV3)} />
      {heads}
      <TrainingCardView c={card} verdict={verdict} />
      {ft.changesCard && <ChangesCard tweaks={changes} />}
      <WeekStrip days={strip} />
      <div id="decisions" className="scroll-mt-4 space-y-3">{loops?.proposals.map((p) => <section key={p.id} className="card"><ProposalCard p={p} bare /></section>)}</div>
      <section className="card !py-3"><SupplementChecklist date={t.date} taken={days?.today.supplements ?? []} /></section>
      <FooterLinks date={t.date} />

      {/* v2 features switched back on in Settings → Hidden features. */}
      {story && <StoryCard s={story} />}
      {ft.recall && learn?.recall && <RecallCard l={learn.recall} />}
      {showRunCheck && runCheck && <RunCheckInCard run={runCheck.run} initial={runCheck.checkIn} />}
      {meals && meals.checks.length > 0 && <MealChecks date={t.date} checks={meals.checks} recap={meals.recap} adherence={meals.adherence} />}
      {ft.redsQuiz && reds?.due && hour >= 8 && !t.context.recoveryWeek && <RedsCheckCard />}
      {ft.todayLesson && learn?.lesson && <LessonCard l={learn.lesson} />}
      {ft.windDown && <NextActionCard a={a} />}
      {ft.weighIn && t.metrics.weight.stale && hour >= 11 && <WeighIn date={t.date} prompt={t.metrics.weight.latest ? `Last weighed ${t.metrics.weight.daysSince} days ago (${t.metrics.weight.latest.kg} kg). Weigh in at the gym?` : "No weight yet. Add your next gym weigh-in?"} />}
      {ft.drinks && <section className="card !py-3"><DrinksRow coffee={drinks.coffee} alcohol={drinks.alcohol} cutoff={clock(caf.cutoffMin)} /></section>}

      <UpdatedAt at={new Date().toISOString()}
        extra={`Garmin synced ${t.garminSyncedAt ? new Date(t.garminSyncedAt).toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" }) : "never"}`} />
    </div>
  );
}

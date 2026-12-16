import { notFound } from "next/navigation";
import { StrengthPlanner } from "@/components/strength-sheet";
import { CoachMemory } from "@/components/coach-memory";
import { RaceFuelCard, RunFuelCard, SweatCard } from "@/components/fuel-cards";
import { racePlans, runFuel } from "@/lib/fuel/plan";
import { applyChange, deletedItems, EMPTY, mergeMemory, swapItems, topReasons } from "@/lib/coach-memory";
import { NoteComposer } from "@/components/note-composer";
import { DayPlanCard } from "@/components/meals";
import { HevyNames } from "@/components/hevy-names";
import { NextActionCard, RecoveryRow, TomorrowStrip } from "@/components/today-v2";
import { demoDayPlan, demoLoggedView, demoRecoveryMetrics, demoStrengthPlan, demoSwapNote } from "@/lib/demo/strength";
import { nextAction } from "@/lib/today/next-action";
import { MealChecks, RecoveryWeekCard, RunCheckInCard, TravelCard, WeighIn } from "@/components/loops";
import { ProposalCard } from "@/components/proposal-card";
import { LoopSettingsForm } from "@/components/loop-settings";
import { demoBackToTraining, demoCarbProposal, demoMealChecks, demoSwapProposal, demoTravel } from "@/lib/demo/loops";
import { LessonCard, LessonList, RecallCard } from "@/components/learn";
import { BloodsCard, DrinksRow, RedsCheckCard } from "@/components/insight";
import { StoryCard } from "@/components/story-card";
import { ForecastChart, IntensityBar } from "@/components/forecast-chart";
import { FoodInsights } from "@/components/food-insights";
import { SeasonTimeline } from "@/components/season-timeline";
import { RunReview } from "@/components/run-review";
import { ShoesCard } from "@/components/shoes";
import { demoShoeBook } from "@/lib/demo/shoes";
import { HiddenFeatures } from "@/components/hidden-features";
import { DEFAULT_FEATURES, FEATURES } from "@/lib/features";
import { DoneSheetPreview } from "@/components/done-sheet-preview";
import { BriefingSwitch } from "@/components/briefing-switch";
import { FooterLinks, HeadsUpCard, RecoveryLine, TrainingCardView, WeekStrip } from "@/components/today-v3";
import { headsUps, type HeadsUpCtx } from "@/lib/headsup/rules";
import { ChangesCard, SwapExercise } from "@/components/tweaks";
import { PacesInline, RaceForecastCard } from "@/components/race-forecast";
import { demoPrediction } from "@/lib/demo/fixtures";
import { tuneUp } from "@/lib/races";
import { trainingPaces } from "@/lib/predict";
import { LESSONS, render } from "@/lib/learn/lessons";
import { thisWeek, whereUsed } from "@/lib/learn/where";
import { LearnLibrary } from "@/components/learn";
import { recoveryNums, recoveryVerdict, recoveryWhy, trainingCard, weekStrip } from "@/lib/today/v3";
import { briefingPush } from "@/lib/notify";
import { SupplementChecklist } from "@/components/supplements";
import { DEFAULT_TARGETS } from "@/lib/targets";
import { bloodsCard, DEFAULT_BLOODS } from "@/lib/food/season-food";
import { demoFood, demoForecast, demoLesson, demoLessonGroups, demoRecall, demoReview, demoStory } from "@/lib/demo/insight";

export const dynamic = "force-dynamic";

/** Fixture data for previews and screenshots. Off unless DEMO_MODE=1, so production never shows it. */
export default function Demo() {
  if (process.env.DEMO_MODE !== "1") notFound();
  const plan = demoStrengthPlan();
  const logged = demoLoggedView();
  const base = {
    run: { title: "Over and Unders 2km", kind: "tempo", summary: "2 km warm-up, 4 × 2 km over/unders around 3:55/km, 2 km cool-down", km: 12, done: false },
    gym: { title: "Full Body", done: false }, tomorrowRun: { title: "12km Easy Run", kind: "easy" }, tomorrowGym: null,
    dayLabel: "Quality day", carbs: "480-560", bedtime: "22:40", runVerdict: "Even splits, the last over the fastest.", recoveryWeek: false,
  };
  return (
    <div className="space-y-3 pb-6">
      <header>
        <h1 className="large-title">Demo</h1>
        <p className="muted text-sm">Fixture data: GT&apos;s logs to 30 Nov, Wed 2 Dec</p>
      </header>
      <div id="shoes-demo" className="space-y-3">
        {(() => {
          const book = demoShoeBook();
          const cards = book.alerts.map((x) => ({ id: x.id, area: (x.id.includes("race") || x.id.includes("marathon") ? "race" : "training") as "race" | "training", priority: x.priority, title: x.title, why: x.why, action: { label: "Shoes", href: "/running?open=shoes#shoes" }, proposal: null }));
          return (<>
            <div id="shoes-headsups" className="space-y-3">{cards.map((h) => <HeadsUpCard key={h.id} h={h} />)}</div>
            <div id="shoes-review"><section className="card space-y-3"><div className="flex items-baseline justify-between"><h2>Last session</h2><span className="muted text-xs">Today</span></div>
              <div className="font-semibold">W8 Wed Tempo - Tempo 7km</div>
              <RunReview r={demoReview()} stats="11.3 km · 4:39/km · HR 163 · RPE 7" shoe={{ tag: book.tags[3], options: book.options }} /></section></div>
            <div id="shoes-review-easy"><section className="card space-y-3"><div className="flex items-baseline justify-between"><h2>Last session</h2><span className="muted text-xs">Tue</span></div>
              <div className="font-semibold">W8 Tue Easy Run #3</div>
              <RunReview r={demoReview()} stats="11.6 km · 5:57/km · HR 135" shoe={{ tag: book.tags[2], options: book.options }} /></section></div>
            <div id="shoes-card"><ShoesCard b={book} open /></div>
          </>);
        })()}
      </div>
      <div id="v3-today" className="space-y-3">
        {(() => {
          const m = demoRecoveryMetrics();
          const nums = recoveryNums(m), v = recoveryVerdict(nums, []);
          const strip = weekStrip("2026-12-08", [
            { date: "2026-12-07", run: { title: "W7 Mon Intervals - K200s", kind: "intervals" }, gym: "Lower", runDone: true, gymDone: true },
            { date: "2026-12-08", run: { title: "12km Easy Run", kind: "easy" }, gym: "Upper + Core", runDone: true },
            { date: "2026-12-09", run: { title: "8km Easy Run", kind: "easy" }, gym: null },
            { date: "2026-12-10", run: { title: "Tempo 5km", kind: "tempo" }, gym: "Full Body" },
            { date: "2026-12-11", run: { title: "10km Easy Run", kind: "easy" }, gym: null },
            { date: "2026-12-12", run: { title: "25km Long Run", kind: "long" }, gym: null },
          ], [], "2026-12-07");
          const card = trainingCard({ hour: 6, week: 7, recoveryWeek: false, tomorrowRun: null, gym: null,
            run: { title: "W7 Mon Intervals - K200s", kind: "intervals", summary: "2 km warm-up, 12 × 200 m at 3:20-3:30/km with 200 m jog, 2 km cool-down", km: 12, done: false, easyPaceLimit: null } });
          const long = trainingCard({ hour: 6, week: 7, recoveryWeek: false, tomorrowRun: null, gym: { title: "Lower", done: false, why: "Legs on a hard run day, 48 h before Friday's long run." },
            run: { title: "W7 Fri Long Run - 25km", kind: "long", summary: "25 km at 5:05-5:20/km, conversational", km: 25, done: false, easyPaceLimit: null } });
          return (<>
            <header><p className="eyebrow">Monday 7 Dec · Week 7 of 26</p><h1 className="greeting mt-0.5 !text-[26px]">Good morning, GT</h1></header>
            <RecoveryLine v={v} nums={nums} why={recoveryWhy(nums, [], v)} />
            <TrainingCardView c={card} verdict={null} />
            <WeekStrip days={strip} />
            <section className="card !py-3"><SupplementChecklist date="2026-12-07" taken={["creatine"]} /></section>
            <FooterLinks date="2026-12-07" />
            <div id="v3-long"><TrainingCardView c={long} verdict={null} /></div>
          </>);
        })()}
      </div>
      <div id="v3-step8" className="space-y-3">
        {(() => {
          // Step 8: Fuel. Run fuel, race plans and the sweat calculator.
          const runs = [
            { date: "2026-12-07", kind: "intervals", title: "W7 Mon Intervals - K200s", distanceKm: 12 },
            { date: "2026-12-08", kind: "easy", title: "12km Easy Run", distanceKm: 12 },
            { date: "2026-12-11", kind: "long", title: "W7 Fri Long Run - 25km", distanceKm: 25 },
          ];
          return (<>
            <header><h1 className="large-title">Fuel</h1><p className="muted text-sm">Run fuel and race plans · no nuts</p></header>
            <RunFuelCard today="2026-12-07" items={runFuel("2026-12-07", runs, () => 7)} />
            {racePlans(75.3, 1.0, 10200).map((r) => <RaceFuelCard key={r.key} r={r} today="2026-12-07" />)}
            <SweatCard sweat={{ date: "2026-12-05", rateLph: 1.0, tempC: 7 }} runs={[]} weightKg={75.3} longMin={133} goal={10200} />
          </>);
        })()}
      </div>
      <div id="v3-step7" className="space-y-3">
        {(() => {
          // Step 7: top reasons citing coach memory, the swap line in Done recently, and the memory card.
          const auto = swapItems(logged.suggestedSwap ? [{ date: logged.session.date, ...logged.suggestedSwap }] : []);
          let st = applyChange(EMPTY, { action: "edit", id: "length", text: "Sessions are 45 minutes by default, 60 on Saturdays. Short days drop arms and accessories first." });
          st = applyChange(st, { action: "add", text: "Shoulder feels tight on overhead pressing: keep presses at or below shoulder height for now.", today: "2026-12-05" });
          st = applyChange(st, { action: "delete", id: "easy-weeks" });
          const memory = mergeMemory(auto, st);
          const p7 = demoStrengthPlan();
          for (const w of Object.values(p7.workouts)) {
            w.why = [...w.why, "Legs today: Friday's 25 km long run is 72 hours away, so the hard leg work fits here.", "Ankle primer first, as always: two sprains this autumn."];
            w.reasons = topReasons(w.why, w.exercises, memory);
          }
          return (<>
            <StrengthPlanner plan={p7} weekPicker={null} logged={[logged]} />
            <CoachMemory items={memory} deleted={deletedItems(auto, st)} />
          </>);
        })()}
      </div>
      <div id="v3-step6" className="space-y-3">
        {(() => {
          const p = { ...demoPrediction(), paces: trainingPaces(55.7), endMid: 10440, end: [10260, 10620] as [number, number],
            checkpoint: { name: "Cascais Half", date: "2027-02-07", target: 4830, result: null, now: 4980, onDay: [4840, 4930] as [number, number], onDayMid: 4885 } };
          const ss = tuneUp(p, { name: "São Silvestre de Lisboa", short: "São Silvestre", date: "2026-12-26", distanceKm: 10, daysToGo: 19, priority: "B", target: { paceLo: 240, paceHi: 245, timeLo: 2400, timeHi: 2450 } }, 20);
          const sessions = [{ date: "2026-12-07", title: "W7 Mon Intervals - K200s", kind: "intervals" }, { date: "2026-12-08", title: "W7 Tue Easy Run", kind: "easy" },
            { date: "2026-12-09", title: "W7 Wed Intervals - 800m Repeats", kind: "intervals" }, { date: "2026-12-12", title: "W7 Sat Long Run - 25km", kind: "long" }];
          const slots = { easyCeil: 150, lthr: 177, mpPace: "4:01", goal: "2:50", gutTarget: 60, caffeineMg: 200, sleepH: 7.5, weightKg: 70, carbLoad: "560-700 g" };
          const item = (l: (typeof LESSONS)[number]) => ({ ...render(l, slots), where: whereUsed(l, sessions, "2026-12-08") });
          return (<>
            <div id="v3-review"><section className="card space-y-3"><div className="flex items-baseline justify-between"><h2>Last session</h2><span className="muted text-xs">Sun</span></div>
              <div className="font-semibold">Long Run 23km</div>
              <RunReview r={demoReview()} stats="23.1 km · 5:43/km · HR 140 · RPE 4/10 · Felt strong" /></section></div>
            <div id="v3-forecast"><RaceForecastCard p={p} tuneUps={[ss]} londonDays={139} cascaisDays={62}><PacesInline p={p} /></RaceForecastCard></div>
            <div id="v3-learn"><LearnLibrary week={{ name: "Week 7: base", weeks: `${thisWeek(LESSONS, 7).length} lessons`, lessons: thisWeek(LESSONS, 7).map(item) }} topics={[]} /></div>
          </>);
        })()}
      </div>
      <div id="v3-step5" className="space-y-3">
        {(() => {
          const at = new Date().toISOString();
          return (<>
            <div id="v3-changes">
              <ChangesCard tweaks={[
                { id: 1, date: "2026-12-07", kind: "gym-week", title: "Strength week of 7 Dec changed", lines: ["Upper + Core moves from Wednesday to Tuesday."], status: "active", createdAt: at, undo: true },
                { id: 2, date: "2026-12-08", kind: "gym-swap", title: "Swapped: Back squat → Hack squat", lines: ["Keeps the point: same heavy bilateral pattern, easier to set up.", "Back squat stays in the plan for next time."], status: "active", createdAt: at, undo: true },
              ]} />
            </div>
            <section id="v3-swap" className="card">
              <div className="eyebrow !text-[11px]">Gym view · Lower</div>
              <div className="mt-1 text-[22px] font-semibold leading-tight">Squat (Barbell)</div>
              <div className="text-accent mt-0.5 text-[26px] font-semibold leading-tight tabular-nums">4 × 5 · 82.5 kg</div>
              <SwapExercise date="2026-12-08" exercise="Back squat" />
            </section>
          </>);
        })()}
      </div>
      <div id="v3-step4" className="space-y-3">
        {(() => {
          // Wed 9 Dec, 18:30: Lower tonight, Friday's long run has marathon-pace blocks; two short nights; dinner out.
          const run = (p: Partial<HeadsUpCtx["runs"][number]>) => ({ date: "2026-12-09", title: "W7 Easy Run", kind: "easy", km: 10, easyPaceLimit: "4:55", paceWork: false, done: false, avgPace: null, repsFast: 0, repsTotal: 0, backpack: false, ...p });
          const ctx: HeadsUpCtx = {
            date: "2026-12-09", hour: 18,
            runs: [run({ date: "2026-12-07", title: "W7 Mon Intervals - K200s", kind: "intervals", done: true, repsFast: 9, repsTotal: 12 }),
              run({ date: "2026-12-08", title: "W7 Tue Easy Run", done: true, avgPace: "4:41" }), run({ date: "2026-12-09", title: "W7 Wed Easy Run", done: true, avgPace: "4:44" }),
              run({ date: "2026-12-10", title: "W7 Thu Tempo - Over and Unders", kind: "tempo", km: 12 }),
              run({ date: "2026-12-11", title: "W7 Fri Long Run - 25km with MP blocks", kind: "long", km: 25, paceWork: true })],
            garminRuns: [{ date: "2026-12-07", km: 12 }, { date: "2026-12-08", km: 10 }, { date: "2026-12-09", km: 10 }],
            gym: [{ date: "2026-12-09", title: "Lower", legs: true, heavy: true, done: false }],
            todayGym: { capped: ["Hip thrust"], shortAt30: null }, primerLog: [{ date: "2026-12-04", primer: false }, { date: "2026-12-02", primer: false }],
            sleepH: [5.4, 5.7], events: [{ date: "2026-12-09", title: "Dinner at Ana's", startMin: 20 * 60 }], races: [], shoes: [], bloodsDue: "2026-12-14", weightTrend: { pctPerWeek: -0.7 },
          };
          const all = headsUps(ctx).map((h) => ({ ...h, proposal: h.action?.proposal ? { id: 902, type: h.action.proposal.type, date: "2026-12-09", dedupeKey: `demo:${h.id}`, title: `${h.action.proposal.from} → ${h.action.proposal.to}`, body: h.title, payload: { from: h.action.proposal.from, to: h.action.proposal.to, target: h.action.proposal.to }, status: "pending", runnaDone: false } : null }));
          const m = demoRecoveryMetrics();
          const nums = recoveryNums(m), v = recoveryVerdict(nums, []);
          const card = trainingCard({ hour: 18, week: 7, recoveryWeek: false, run: null, gym: { title: "Lower", done: false, why: "Legs on an easy day, 48 h before Friday's long run." },
            tomorrowRun: { title: "W7 Thu Tempo - Over and Unders", kind: "tempo", km: 12 } });
          return (<>
            <div id="v3-h-today" className="space-y-3">
              <header><p className="eyebrow">Wednesday 9 Dec · Week 7 of 26</p><h1 className="greeting mt-0.5 !text-[26px]">Good evening, GT</h1></header>
              <RecoveryLine v={v} nums={nums} why={recoveryWhy(nums, [], v)} />
              {all.slice(0, 2).map((h) => <HeadsUpCard key={h.id} h={h} />)}
              <TrainingCardView c={card} verdict={null} />
            </div>
            <div id="v3-h-all" className="space-y-3">
              <p className="eyebrow">Every card that fired, in order (Today shows the first 2)</p>
              {all.map((h) => <HeadsUpCard key={h.id} h={h} />)}
            </div>
          </>);
        })()}
      </div>
      <div id="v3-step2" className="space-y-3">
        <section className="card space-y-2" id="v3-notify">
          <h2 className="font-semibold">Notifications</h2>
          <p className="text-sm">Notifications are on.</p>
          <BriefingSwitch initial wake="06:05" />
          <p className="muted text-xs">Besides the briefing, Claudio only pushes when you need to choose (a readiness swap, a clash, a niggle, race week): at most one a day, unless it&apos;s about pain or a race.</p>
          <p className="muted text-xs">Today: briefing at 06:16</p>
        </section>
        <section className="card space-y-3" id="v3-pushes">
          <div className="eyebrow">What the pushes look like</div>
          {[{ when: "06:16", ...briefingPush("Recovered: go for it, controlled.\nHRV and resting HR are normal.\nToday: W7 Mon Intervals - K200s. Quality day: 480-560 g carbs.") },
            { when: "18:40", title: "800m Repeats → 10 km easy", body: "HRV has been low for 3 days. Tap to accept, tweak or decline." }].map((p) => (
            <div key={p.when} className="rounded-2xl bg-[var(--card)] p-3 shadow-sm">
              <div className="flex items-center justify-between text-xs"><span className="flex items-center gap-1.5 font-semibold"><img src="/icons/claudio-192.png" alt="" className="h-4 w-4 rounded" />{p.title}</span><span className="muted">{p.when}</span></div>
              <p className="mt-1 whitespace-pre-line text-sm">{p.body}</p>
            </div>
          ))}
        </section>
      </div>
      <div id="v3-step1" className="space-y-3">
        <section className="card space-y-2">
          <div className="flex items-baseline justify-between"><h2>Last session</h2><span className="muted text-xs">Today · 07:33</span></div>
          <div className="font-semibold">12km Easy Run</div>
          <RunReview r={{ ...demoReview(), verdict: "An easy commute run, with a backpack on." }} stats="12.0 km · 5:57/km · HR 134 · RPE 2/10 · Felt normal" backpack={{ id: 1, date: "2026-12-03", on: true }} />
        </section>
        <section className="card space-y-2">
          <div className="flex items-baseline justify-between"><h2>Last session</h2><span className="muted text-xs">Yesterday · 08:04</span></div>
          <div className="font-semibold">800m Repeats</div>
          <RunReview r={demoReview()} stats="12.5 km · 5:07/km · HR 157" />
        </section>
        <section className="card space-y-2" id="v3-hidden">
          <h2 className="font-semibold">Hidden features</h2>
          <p className="muted text-xs">Claudio v3 asks you almost nothing. These v2 features are switched off, not deleted: turn one on to bring it back.</p>
          <HiddenFeatures items={FEATURES.map((f) => ({ key: f.key, label: f.label, where: f.where }))} initial={DEFAULT_FEATURES} />
        </section>
        <DoneSheetPreview v={logged} />
      </div>
      <div id="today" className="space-y-3">
        <NextActionCard a={nextAction({ ...base, hour: 6 })} />
        <RecoveryRow m={demoRecoveryMetrics()} briefing={"Sleep is a little under target this week and HRV is below normal for 2 days.\nKeep today's tempo controlled and be in bed by 22:40."} />
        <TomorrowStrip t={{ date: "2026-12-03", runs: [{ title: "12km Easy Run", kind: "easy", distanceKm: 12 }], gym: null, dayLabel: "Easy day", carbs: [380, 440] }} />
      </div>
      <div id="today-evening"><NextActionCard a={nextAction({ ...base, hour: 20, run: { ...base.run, done: true }, gym: { title: "Full Body", done: true } })} /></div>
      <div id="p3-today" className="space-y-3">
        <section className="card"><ProposalCard p={demoSwapProposal()} bare /></section>
        <RunCheckInCard run={{ activityId: 1, date: "2026-12-02", title: "800m Repeats", kind: "intervals", minutes: 62, km: 11.2, suggestedShoe: "Endorphin Speed 5" }}
          initial={{ rpe: 8, legs: "ok", fuel: "drink", fuelG: 25, gut: null, shoe: "Endorphin Speed 5", backpack: false, niggle: null, niggleWhere: "", changesGait: null }} />
        <MealChecks date="2026-12-02" {...demoMealChecks()} />
      </div>
      <div id="p3-travel" className="space-y-3">
        {(() => { const t = demoTravel(); return (<>
          <TravelCard plan={t.paris} proposal={null} />
          <TravelCard plan={t.clash} proposal={t.proposal} />
          <TravelCard plan={t.ask} proposal={null} />
        </>); })()}
      </div>
      <div id="p3-recovery" className="space-y-3">
        <RecoveryWeekCard eyebrow="Recovery week" title="Sleep, HRV and resting HR back to normal" lines={["No prescribed strength: optional 15-20 min of mobility or bodyweight core.", "Activities like skiing count in your load, with no targets. Protein stays at 4 servings."]} />
        <RecoveryWeekCard eyebrow="Recovery week · last day" {...demoBackToTraining()} />
        <NextActionCard a={nextAction({ ...base, hour: 21, run: { ...base.run, done: true }, gym: null, tomorrowRun: { title: "800m Repeats", kind: "intervals" }, windDownNow: true })} />
        <section className="card"><ProposalCard p={demoCarbProposal()} bare /></section>
        <WeighIn date="2026-12-02" prompt="Last weighed 19 days ago (75.3 kg). Weigh in at the gym?" />
      </div>
      <div id="p4-today" className="space-y-3">
        <NextActionCard a={nextAction({ ...base, hour: 19, run: null, gym: null, dayLabel: "Easy day", carbs: "380-400", tomorrowRun: { title: "23km Long Run", kind: "long" }, fuelLine: "Gels: 3 × SiS Beta Fuel gel at 20, 67, 114 min (60 g an hour)." })} />
        <RecallCard l={demoRecall()} />
        <LessonCard l={demoLesson()} />
        <BloodsCard {...bloodsCard(DEFAULT_BLOODS, "2026-12-09")!} />
        <section className="card !py-3 space-y-3">
          <SupplementChecklist date="2026-12-02" taken={["creatine"]} />
          <DrinksRow coffee={2} alcohol={0} cutoff="14:00" />
        </section>
      </div>
      <div id="p4-reds"><RedsCheckCard /></div>
      <div id="p4-story"><StoryCard s={demoStory()} /></div>
      <div id="p4-running" className="space-y-3">
        <section className="card"><RunReview r={demoReview()} stats="23.1 km · 5:43/km · HR 140" /></section>
        <section className="card"><ForecastChart points={demoForecast()} tiers={DEFAULT_TARGETS.marathon} nowWeek={6} /></section>
        <section className="card space-y-3"><IntensityBar easy={262} moderate={31} hard={24} band={DEFAULT_TARGETS.easyShare} /></section>
      </div>
      <div id="p4-food" className="space-y-3"><FoodInsights {...demoFood()} open /></div>
      <div id="p4-learn" className="space-y-3">
        <LessonList groups={demoLessonGroups()} />
        <SeasonTimeline today="2026-12-02" />
      </div>
      <section className="card space-y-3" id="p3-settings">
        <h2 className="font-semibold">Daily rhythm</h2>
        <LoopSettingsForm s={{ recoveryWeeks: [], timing: {}, mealChecks: "each-meal", shoeStartKm: { "Novablast 6": 420, "Endorphin Azura": 610 } }}
          mondays={["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"]} runnaRecovery={["2026-12-28"]}
          derived={{ weekdayWake: 6 * 60 + 5, weekendWake: 7 * 60 + 40, bedtime: 22 * 60 + 15 }}
          shoeKm={[{ name: "Endorphin Speed 5", km: 214, note: null }, { name: "Novablast 6", km: 655, note: "Novablast 6: 655 km, nearing its 700-900 km range. Order the next pair." }, { name: "Endorphin Azura", km: 702, note: null }, { name: "Adios Pro 4", km: 0, note: null }]} />
      </section>
      <StrengthPlanner plan={plan} weekPicker={null} logged={[logged]} />
      <section className="card space-y-2" id="notes">
        <div className="eyebrow">Mon 30 Nov · Lower · notes</div>
        <NoteComposer date="2026-11-30" sessionRef="strength:2026-11-30" planned={["Back squat", "Step-ups", "Seated calf raise", "Copenhagen plank"]}
          done={["Single Leg Press (Machine)", "Step Up (Dumbbell)", "Seated Calf Raise"]} suggestedSwap={{ planned: "Back squat", done: "Single Leg Press (Machine)" }} initial={[demoSwapNote()]} />
      </section>
      <section className="card space-y-2" id="hevy-names">
        <h2 className="font-semibold">Hevy names for your plan</h2>
        <HevyNames rows={Object.entries(plan.hevy).filter(([k]) => !/warm-?up/i.test(k)).slice(0, 8).map(([plan, hevy]) => ({ plan, hevy }))} templates={[]} />
      </section>
      <div id="food"><DayPlanCard /></div>
      <script id="demo-day-plan" type="application/json" dangerouslySetInnerHTML={{ __html: JSON.stringify(demoDayPlan()) }} />
    </div>
  );
}

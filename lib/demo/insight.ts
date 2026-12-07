/** Phase 4 fixtures for /demo (DEMO_MODE=1 only). Week 6, Wed 2 Dec. */
import { LESSONS, render, type LessonSlots } from "../learn/lessons";
import { status, type Progress } from "../learn/trigger";
import { BLOCKS } from "../learn/lessons";
import { fuelPlan } from "../food/gut-plan";
import { weeklyStory } from "../story";
import { executionLesson } from "../coach/rules/execution";

export const DEMO_SLOTS: LessonSlots = { easyCeil: 150, lthr: 177, mpPace: "4:01", goal: "sub-2:50", gutTarget: 60, caffeineMg: 225, sleepH: 7.5, weightKg: 75.3, carbLoad: "600-750" };
const lesson = (id: string) => render(LESSONS.find((l) => l.id === id)!, DEMO_SLOTS);

export const demoLesson = () => lesson("easy-backpack");
export const demoRecall = () => lesson("easy-why");

const PROGRESS: Progress[] = [
  { lessonId: "easy-why", shownOn: "2026-12-01", answeredOn: "2026-12-02", correct: true },
  { lessonId: "easy-drift", shownOn: "2026-11-28", answeredOn: "2026-11-29", correct: false },
  { lessonId: "easy-backpack", shownOn: "2026-12-02", answeredOn: null, correct: null },
];
const TOPICS: Record<string, string[]> = {
  "Easy running and the backpack": ["Easy running"], "VO2 max, threshold and even pacing": ["VO2 max and threshold", "Even pacing", "Caffeine"],
  "Gut training": ["Gut training"], "Cascais race execution": ["Race execution"], "Marathon pace and the big long runs": ["Marathon pace", "Long runs"],
  "Taper, carb loading and race pacing": ["Taper", "Carb loading", "Race pacing"], "Recovery weeks": ["Recovery"],
};
export const demoLessonGroups = () => BLOCKS.slice(0, 3).map((b) => ({
  name: b.name, weeks: `weeks ${b.weeks[0]}-${b.weeks[1]}`,
  lessons: LESSONS.filter((l) => TOPICS[b.name].includes(l.topic)).map((l) => ({ ...render(l, DEMO_SLOTS), state: status(l.id, PROGRESS) })),
}));

export const demoForecast = () => [
  { week: 1, date: "2026-11-01", mid: 10890, fitnessEquivalent: null }, { week: 2, date: "2026-11-08", mid: 10820, fitnessEquivalent: null },
  { week: 3, date: "2026-11-15", mid: 10760, fitnessEquivalent: null }, { week: 4, date: "2026-11-22", mid: 10650, fitnessEquivalent: null },
  { week: 5, date: "2026-11-29", mid: 10560, fitnessEquivalent: null }, { week: 6, date: "2026-12-02", mid: 10510, fitnessEquivalent: null },
];

export const demoStory = () => weeklyStory({ weekStart: "2026-11-23", planWeek: 5, km: 80.2, plannedKm: 80, runsDone: 5, runsPlanned: 5, gymDone: 3, gymPlanned: 3,
  best: { title: "23km Long Run", km: 23.1, pace: "5:43" }, fitnessNow: 55.9, fitnessWeekAgo: 55.6 });

export const demoReview = () => {
  const r = {
  verdict: "Long run banked: 23.1 km at 5:43/km.",
  went: ["93% of it in zones 1-2: the right effort for time on feet.", "Average 5:43, 102 s/km slower than goal pace, right for a long run."],
  improve: executionLesson({ kind: "long", decoupling: 3.1, minutes: 132, fuelG: 120, gut: 8, gutTarget: 60, easyCeil: 150 }),
  next: ["Friday's 23 km has 11 km at 4:35: take the first gel at 20 minutes."],
  };
  return { ...r, tip: r.improve[0] ?? r.next[0] ?? null };
};

export const demoFood = () => ({
  week: 6, nextLong: { date: "2026-12-04", distanceKm: 23 }, longMin: 129, plan: fuelPlan(129, 6),
  gut: [{ key: "beta-fuel", name: "SiS Beta Fuel gel", runs: 2, avgGut: 8.5 }, { key: "pf30", name: "Precision PF 30 gel", runs: 1, avgGut: 6 }],
  sweat: { date: "2026-11-28", rateLph: 1.05, tempC: 6 }, runs: [{ id: 1, date: "2026-12-01", name: "Easy Run", minutes: 62, km: 11, tempC: 7 }],
  weightKg: 75.3, goal: 10200, caf: { mg: 225, cutoffMin: 14 * 60 },
  drinks: { since: "2026-11-02", effect: { text: "Nights after 3+ drinks (4): HRV −9 ms, sleep −38 min against alcohol-free nights." }, weekAlcohol: 2, weekCoffeePerDay: 2.4 },
  reds: null,
});

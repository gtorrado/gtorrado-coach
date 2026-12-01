/** GT's running objective: London sub-2:50, with sub-3:00 the must and sub-2:45 the stretch. Every running note flows from it. */
import { phaseOf } from "./muscles";
import { getSetting, setSetting } from "./settings";
import type { Prediction } from "./predict";

export type RunObjective = { goal: string; details: string; custom: boolean };

export const DEFAULT_RUN_OBJECTIVE: RunObjective = {
  goal: "Run the London Marathon in under 2:50 on 25 April 2027.",
  details: "Must: under 3:00. Stretch: under 2:45 if everything goes right.\nCheckpoint: the Cascais Half on 7 February.\nRunna plans the sessions. The coach explains why, reviews every run and tells me where I stand.",
  custom: false,
};

const KEY = "running_objective";

export async function getRunObjective(): Promise<RunObjective> {
  const raw = await getSetting(KEY).catch(() => null);
  if (!raw) return DEFAULT_RUN_OBJECTIVE;
  try { const o = JSON.parse(raw); return { goal: String(o.goal || DEFAULT_RUN_OBJECTIVE.goal), details: String(o.details ?? ""), custom: true }; } catch { return DEFAULT_RUN_OBJECTIVE; }
}

export async function saveRunObjective(goal: string, details: string) {
  await setSetting(KEY, JSON.stringify({ goal, details }));
}

export type Tier = { key: "must" | "goal" | "stretch"; label: string; name: string; secs: number; pace: string };
export const TIERS: Tier[] = [
  { key: "must", label: "Must", name: "Sub-3:00", secs: 3 * 3600, pace: "4:15" },
  { key: "goal", label: "Goal", name: "Sub-2:50", secs: 2 * 3600 + 50 * 60, pace: "4:01" },
  { key: "stretch", label: "Stretch", name: "Sub-2:45", secs: 2 * 3600 + 45 * 60, pace: "3:54" },
];

export type TierState = Tier & { state: "on-track" | "reach" | "stretch"; text: string };

/** Pure: each tier against the after-the-plan forecast. On track when even the slow end beats it, within reach when the
 *  range straddles it, otherwise how many minutes the forecast still has to find. */
export function tierStates(p: Pick<Prediction, "end" | "endMid"> | null): TierState[] {
  return TIERS.map((t) => {
    if (!p) return { ...t, state: "stretch" as const, text: "no forecast yet" };
    if (p.end[1] <= t.secs) return { ...t, state: "on-track" as const, text: "on track" };
    if (p.end[0] <= t.secs) return { ...t, state: "reach" as const, text: p.endMid <= t.secs ? "on track, just" : "within reach" };
    return { ...t, state: "stretch" as const, text: `${Math.ceil((p.endMid - t.secs) / 60)} min to find` };
  });
}

/** Pure: one line for the forecast against the three tiers. */
export function tierLine(states: TierState[]): string {
  return states.map((s) => `${s.name} ${s.text}`).join(" · ");
}

export type RunPhase = {
  key: "base" | "specific" | "taper" | "recovery"; name: string; week: number; weeks: number; untilLabel: string;
  season: { week: number; weeks: number; block: number; blocks: number };
  focus: string; /** One line on what the sessions are for in this block. */ now: string; principles: { title: string; text: string }[];
};

/** The running block GT is in, on the same calendar as the strength blocks, with what the training is for right now. */
export function runPhaseOf(date: string): RunPhase {
  const p = phaseOf(date);
  const shared = [
    { title: "80/20: easy really easy", text: "About 80% of your running is easy and 20% is hard. Studies of elite marathoners (Seiler's work on polarised training) show this beats lots of medium-hard running: easy days build the aerobic engine and let the hard days be properly hard." },
    { title: "Recovery is where you improve", text: "Sessions cause the damage; sleep and easy days turn it into fitness. I read your HRV, resting heart rate, sleep and Garmin's load ratio before each key session, and tell you when to hold back." },
    { title: "Train the gut", text: "In London you'll need 60-90 g of carbs an hour. The gut adapts to that like a muscle, so every long run is fuelling practice." },
  ];
  if (p.key === "base") return { key: p.key, name: "Base and build", week: p.week, weeks: p.weeks, untilLabel: "the Cascais Half, 7 Feb", season: p.season,
    now: "Right now the hard sessions raise your ceiling (VO2 max and threshold); marathon-pace work grows after Cascais.",
    focus: "Build the engine. Lots of easy kilometres for your aerobic base, VO2 max and threshold sessions to raise your ceiling, and long runs growing towards 30 km. Cascais tells us where you stand.",
    principles: [
      { title: "Raise the ceiling first", text: "Marathon pace is a share of your maximum. VO2 max reps (800 m to 1 km at about 5K pace) and threshold work lift that maximum now, so 4:01/km becomes a smaller share of it, and easier to hold for 42 km." },
      ...shared,
      { title: "Checkpoints, not guesses", text: "Cascais is a real race result: the best evidence of your fitness. I'll re-forecast London from it." },
    ] };
  if (p.key === "specific") return { key: p.key, name: "Marathon-specific", week: p.week, weeks: p.weeks, untilLabel: "the London taper, 29 Mar", season: p.season,
    now: "Now the work gets race-specific: more kilometres at or near 4:01/km, on tired legs, with race fuelling.",
    focus: "Make 4:01/km feel normal. Longer marathon-pace blocks inside the long runs, threshold work to keep it comfortable, and race-day fuelling rehearsed every long run.",
    principles: [
      { title: "Specificity", text: "The closer to race day, the more training looks like the race: long runs with blocks at goal pace, on tired legs, with race fuelling." },
      ...shared,
    ] };
  if (p.key === "taper") return { key: p.key, name: "Taper", week: p.week, weeks: p.weeks, untilLabel: "London, 25 Apr", season: p.season,
    now: "Sessions stay sharp but short: the aim is freshness, not fitness.",
    focus: "Arrive fresh. Volume drops by about 40-60% while some pace stays in, so you keep the fitness and lose the fatigue. Nothing new.",
    principles: [{ title: "Less is more", text: "Fitness doesn't fade in 3 weeks; fatigue does. A good taper is worth 2-3% on race day." }, ...shared.slice(1)] };
  return { key: p.key, name: "Recovery", week: p.week, weeks: p.weeks, untilLabel: "3 weeks after London", season: p.season, now: "Easy running only while the body recovers.", focus: "Recover from the marathon, then rebuild.", principles: [] };
}

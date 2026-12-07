/**
 * Strength planner: GT says which days this week are gym, home or off; the planner
 * places the right sessions around the runs, and suggests today's workout from the
 * last Hevy sessions (loads, reps) adjusted for recovery and the run schedule.
 * Rule-based for now, so an AI coach can take it over later.
 */
import { fitToTime, total } from "./workout-time";
import type { MuscleStatus } from "./muscles";
import { acceptedOfType } from "./proposals";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, londonDate } from "./dates";
import { activities, daySummaries, type ActivitySummary, type DaySummary } from "./garmin";
import { isQuality } from "./runna";
import { getSetting, setSetting } from "./settings";
import { mondayOf } from "./weeks";
import { defaultWeek, easyWeek, LONDON, weekKm, type Run } from "./strength-defaults";
import { defaultSession, hevyPattern, parsePlanSession, sessionItems, SPLIT_WHY, toExercise, type PlanItem, type PlanSession, type PlanType, type Templates } from "./strength-templates";
import { prescribeTarget, type PastSession } from "./strength/progression";
import { hevyKey, hevyOverrides, syncHevyIfStale } from "./hevy/api";
import { isRecoveryWeek } from "./loops/recovery-week";
import { hevyNames, type HevyName } from "./hevy/names";
import { activeGymTweaks, overlayRuns } from "./tweaks/load";
import type { RunTweak } from "./tweaks/rules";

export type DayMode = "gym" | "home" | "off";
export type SessionKind = "lower" | "upper" | "full" | "a" | "b" | "one" | "home-legs" | "home-upper";
export const SESSION_TITLE: Record<SessionKind, string> = {
  lower: "Lower", upper: "Upper + Core", full: "Full Body", a: "Strength A: legs + push", b: "Strength B: hips + pull", one: "Strength: all-in-one", "home-legs": "Home: legs + core", "home-upper": "Home: upper + core",
};

/** priority 1 = main lift, 2 = runner-specific (plyos, calves, Copenhagen), 3 = accessory. The pop-up trims by priority. */
export type Exercise = { name: string; last: string | null; target: string; lightTarget: string; note?: string; coach?: string; priority: 1 | 2 | 3; plyo: boolean;
  /** Done in the rests of this main lift (C4: core moves there before anything is dropped). */
  inRests?: string;
  /** Why this load (C5), e.g. "Last: 80×10 → today 4×8 @ 85 (+5 kg)." */
  rx?: string };
export type PlanDay = {
  date: string; mode: DayMode;
  session: SessionKind | null; title: string | null;
  done: string | null; // name of the session already logged that day
  run: { title: string; kind: string } | null;
  light: boolean; flags: string[];
  why: string | null; // why this session sits on this day
  mobility?: string | null; // Runna's stretch and stability session on this day
  recovery?: string | null; // easy weeks: sauna, ice bath or mobility suggestion
  pinned?: boolean; // GT (or the season default) set this session for this day
};
export type TodayWorkout = {
  day: PlanDay; exercises: Exercise[]; why: string[]; minutes: number | null;
  feel: { feel: Feel; reason: string } | null; // suggested from Garmin (today only)
  planLight: boolean; // light because of the run schedule, whatever GT feels like
  /** Muscle status before this session (set on the Strength page): what the trim protects. */
  muscles?: MuscleStatus[];
  /** v3: GT's tweaks to this session (short on time, exercise swaps). */
  tweaked?: { minutes: 20 | 30 | null; swaps: { from: string; to: string }[] };
};
export type StrengthPlan = {
  today: string; weeks: { start: string; days: PlanDay[] }[]; preview: PlanDay[];
  workout: TodayWorkout | null; next: PlanDay | null;
  workouts: Record<string, TodayWorkout>; // every upcoming session in the preview, for the pop-up
  home: { legs: Exercise[]; upper: Exercise[] };
  /** H1: every plan exercise's exact Hevy name (GT's mapping, else the name last logged, else Hevy's library). */
  hevy: Record<string, HevyName>;
};

const LEGS: SessionKind[] = ["lower", "full", "a", "b", "one", "home-legs"];
const isLegs = (k: SessionKind | null) => k !== null && LEGS.includes(k);
const day = (a: ActivitySummary) => (a.start_local ?? "").slice(0, 10);

// ---------- Parsing hevy2garmin descriptions ----------

export type LoggedExercise = { name: string; sets: string; topKg: number | null; topReps: number | null; reps: number[]; weighted?: { kg: number; reps: number }[] };

export function parseSession(description: string): LoggedExercise[] {
  const out: LoggedExercise[] = [];
  for (const raw of description.split("\n")) {
    if (!raw.trim().startsWith("•")) continue;
    const line = raw.replace(/^[•\s]+/, "");
    const i = line.indexOf(":");
    if (i < 0) continue;
    const name = line.slice(0, i).trim(), sets = line.slice(i + 1).trim();
    if (/^warm ?up$/i.test(name)) continue;
    let weighted = [...sets.matchAll(/(\d+(?:\.\d+)?)\s*×\s*(\d+)/g)].map((m) => ({ kg: Number(m[1]), reps: Number(m[2]) }));
    const short = sets.match(/(\d+) sets · (\d+(?:\.\d+)?)kg × (\d+)/);
    if (short) weighted = Array.from({ length: Number(short[1]) }, () => ({ kg: Number(short[2]), reps: Number(short[3]) }));
    weighted = weighted.filter((w) => w.kg > 0);
    const top = weighted.length ? weighted.reduce((b, s) => (s.kg > b.kg || (s.kg === b.kg && s.reps > b.reps) ? s : b)) : null;
    const reps = weighted.length ? [] : [...sets.matchAll(/(?:^|,\s*)(\d+)(?=,|$)/g)].map((m) => Number(m[1]));
    out.push({ name, sets: short && !weighted.length ? sets.replace(/ · 0\.0kg/, "") : sets, topKg: top?.kg ?? null, topReps: top?.reps ?? null, reps, weighted });
  }
  return out;
}

const step = (name: string) => (/barbell|machine|cable|smith|leg press/i.test(name) ? 2.5 : 2);
const PLYO = /pogo|box jump|jump|bound/i;

const MAIN = /squat|deadlift|bench|press|pulldown|row|step up|lunge|split squat|hip thrust|pull ?up/i;
const RUNNER = /pogo|jump|bound|calf|copenhagen|tibialis/i;
const priorityOf = (name: string): 1 | 2 | 3 => (MAIN.test(name) && !/shoulder press/i.test(name) ? 1 : RUNNER.test(name) || /shoulder press/i.test(name) ? 2 : 3);

/** Next target for one exercise, from what GT did last time. */
export function progress(e: LoggedExercise, light: boolean): Exercise {
  const base = { name: e.name, last: e.sets, priority: priorityOf(e.name), plyo: PLYO.test(e.name) };
  let target: string, note: string | undefined, lightTarget: string;
  if (e.topKg !== null && e.topReps !== null) {
    lightTarget = `2 sets at ${e.topKg} kg, stop 2-3 reps short of failure`;
    if (e.topReps >= 8) { target = `Top set ${e.topKg + step(e.name)} kg × 5-6`; note = "Last top set went well: add a little weight"; }
    else { target = `Top set ${e.topKg} kg × ${e.topReps + 1}`; note = "Same weight, one more rep"; }
  } else {
    lightTarget = base.plyo ? "Skip today" : "2 easy sets";
    target = e.reps.length > 1 ? `${e.reps.length} sets of ${Math.max(...e.reps)}` : e.reps.length ? `${e.reps[0]} reps` : "Like last time";
  }
  if (light) return { ...base, target: lightTarget, lightTarget, note: base.plyo ? "Saves the legs for the run" : undefined };
  return { ...base, target, lightTarget, note };
}

const homeExercise = ([name, target]: [string, string]): Exercise => ({
  name, last: null, target, lightTarget: target.replace(/^3 ×/, "2 ×").replace(/^3 sets/, "2 sets"), priority: priorityOf(name) === 3 && /push-up|bridge|row/i.test(name) ? 1 : priorityOf(name), plyo: PLYO.test(name),
});

const HOME: Record<"home-legs" | "home-upper", [string, string][]> = {
  "home-legs": [
    ["Lateral band walks + clamshell", "2 rounds of 12 each side"],
    ["Pogo hops", "3 × 15"],
    ["Backpack step-ups (knee-height step)", "3 × 10 each leg"],
    ["Single-leg glute bridge", "3 × 12 each leg"],
    ["Single-leg calf raise on a step", "3 × 15 each leg, slow down"],
    ["Copenhagen plank", "2 × 30 s each side"],
    ["Dead bug", "3 × 10"],
  ],
  "home-upper": [
    ["Push-ups", "3 sets, stop 2 short of failure"],
    ["Pike push-ups", "3 × 8"],
    ["Backpack rows (or door-frame rows)", "3 × 12"],
    ["Side plank", "3 × 40 s each side"],
    ["Hanging knee raise or lying leg raise", "3 × 15"],
    ["Single-leg calf raise on a step", "2 × 15 each leg"],
  ],
};

/** The two home sessions, as exercises. */
export const homeSessions = () => ({ legs: HOME["home-legs"].map(homeExercise), upper: HOME["home-upper"].map(homeExercise) });

// ---------- Placing sessions in a week ----------

export type WeekInput = {
  start: string; today: string;
  modes: Record<string, DayMode>; // date -> mode, for the 7 days
  runs: Record<string, { title: string; kind: string }>;
  done: Record<string, string>; // date -> session name already logged
  kinds?: Record<string, SessionKind>; // sessions fixed to a day (moved by GT, or the season's default)
  reasons?: Record<string, string>; // why a fixed session sits there
  easy?: boolean; // an easy running week: easy on strength too
  mobility?: Record<string, string>; // date -> Runna stretch and stability session
};

/** Sessions that work the upper body: two of these on consecutive days is avoided. */
export const UPPERISH: SessionKind[] = ["upper", "full", "a", "b", "one", "home-upper"];
const isUpperish = (k: SessionKind | null | undefined) => !!k && UPPERISH.includes(k);

const kindOfName = (n: string): SessionKind | null =>
  /all-in-one/i.test(n) ? "one" : /strength a\b/i.test(n) ? "a" : /strength b\b/i.test(n) ? "b"
    : /full/i.test(n) ? "full" : /lower|leg/i.test(n) ? "lower" : /upper/i.test(n) ? "upper" : /home/i.test(n) ? "home-legs" : null;

const runText = (r: { title: string; kind: string } | undefined) => (r ? r.title : "a rest day");

export function planWeek(w: WeekInput): PlanDay[] {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(w.start, i));
  const done: Record<string, string> = Object.fromEntries(Object.entries(w.done).filter(([d]) => dates.includes(d)));
  const n0 = dates.filter((d) => w.modes[d] === "gym").length;
  // A session from the 3-day plan counts towards the matching 2-day or 1-day session.
  const equiv = (k: SessionKind): SessionKind => (n0 === 2 ? (k === "lower" ? "a" : k === "full" || k === "upper" ? "b" : k) : n0 === 1 && ["lower", "upper", "full", "a", "b"].includes(k) ? "one" : k);
  const doneKinds = (Object.values(done).map(kindOfName).filter(Boolean) as SessionKind[]).map(equiv);
  const gymDays = dates.filter((d) => w.modes[d] === "gym");
  const homeDays = dates.filter((d) => w.modes[d] === "home");
  const n = gymDays.length;
  // 3 days = the plan as written; 2 and 1 days get their own splits built from it.
  const want: SessionKind[] = n >= 4 ? ["lower", "upper", "full", "upper"] : n === 3 ? ["lower", "upper", "full"] : n === 2 ? ["a", "b"] : n === 1 ? ["one"] : [];
  const homeWant: SessionKind[] = homeDays.map((_, i) => (i % 2 === 0 ? (n >= 2 ? "home-upper" : "home-legs") : (n >= 2 ? "home-legs" : "home-upper")));

  // Cost of putting legs on a day: worst the day before a long run, then before a quality run, then on the long run day.
  const legCost = (d: string) => {
    const tomorrow = w.runs[addDays(d, 1)], today = w.runs[d];
    // Hard days hard: legs on the tempo or interval day itself, so the easy days stay easy.
    return (tomorrow?.kind === "long" ? 10 : tomorrow && isQuality(tomorrow.kind) ? 6 : 0) + (today?.kind === "long" ? 4 : 0) - (today && isQuality(today.kind) ? 4 : 0);
  };
  const assigned: Record<string, SessionKind> = {};
  const why: Record<string, string> = {};
  // Sessions fixed to a day come first, and count towards the week's list.
  const pinned = new Set<string>();
  for (const d of [...gymDays, ...homeDays]) {
    const k = w.kinds?.[d];
    if (!k || done[d] || (w.modes[d] === "home") !== k.startsWith("home")) continue;
    assigned[d] = k; pinned.add(d);
    why[d] = w.reasons?.[d] ?? "You put this session on this day.";
  }
  const open = gymDays.filter((d) => !done[d] && d >= w.today && !pinned.has(d));
  // Sessions already done this week come off the list.
  const doneLeft = [...doneKinds];
  for (const d of pinned) if (w.modes[d] === "gym") doneLeft.push(equiv(assigned[d]));
  const remaining = want.filter((k) => { const i = doneLeft.indexOf(k); if (i >= 0) { doneLeft.splice(i, 1); return false; } return true; });
  // Two upper-body sessions on consecutive days (say Upper then Full body) is avoided where the week allows.
  const nextToUpper = (d: string) => [addDays(d, -1), addDays(d, 1)].some((x) => isUpperish(assigned[x] ?? (done[x] ? kindOfName(done[x]) : null))) ? 5 : 0;
  for (const d of gymDays.filter((x) => done[x])) assigned[d] = kindOfName(done[d]) ?? "full";
  // Legs go where they cost least; upper takes what's left.
  const legsFirst = [...remaining].sort((a, b) => Number(isLegs(b)) - Number(isLegs(a)));
  const free = [...open];
  const doneList = [...new Set(Object.keys(done).sort().map((d) => done[d]))].join(" and ");
  for (const k of legsFirst) {
    if (!free.length) break;
    const adj = (d: string) => (isUpperish(k) ? nextToUpper(d) : 0);
    free.sort((a, b) => (isLegs(k) ? legCost(a) + adj(a) - legCost(b) - adj(b) : legCost(b) - adj(b) - legCost(a) + adj(a)) || a.localeCompare(b));
    const d = free.shift()!;
    const tomorrow = w.runs[addDays(d, 1)];
    // With 3+ gym days, a full-body session the day before a long or hard run becomes upper so the legs stay fresh.
    const swap = k === "full" && n >= 3 && legCost(d) >= 6;
    if (k === "a" || k === "b" || k === "one") {
      assigned[d] = k;
      why[d] = (k === "a" ? "Strength A goes on your gym day furthest from a hard run: it's the heaviest on the legs."
        : k === "b" ? "Strength B on your other gym day: hips and hamstrings, lighter on the quads than A."
          : "Your only gym day this week, so one session covers the essentials.") + (legCost(d) >= 6 ? ` Tomorrow is ${runText(tomorrow)}: kept light.` : "");
      continue;
    }
    assigned[d] = swap ? "upper" : k;
    why[d] = k === "lower"
      ? (legCost(d) >= 6
        ? `Your only option for legs this week, though tomorrow is ${runText(tomorrow)}: kept light.`
        : `Legs go on your gym day furthest from a hard run. Tomorrow is ${runText(tomorrow)}, so they recover in time.`)
      : k === "upper" && !swap
        ? (legCost(d) >= 6 ? `Upper here because tomorrow is ${runText(tomorrow)}: your legs stay fresh for it.`
          : doneKinds.includes("lower") ? `Lower is done this week, so this one is Upper.` : `Lower has the better day for the legs, so this one is Upper.`)
        : swap ? `Would be Full body, but tomorrow is ${runText(tomorrow)}, so upper only to keep the legs fresh.`
          : n === 1 ? `Your only gym day this week, so one session covers legs and upper body.`
            : doneList ? `${doneList} already done this week, so this is a full-body top-up.` : `Third gym day: a full-body top-up with the key lifts.`;
  }
  // Spare gym days (the week's sessions are already placed or done): optional, and kind to the legs if a key run follows.
  for (const d of free) {
    const tomorrow = w.runs[addDays(d, 1)];
    assigned[d] = legCost(d) >= 6 ? "upper" : "full";
    why[d] = `Bonus session: ${doneList || "your planned sessions"} ${doneList ? "already done" : "are covered"} this week. ` +
      (legCost(d) >= 6 ? `Upper only, as tomorrow is ${runText(tomorrow)}.` : "A short full-body top-up.");
  }
  homeDays.forEach((d, i) => {
    if (pinned.has(d)) return;
    assigned[d] = done[d] ? kindOfName(done[d]) ?? homeWant[i] : homeWant[i];
    why[d] = `Home day: about 30 minutes with a band, a step and a backpack. ${assigned[d] === "home-legs" ? "Legs and core" : "Upper body and core"} this time${n >= 2 ? ", as the gym days cover the rest" : ""}.`;
  });

  return dates.map((d) => {
    const session = w.modes[d] === "off" && !done[d] ? null : assigned[d] ?? (done[d] ? kindOfName(done[d]) : null);
    const run = w.runs[d] ?? null, tomorrow = w.runs[addDays(d, 1)];
    const flags: string[] = [];
    let light = false;
    if (isLegs(session) && !done[d]) {
      if (tomorrow?.kind === "long") { light = true; flags.push("Day before the long run: keep the legs light"); }
      else if (tomorrow && isQuality(tomorrow.kind)) { light = true; flags.push(`Day before ${tomorrow.title}: keep the legs light`); }
      if (run?.kind === "long") { light = true; flags.push("After the long run: keep it short"); }
    }
    if (session && !done[d] && w.easy && !light) { light = true; flags.push("Easy running week: easy on strength too"); }
    if (session && run && isQuality(run.kind) && !done[d] && !flags.length) flags.push("Hard day: run in the morning, gym in the evening");
    return {
      date: d, mode: w.modes[d] ?? "off", session, title: done[d] ?? (session ? SESSION_TITLE[session] : null), done: done[d] ?? null, run, light, flags,
      why: done[d] ? "Done: logged in Hevy." : why[d] ?? null,
      mobility: w.mobility?.[d] ?? null, recovery: null, pinned: pinned.has(d),
    };
  }).map((x, _i, all) => x.date === recoveryDay(all, w) ? { ...x, recovery: RECOVERY } : x);
}

export const RECOVERY = "Recovery: sauna or an ice bath, plus 15 min of mobility";
export const RECOVERY_WEEK = "Recovery week: no prescribed strength. Optional 15-20 min of mobility or bodyweight core.";

/** Easy weeks get one recovery suggestion: the free day after the long run, else the first free day. */
function recoveryDay(days: PlanDay[], w: WeekInput): string | null {
  if (!w.easy) return null;
  const free = days.filter((d) => !d.session && !d.done && d.date >= w.today && !(d.run && (isQuality(d.run.kind) || d.run.kind === "long")));
  const afterLong = free.find((d) => w.runs[addDays(d.date, -1)]?.kind === "long");
  return (afterLong ?? free[0])?.date ?? null;
}

// ---------- Today's workout ----------

export type Recovery = { sleepH: number | null; hrvStatus: string | null; readiness: number | null; bodyBattery: number | null };
const NO_RECOVERY: Recovery = { sleepH: null, hrvStatus: null, readiness: null, bodyBattery: null };
export type Feel = "fresh" | "ok" | "tired";

/** Suggested answer to "How do you feel?" from last night's Garmin data. GT can always change it. */
export function suggestFeel(r: Recovery): { feel: Feel; reason: string } | null {
  if (r.sleepH === null && r.hrvStatus === null && r.readiness === null && r.bodyBattery === null) return null;
  const bad: string[] = [], good: string[] = [];
  if (r.sleepH !== null) (r.sleepH < 6 ? bad : r.sleepH >= 7 ? good : []).push(`${r.sleepH} h sleep`);
  if (r.hrvStatus) (/low|poor|unbalanced/i.test(r.hrvStatus) ? bad : /balanced/i.test(r.hrvStatus) ? good : []).push(`HRV ${r.hrvStatus.toLowerCase()}`);
  if (r.readiness !== null) (r.readiness < 40 ? bad : r.readiness >= 70 ? good : []).push(`readiness ${r.readiness}`);
  if (r.bodyBattery !== null) (r.bodyBattery < 30 ? bad : r.bodyBattery >= 70 ? good : []).push(`Body Battery ${r.bodyBattery}`);
  const all = [r.sleepH !== null ? `${r.sleepH} h sleep` : null, r.hrvStatus ? `HRV ${r.hrvStatus.toLowerCase()}` : null, r.readiness !== null ? `readiness ${r.readiness}` : null, r.bodyBattery !== null ? `Body Battery ${r.bodyBattery}` : null].filter(Boolean).join(", ");
  if (bad.length) return { feel: "tired", reason: `Suggested from your watch: ${bad.join(", ")}.` };
  if (good.length >= 2) return { feel: "fresh", reason: `Suggested from your watch: ${good.join(", ")}.` };
  return { feel: "ok", reason: `Suggested from your watch: ${all}.` };
}

/**
 * Ankle stability in every session: GT sprained the left ankle twice this autumn (weeks of 5 Sep and 2 Nov 2026),
 * and those were the two dips in mileage. Balance work retrains the ankle's sense of position, which a sprain knocks out.
 * Leg days get the harder version; upper days a short circuit. Placed straight after the warm-up.
 */
export const ANKLE_WHY = "Ankle stability in every session: two left-ankle sprains this autumn cost you two weeks of running each, and a few minutes of balance work is the best protection against a third.";
export function withAnkle(ex: Exercise[], legs: boolean): Exercise[] {
  if (ex.some((e) => /ankle primer/i.test(e.name))) return ex;
  // One short primer row (about 6 minutes on leg days, 4 on others) so the 45-minute session keeps its main lifts.
  const add: Exercise[] = legs
    ? [{ name: "Ankle primer: Single-leg balance + Band eversion + Hop and stick", last: null, priority: 2, plyo: false, note: "Left side first",
      target: "Balance 2 × 30 s/leg (eyes closed or on a cushion), eversion 2 × 15/side, hop and stick 2 × 5/leg", lightTarget: "Balance 2 × 30 s/leg, eversion 2 × 15/side" }]
    : [{ name: "Ankle primer: Single-leg balance + Tibialis raises", last: null, priority: 2, plyo: false, note: "Left side first",
      target: "Balance 2 × 30 s/leg, tibialis raises 2 × 15", lightTarget: "Balance 2 × 30 s/leg, tibialis raises 2 × 15" }];
  const i = ex.findIndex((e) => /warm/i.test(e.name));
  return [...ex.slice(0, i + 1), ...add, ...ex.slice(i + 1)];
}

/** How each past session went, by date: GT's check-in (RPE, "heavy") and any pain flagged on it. */
export type SessionFeel = Record<string, { rpe: number | null; heavy: boolean; pain: boolean }>;
type DatedLog = { date: string; ex: LoggedExercise[] };

/**
 * C5: replace the plan's written loads with ones earned from GT's last two sessions (lib/strength/progression.ts).
 * Supersets are prescribed part by part. Rows without history keep the plan's load.
 */
export function withProgression(e: Exercise, item: PlanItem, hist: DatedLog[], feel: SessionFeel = {}): Exercise {
  const pastFor = (re: RegExp): PastSession[] => hist.flatMap((h) => {
    const x = h.ex.find((l) => re.test(l.name));
    const f = feel[h.date];
    return x?.weighted?.length ? [{ date: h.date, sets: x.weighted, rpe: f?.rpe ?? null, heavy: f?.heavy ?? false, pain: f?.pain ?? false }] : [];
  });
  const sup = e.name.match(/^Superset:\s*(.*)$/i);
  if (sup) {
    const names = sup[1].split(/\s*\+\s*/);
    const head = e.target.match(/^(\d+\s*rounds:\s*)/i)?.[1] ?? "";
    const parts = e.target.slice(head.length).split(/\s*\/\s*(?=\d)/);
    if (parts.length !== names.length) return e;
    const whys: string[] = [];
    const out = parts.map((part, i) => {
      const re = hevyPattern(names[i]);
      const rx = re && /@/.test(part) ? prescribeTarget(names[i], part, pastFor(re)) : null;
      if (rx) whys.push(`${names[i]}: ${rx.why}`);
      return rx?.target ?? part;
    });
    return whys.length ? { ...e, target: head + out.join(" / "), rx: whys.join(" ") } : e;
  }
  const re = hevyPattern(item.raw);
  const rx = re && /@/.test(e.target) ? prescribeTarget(e.name, e.target, pastFor(re)) : null;
  if (!rx) return e;
  return { ...e, target: rx.target, rx: rx.why, lightTarget: `2 sets ${rx.target.replace(/^\d+x/, "x").replace(/\s*\+.*$/, "").replace(/@\s*[\d.]+/, `@ ${rx.last}`)}, 2-3 reps in reserve` };
}

/** The full workout for a planned day. Recovery data only exists for today. */
export type Accessory = { exercise: string; target: string };

export function todayWorkout(d: PlanDay, history: ActivitySummary[], recovery: Recovery = NO_RECOVERY, templates?: Templates, accessories: Accessory[] = [], sessionFeel: SessionFeel = {}): TodayWorkout | null {
  if (!d.session || d.done) return null;
  const why = [...(d.why ? [d.why] : []), ...d.flags];
  let light = d.light;
  const feel = suggestFeel(recovery);
  if (feel?.feel === "tired") { light = true; why.push(`Lighter session suggested: ${feel.reason.replace("Suggested from your watch: ", "").replace(/\.$/, "")}`); }

  if (d.session === "home-legs" || d.session === "home-upper") {
    const ex = withAnkle(HOME[d.session].map(homeExercise), d.session === "home-legs");
    return { day: { ...d, light }, exercises: ex, why, minutes: 30, feel, planLight: d.light };
  }
  const t = templates ?? { lower: defaultSession("lower"), upper: defaultSession("upper"), full: defaultSession("full") };
  const kind = d.session as "lower" | "upper" | "full" | "a" | "b" | "one";
  const logged = history.filter((a) => a.description).map((a) => parseSession(a.description!)).filter((x) => x.length);
  const items = sessionItems(kind, t);
  why.push(ANKLE_WHY);
  if (kind === "a" || kind === "b" || kind === "one") why.push(SPLIT_WHY[kind]);
  else if (t[kind].week) why.push(`From your strength plan, week ${t[kind].week}.`);
  // Only sessions before this day count towards its loads.
  const dated: DatedLog[] = history.filter((a) => a.description && day(a) < d.date).map((a) => ({ date: day(a), ex: parseSession(a.description!) }))
    .filter((x) => x.ex.length).sort((a, b) => b.date.localeCompare(a.date));
  let exercises = withAnkle(items.map((i) => withProgression(toExercise(i, logged), i, dated, sessionFeel)), isLegs(d.session));
  // Accessories GT accepted from a proposal card (e.g. single-leg leg press on Strength B), unless already in the session.
  if (kind === "full" || kind === "b") {
    for (const a of accessories) {
      if (exercises.some((e) => e.name.toLowerCase().includes(a.exercise.toLowerCase()))) continue;
      exercises = [...exercises, { name: a.exercise, target: a.target, lightTarget: "Skip today", last: null, priority: 3, plyo: false, note: "Accessory you accepted" }];
    }
  }
  // GT's default is 45 minutes: show the time of the session as fitted to that (60 is chosen on the day).
  const fitted = fitToTime(exercises, 45, { light, hardRunToday: null, legsLight: d.light, tired: false }).exercises;
  const minutes = Math.max(15, Math.round(total(fitted, light) / 5) * 5);
  return { day: { ...d, light }, exercises, why, minutes, feel, planLight: d.light };
}

/** The plan's sessions for the week of `date`: that week's calendar event per type, else the latest before it, else the built-in copy. */
export function templatesFor(date: string, sessions: (PlanSession & { date: string })[]): Templates {
  const mon = mondayOf(date);
  const pickT = (type: PlanType) => {
    const ofType = sessions.filter((s) => s.type === type).sort((a, b) => a.date.localeCompare(b.date));
    return ofType.find((s) => mondayOf(s.date) === mon) ?? [...ofType].reverse().find((s) => s.date <= date) ?? ofType[0] ?? defaultSession(type);
  };
  return { lower: pickT("lower"), upper: pickT("upper"), full: pickT("full") };
}

// ---------- Loading ----------

const KEY = (monday: string) => `strength_week:${monday}`;
/** The plan calendar's original sessions, saved before the app replaced them there (lib/strength-calendar.ts). */
export const SNAPSHOT_KEY = "strength_plan_snapshot";

/** What GT set for a week. Older saves hold only the modes. */
export type SavedWeek = { modes?: Record<string, DayMode>; kinds?: Record<string, SessionKind>; easy?: boolean; gymDays?: number };

export function parseSaved(raw: string | null | undefined): SavedWeek | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== "object") return null;
    // Older saves are a bare {date: mode} map; newer ones may hold only "gymDays" or "easy" (no modes).
    const legacy = Object.keys(v).length > 0 && Object.keys(v).every((k) => /^\d{4}-\d{2}-\d{2}$/.test(k));
    return legacy ? { modes: v as Record<string, DayMode> } : v as SavedWeek;
  } catch { return null; }
}

export async function saveWeek(monday: string, w: SavedWeek | null) {
  if (!w) { await db().delete(schema.settings).where(eq(schema.settings.key, KEY(monday))); return; }
  await setSetting(KEY(monday), JSON.stringify(w));
}

export type SeasonWeek = { start: string; km: number; easy: boolean; easyReason: string | null; custom: boolean; gymDays: number; days: PlanDay[] };
export type SeasonData = { runs: Record<string, Run>; mobility: Record<string, string>; done: Record<string, string>; saved: Record<string, SavedWeek>;
  /** Mondays GT tagged as recovery weeks (Runna's week 10 always is one). */
  recoveryWeeks?: string[] };

/** Runs, Runna stretch sessions, done sessions and GT's saved weeks between two dates. */
export async function loadSeasonData(from: string, to: string, today: string, extraTweaks: RunTweak[] = []): Promise<SeasonData & { acts: ActivitySummary[] }> {
  const [runs, acts, saved, loops] = await Promise.all([
    // v3: GT's run tweaks (moves, swaps, skips) on top of Runna's plan, so strength re-plans around them.
    db().select({ date: schema.runnaSessions.date, kind: schema.runnaSessions.kind, title: schema.runnaSessions.title, km: schema.runnaSessions.distanceKm }).from(schema.runnaSessions)
      .where(and(gte(schema.runnaSessions.date, addDays(from, -28)), lte(schema.runnaSessions.date, addDays(to, 7)))).orderBy(asc(schema.runnaSessions.date))
      .then((rs) => overlayRuns(rs, extraTweaks)).then((rs) => rs.filter((r) => r.date <= to)),
    activities(addDays(today, -60), today, "strength", 60).catch(() => [] as ActivitySummary[]),
    db().select().from(schema.settings).where(and(gte(schema.settings.key, KEY(addDays(from, -7))), lte(schema.settings.key, KEY(to)))).catch(() => []),
    import("./loops/load").then((m) => m.loopSettings()).catch(() => ({ recoveryWeeks: [] as string[] })),
  ]);
  const runMap: Record<string, Run> = {}, mobility: Record<string, string> = {};
  for (const r of runs) {
    if (r.kind === "stretch") { mobility[r.date] ??= r.title; continue; }
    if (r.kind === "strength") continue;
    if (!runMap[r.date]) runMap[r.date] = { title: r.title, kind: r.kind, km: r.km };
    else runMap[r.date] = { ...runMap[r.date], km: (runMap[r.date].km ?? 0) + (r.km ?? 0) };
  }
  const done: Record<string, string> = {};
  for (const a of acts) if (day(a) >= from && !done[day(a)]) done[day(a)] = a.name ?? "Strength";
  const savedMap: Record<string, SavedWeek> = {};
  for (const r of saved) { if (!r.key.startsWith("strength_week:")) continue; const w = parseSaved(r.value); if (w) savedMap[r.key.slice(KEY("").length)] = w; }
  return { runs: runMap, mobility, done, saved: savedMap, acts, recoveryWeeks: loops.recoveryWeeks };
}

/** One week of the season: GT's saved choices where there are some, else the season default. */
export function buildWeek(start: string, today: string, data: SeasonData): SeasonWeek {
  // A recovery or holiday week: no prescribed strength, unless GT set days himself.
  const recovery = isRecoveryWeek(start, data.recoveryWeeks ?? []);
  const e = recovery ? { easy: true, reason: RECOVERY_WEEK } : easyWeek(start, data.runs);
  const saved = data.saved[start];
  const easy = saved?.easy ?? e.easy;
  const def = recovery ? { modes: {}, kinds: {}, reasons: {} } : defaultWeek(start, data.runs, { easy, gymDays: saved?.gymDays });
  // Saved modes are GT's own days; without them (nothing saved, or only "easy" / a number of gym days) the default places them.
  const modes = saved?.modes ?? def.modes;
  const kinds = saved?.modes ? saved.kinds ?? {} : def.kinds;
  const reasons = saved?.modes ? {} : def.reasons;
  const days = planWeek({ start, today, modes, kinds, reasons, easy, runs: data.runs, done: data.done, mobility: data.mobility });
  return {
    start, km: weekKm(start, data.runs), easy, easyReason: saved?.easy === false ? null : saved?.easy ? (e.reason ?? "You marked this an easy week") : e.reason,
    custom: Boolean(saved), gymDays: Object.values(modes).filter((m) => m === "gym").length, days,
  };
}

/** Every week from this one to two weeks after London. */
export async function getSeason(today = londonDate()): Promise<{ today: string; weeks: SeasonWeek[] }> {
  const mon = mondayOf(today), last = addDays(mondayOf(LONDON), 14);
  const data = await loadSeasonData(mon, addDays(last, 6), today);
  const weeks: SeasonWeek[] = [];
  for (let s = mon; s <= last; s = addDays(s, 7)) weeks.push(buildWeek(s, today, data));
  return { today, weeks };
}

export async function getStrengthPlan(today = londonDate()): Promise<StrengthPlan> {
  const mon = mondayOf(today), next = addDays(mon, 7), end = addDays(mon, 14);
  await syncHevyIfStale().catch(() => null);
  const [gym, data, days, accepted, overrides, hevyRecent] = await Promise.all([
    db().select({ date: schema.calendarEvents.startDate, title: schema.calendarEvents.title, description: schema.calendarEvents.description }).from(schema.calendarEvents)
      .where(and(eq(schema.calendarEvents.calendar, "strength"), gte(schema.calendarEvents.startDate, addDays(mon, -42)), lte(schema.calendarEvents.startDate, end))),
    loadSeasonData(mon, end, today),
    daySummaries(addDays(today, -1), today).catch(() => [] as DaySummary[]),
    acceptedOfType("plan-accessory"),
    hevyOverrides().catch(() => ({} as Record<string, string>)),
    hevyKey() ? db().select({ data: schema.hevyWorkouts.data }).from(schema.hevyWorkouts).orderBy(desc(schema.hevyWorkouts.startTime)).limit(20).catch(() => []) : Promise.resolve([]),
  ]);
  const accessories: Accessory[] = accepted.flatMap((p) => typeof p.payload.exercise === "string" ? [{ exercise: p.payload.exercise, target: String(p.payload.target ?? "3x10") }] : []);
  const acts = data.acts;
  // How the recent sessions went (C5): check-in RPE and "heavy", and any pain, from the check-in or a pain note.
  const recentDates = [...new Set(acts.map(day))].sort().slice(-6);
  // v3: the watch's RPE for each session when GT rated it there (no check-in is asked any more).
  const [checkIns, notes, efforts] = await Promise.all([
    import("./strength-log-load").then((m) => m.getCheckIns(recentDates)).catch(() => ({} as Record<string, { rpe: number | null; feel: string | null; pain: string | null }>)),
    import("./session-notes").then((m) => m.notesFor({ dates: recentDates })).catch(() => []),
    import("./garmin").then((m) => m.watchEffort(acts.filter((a) => recentDates.includes(day(a))).map((a) => a.id))).catch(() => new Map<number, { rpe: number | null }>()),
  ]);
  const watchRpe = (dt: string) => acts.filter((a) => day(a) === dt).map((a) => efforts.get(a.id)?.rpe ?? null).find((x) => x !== null) ?? null;
  const sessionFeel: SessionFeel = Object.fromEntries(recentDates.map((dt) => {
    const c = checkIns[dt];
    const pained = notes.some((n) => n.date === dt && n.kind === "pain" && n.status !== "done");
    return [dt, { rpe: c?.rpe ?? watchRpe(dt), heavy: c?.feel === "heavy", pain: pained || c?.pain === "yes" || c?.pain === "little" }];
  }));
  // The plan's session contents: its original events (saved before the app took over the calendar) plus any still there.
  // The app's own events ("Planned by Claudio PT", "Done: ...") are not templates.
  const snap = await getSetting(SNAPSHOT_KEY).then((r) => (r ? JSON.parse(r) as { date: string; title: string; description: string | null }[] : [])).catch(() => []);
  const ours = (d: string | null) => /^(Planned by Claudio PT|Done: )/.test(d ?? "");
  const sources = [...snap, ...gym.filter((g) => !ours(g.description) && !snap.some((x) => x.date === g.date && x.title === g.title))];
  const planSessions = sources.flatMap((g) => { const p = g.description ? parsePlanSession(g.description, g.title) : null; return p ? [{ ...p, date: g.date }] : []; });
  const weeks = [mon, next].map((start) => ({ start, days: buildWeek(start, today, data).days }));
  const all = weeks.flatMap((w) => w.days);
  const preview = all.filter((d) => d.date >= today).slice(0, 7);
  const t = days.find((x) => x.date === today);
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  const recovery = { sleepH: num(t?.sleep?.total_h), hrvStatus: (t?.hrv?.status as string) ?? null, readiness: num(t?.training_readiness?.score), bodyBattery: num(t?.daily?.body_battery_at_wake) };
  const todayDay = all.find((d) => d.date === today)!;
  const workouts: Record<string, TodayWorkout> = {};
  // C9: an accepted "Full body → Upper + leg curl" card turns the next legs session (within 4 days) into upper + leg curl.
  const swaps = await acceptedOfType("swap-strength").catch(() => []);
  const swap = swaps.filter((p) => p.date && p.date >= addDays(today, -1)).at(-1);
  if (swap) {
    const target = preview.find((d) => d.date >= swap.date! && d.date <= addDays(swap.date!, 4) && !d.done && isLegs(d.session));
    if (target) {
      target.session = "upper"; target.title = `${SESSION_TITLE.upper} + leg curl`;
      target.flags = ["Recovery is off: upper + leg curl instead (you accepted the card)", ...target.flags];
    }
  }
  for (const d of preview) {
    const extra = swap && d.title?.endsWith("+ leg curl") ? [{ exercise: "Single-leg lying leg curl", target: "3x8/leg" }] : [];
    const w = todayWorkout(d, acts, d.date === today ? recovery : NO_RECOVERY, templatesFor(d.date, planSessions), [...accessories, ...extra], sessionFeel);
    if (w && extra.length && !w.exercises.some((e) => /leg curl/i.test(e.name))) w.exercises.push({ name: "Single-leg lying leg curl", target: "3x8/leg", lightTarget: "2x8/leg", last: null, priority: 2, plyo: false, note: "Added by the recovery card you accepted" });
    if (w) workouts[d.date] = w;
  }
  // v3 step 5: GT's gym tweaks. "Short on time" re-trims to 30 or 20 min; Swap (machine busy) renames the exercise.
  const gt = await activeGymTweaks(today).catch(() => ({ time: {}, swaps: {} } as Awaited<ReturnType<typeof activeGymTweaks>>));
  for (const [date, w] of Object.entries(workouts)) {
    const swaps = gt.swaps[date] ?? [];
    for (const s of swaps) w.exercises = w.exercises.map((e) => (e.name === s.from ? { ...e, name: s.to, note: `Swapped from ${s.from}${e.note ? `. ${e.note}` : ""}`, rx: undefined, last: null } : e));
    const min = gt.time[date];
    if (min) {
      const run = w.day.run;
      const fit = fitToTime(w.exercises, min, { light: w.day.light, hardRunToday: run && (isQuality(run.kind) || run.kind === "long") ? run.title : null, legsLight: w.planLight, tired: false, home: w.day.mode === "home", status: w.muscles });
      w.exercises = fit.exercises;
      w.why = [...w.why, ...fit.notes];
      w.minutes = min;
    }
    if (min || swaps.length) w.tweaked = { minutes: min ?? null, swaps };
  }
  const home = { legs: HOME["home-legs"].map(homeExercise), upper: HOME["home-upper"].map(homeExercise) };
  // Names GT logged in Hevy, most recent first: from the API when it's on, then from the Garmin descriptions.
  const loggedNames = [...new Set([
    ...hevyRecent.flatMap((r) => ((r.data as { exercises?: { title: string }[] }).exercises ?? []).map((e) => e.title)),
    ...[...acts].sort((a, b) => day(b).localeCompare(day(a))).flatMap((a) => (a.description ? parseSession(a.description).map((e) => e.name) : [])),
  ])];
  const rows = [...Object.values(workouts).flatMap((w) => w.exercises), ...home.legs, ...home.upper];
  return {
    today, weeks, preview, workouts, home,
    hevy: hevyNames(rows, overrides, loggedNames),
    workout: workouts[today] ?? null,
    next: all.find((d) => d.date > today && d.session && !d.done) ?? null,
  };
}

// Fit a strength session to the time GT has. The plan's session is the 45-minute base:
// 30 minutes drops the least important work, 60+ adds runner-specific extras that suit the day.
import type { Exercise } from "./strength-plan";
import type { MuscleStatus } from "./muscles";
import { coreIntoRests, dropOrder, dropReason, shortNote, type Scored } from "./strength/priority";

export type Fit = { light: boolean; hardRunToday: string | null; legsLight: boolean; tired: boolean; home?: boolean;
  /** Muscles over the last 7 days (lib/muscles.ts): decides what goes first when time is short. */
  status?: MuscleStatus[] };

const num = (s: string, re: RegExp) => { const m = s.match(re); return m ? Number(m[1]) : null; };

/** Rough minutes for one exercise row, rests included. */
export function estimateMin(e: Exercise, target = e.target): number {
  if (/warm/i.test(e.name)) return 5;
  if (e.inRests) return 1; // done in the rests of a main lift: only the walk to the bar
  if (/skip/i.test(target)) return 0;
  if (/ankle primer/i.test(e.name)) return /hop/i.test(target) ? 6 : 4;
  const sets = num(target, /(\d+)\s*(?:rounds|sets)/i) ?? num(target, /^(\d+)\s*[x×]/i) ?? (/easy sets/i.test(target) ? 2 : 3);
  if (/superset|abs:|\+/i.test(e.name)) return sets * 3.5;
  if (e.plyo) return sets * 2;
  const perLeg = /\/(leg|side|arm)/i.test(target) ? 1.2 : 1;
  const heavy = /squat|deadlift|bench|hip thrust/i.test(e.name) ? 3.3 : 2.5;
  return sets * heavy * perLeg;
}

export const total = (ex: Exercise[], light: boolean) => Math.round(ex.reduce((t, e) => t + estimateMin(e, light ? e.lightTarget : e.target), 0));

const x = (name: string, target: string, lightTarget: string, legs: boolean): Exercise & { legs: boolean } =>
  ({ name, target, lightTarget, last: null, priority: 3, plyo: false, legs });

// Extras for 60+, best first. Calves, adductors, shins and hamstrings are where runners break; core keeps form late in races.
const EXTRAS = [
  x("Seated calf raise", "3x12, slow down", "2 easy sets", true),
  x("Copenhagen plank", "3x20s/side", "2 easy sets", true),
  x("Single-leg glute bridge", "3x10/leg, 2 s squeeze at the top", "2 easy sets", true),
  x("Tibialis raise", "2x15", "2 easy sets", true),
  x("Dead bug", "3x8/side", "2x8/side", false),
  x("Side plank", "3x30s/side", "2x20s/side", false),
];
const has = (ex: Exercise[], name: string) => {
  const key = name.toLowerCase().replace(/\s*\(.*\)/, "").split(" ").slice(-2).join(" ");
  return ex.some((e) => e.name.toLowerCase().includes(key) || (/calf/.test(key) && /calf/i.test(e.name)) || (/copenhagen/.test(key) && /copenhagen/i.test(e.name)));
};

export function fitToTime(base: Exercise[], minutes: 20 | 30 | 45 | 60, f: Fit): { exercises: Exercise[]; notes: string[] } {
  const notes: string[] = [];
  let ex = [...base];
  const budget = minutes;
  if (minutes === 60) {
    if (f.tired) { notes.push("60+ minutes, but your recovery data says tired: kept to the base session. Use the spare time to stretch."); return { exercises: ex, notes }; }
    const noLegs = f.legsLight || Boolean(f.hardRunToday);
    const added: string[] = [];
    for (const e of EXTRAS) {
      if (total(ex, f.light) + estimateMin(e, f.light ? e.lightTarget : e.target) > budget + 8 || added.length >= 3) continue;
      if ((noLegs && e.legs) || has(ex, e.name) || (f.home && /seated|dumbbell/i.test(e.name))) continue;
      ex.push(e); added.push(e.name);
    }
    if (added.length) notes.push(`60+ minutes: added ${added.join(", ")}${noLegs ? (f.hardRunToday ? `, and no extra leg work after today's ${f.hardRunToday}` : ", and no extra leg work before the next key run") : ", the runner-specific work that prevents injuries"}.`);
    return { exercises: ex, notes };
  }
  if (total(ex, f.light) <= budget + 3) return { exercises: ex, notes };
  // Over budget. First, core goes into the rests of a main lift (one station, no extra time).
  const moved = coreIntoRests(ex);
  if (moved) { ex = moved.exercises; notes.push(`${moved.core} in the rests of ${moved.host.toLowerCase()}, at the same station.`); }
  // Then drop the lowest scores: arms first, never the plan's protected lifts, and never a row for a muscle that's
  // under target while a row for an over-target muscle remains. After a hard run, leg accessories go before upper work.
  const order = dropOrder(ex, f.status).sort((a, b) => {
    if (!f.hardRunToday) return 0;
    const leg = (n: string) => (/calf|tibialis|abduction|bridge/i.test(n) ? 0 : 1);
    return a.low.length === b.low.length ? leg(a.e.name) - leg(b.e.name) : 0;
  });
  const over = () => total(ex, f.light) > budget + 3;
  const dropped: string[] = [];
  // By name: trimming sets below makes new row objects.
  const drop = (s: (typeof order)[number]) => { ex = ex.filter((z) => z.name !== s.e.name); dropped.push(dropReason(s, f.status)); };
  // 1. Rows for muscles that aren't short this week.
  for (const s of order.filter((x) => !x.low.length)) { if (!over()) break; drop(s); }
  // 2. One set fewer, before giving up a row the session intro called a priority.
  let trimmed = false;
  if (over()) {
    ex = ex.map((e) => {
      if (/warm/i.test(e.name) || e.inRests) return e;
      const less = (t: string) => t.replace(/^(\d+)\s*[x×]/i, (_, n) => `${Math.max(2, Number(n) - 1)}x`).replace(/(\d+)\s*rounds/i, (_, n) => `${Math.max(2, Number(n) - 1)} rounds`);
      const t = less(e.target);
      if (t === e.target) return e;
      trimmed = true;
      const [a, b] = [e.target, t].map((x) => x.match(/^(\d+)\s*[x×]/i)?.[1]);
      return { ...e, target: t, rx: a && b && a !== b ? e.rx?.replace(`today ${a}×`, `today ${b}×`) : e.rx };
    });
  }
  // 3. Only then rows for short muscles, and say so, so it matches the session intro.
  const short: Scored[] = [];
  for (const s of order.filter((x) => x.low.length)) { if (!over()) break; drop(s); short.push(s); }
  if (dropped.length || trimmed) notes.push(`${minutes} minutes: main lifts first${dropped.length ? `, dropped ${dropped.join(", ")}` : ""}${trimmed ? `${dropped.length ? "," : ""} one set fewer on the rest` : ""}.`);
  if (short.length) notes.push(shortNote(short));
  return { exercises: ex, notes };
}

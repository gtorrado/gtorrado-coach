/**
 * C5: the next load for one exercise, from what GT actually lifted. Pure.
 *
 * 1. Estimated max (Epley, counting the reps GT had left): best set of the last 2 sessions.
 * 2. Today's load from that max for the plan's reps and 2 reps in reserve (heavy legs: 3-6 reps, 2-3 in reserve).
 * 3. If every set last time hit the reps with 2+ in reserve, at least one plate step more than last time.
 * 4. Caps from the strength doc: "+2.5-5 kg (max ~5%) per session", up to ~7.5% only when last time felt easy
 *    (RPE 6 or less), never more than 5 kg, and never up after a session GT called heavy or a session with pain.
 *    The smallest real jump is one step (2.5 kg on a bar or machine, 4 kg on a dumbbell pair), so that is always allowed.
 * 5. v3 autoregulation from the log alone (no check-in): every target rep hit → up next time (within the caps);
 *    reps missed → repeat the weight; a big miss (under 80% of the target reps) → drop about 5%.
 *
 * Dumbbell loads are pair totals (as the plan and the doc write them), except the one-arm row, which is per dumbbell.
 */
export type SetLog = { kg: number; reps: number };
export type PastSession = { date: string; sets: SetLog[]; rpe: number | null; heavy: boolean; pain: boolean };
export type Rx = { load: number; last: number; up: number; target: string; why: string; held: boolean; capped: boolean };

const DB_PAIR = /\bdb\b|dumbbell|step-?ups?/i;

export function stepFor(name: string): number {
  if (/one-arm|single-arm/i.test(name)) return 2;
  if (DB_PAIR.test(name)) return 4;
  return 2.5;
}

const roundTo = (x: number, step: number) => Math.round(x / step) * step;
const fmt = (x: number) => String(Math.round(x * 10) / 10);
const epley = (kg: number, reps: number) => kg * (1 + reps / 30);

/** "3x5 @ 82.5", "4x8 @ 100", "3x8/leg @ 32", "3x6-8 @ 52-56 total" → the parts the engine needs. */
export function parseRx(target: string): { sets: number; lo: number; hi: number; per: string; load: number | null; rest: string } | null {
  const m = target.match(/^(\d+)\s*[x×]\s*(\d+)(?:\s*-\s*(\d+))?(\/(?:leg|arm|side))?\s*(?:@\s*(\d+(?:\.\d+)?)(?:\s*-\s*\d+(?:\.\d+)?)?)?(.*)$/i);
  if (!m) return null;
  return { sets: Number(m[1]), lo: Number(m[2]), hi: Number(m[3] ?? m[2]), per: m[4] ?? "", load: m[5] ? Number(m[5]) : null, rest: m[6] ?? "" };
}

/** Working sets: drop warm-up sets well under the session's top load. Step-ups log both legs' reps, so halve them. */
export function workingSets(name: string, sets: SetLog[], perLeg: boolean): SetLog[] {
  const top = Math.max(0, ...sets.map((s) => s.kg));
  const work = sets.filter((s) => s.kg > 0 && s.kg >= top * 0.8);
  return perLeg && /step-?ups?/i.test(name) ? work.map((s) => ({ ...s, reps: Math.round(s.reps / 2) })) : work;
}

/** The biggest jump allowed from `last`, in kg. */
export function capKg(name: string, last: number, easy: boolean): number {
  const step = stepFor(name);
  const pct = roundTo(last * (easy ? 0.075 : 0.05), step);
  return Math.min(5, Math.max(step, pct));
}

export function prescribe(name: string, planTarget: string, history: PastSession[]): Rx | null {
  const p = parseRx(planTarget.trim());
  if (!p) return null;
  const past = [...history].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2)
    .map((s) => ({ ...s, sets: workingSets(name, s.sets, Boolean(p.per)) })).filter((s) => s.sets.length);
  if (!past.length) return null;
  const lastS = past[0];
  const last = Math.max(...lastS.sets.map((s) => s.kg));
  const step = stepFor(name);
  const rirTarget = 2;
  const rirOf = (s: PastSession) => (s.rpe !== null ? Math.max(0, Math.min(4, 10 - s.rpe)) : 2);
  const e1rm = Math.max(...past.flatMap((s) => s.sets.map((x) => epley(x.kg, x.reps + rirOf(s)))));
  const model = roundTo(e1rm / (1 + (p.lo + rirTarget) / 30), step);
  const blocked = lastS.heavy || lastS.pain || (lastS.rpe !== null && lastS.rpe >= 9);
  const hit = lastS.sets.every((s) => s.reps >= p.lo) && (lastS.rpe === null || lastS.rpe <= 8);
  const easy = lastS.rpe !== null && lastS.rpe <= 6;
  // v3: how much of the prescribed work was done last time (reps counted up to the target, per working set).
  // Sets skipped for time don't count as a miss: only the sets done are compared with the target.
  const doneSets = lastS.sets.slice(0, p.sets);
  const doneReps = doneSets.reduce((t, x) => t + Math.min(x.reps, p.lo), 0), targetReps = doneSets.length * p.lo;
  const bigMiss = doneReps < 0.8 * targetReps;
  let load = model;
  if (!blocked && hit && load <= last) load = last + step;
  const cap = capKg(name, last, easy);
  let capped = false, held = false;
  if (blocked) { if (load > last) { load = last; held = true; } }
  else if (load > last + cap) { load = last + cap; capped = true; }
  if (load > last && !hit) { load = last; held = true; }
  // Never lighter than last time (a hard session means hold the weight and own the reps, as the doc does),
  // except after a big miss: then about 5% off, at least one step.
  let dropped = false;
  if (bigMiss && last > step) { load = Math.min(last - step, Math.ceil((last * 0.95) / step - 1e-9) * step); dropped = true; held = false; capped = false; }
  else load = Math.max(load, last);
  load = Math.max(step, Math.round(load * 10) / 10);

  const reps = p.lo === p.hi ? String(p.lo) : `${p.lo}-${p.hi}`;
  const target = `${p.sets}x${reps}${p.per} @ ${fmt(load)}${p.rest}`;
  const best = lastS.sets.reduce((b, s) => (s.kg > b.kg || (s.kg === b.kg && s.reps > b.reps) ? s : b));
  const lastTxt = `${fmt(best.kg)}×${best.reps}${p.per && /step/i.test(name) ? p.per : ""}${lastS.rpe !== null ? ` @ RPE ${lastS.rpe}` : ""}`;
  const up = Math.round((load - last) * 10) / 10;
  const change = up > 0 ? ` (+${fmt(up)} kg${capped ? `, the most for one session` : ""})` : up < 0 ? ` (${fmt(up)} kg)` : " (same weight)";
  const reason = dropped ? `${doneReps} of ${targetReps} target reps last time, so about 5% off to rebuild` : blocked ? (lastS.pain ? "pain last time, so no increase" : lastS.heavy ? "it felt heavy last time, so no increase" : "last time was near the limit, so no increase")
    : !hit && up === 0 ? "own every rep first" : "";
  const why = `Last: ${lastTxt} → today ${p.sets}×${reps}${p.per} @ ${fmt(load)}${change}${reason ? `: ${reason}` : ""}.`;
  return { load, last, up, target, why, held, capped };
}

/**
 * One plan target, which may hold a top set and back-off sets ("1x4-5 @ 85 + 2x6 @ 80"): the first part is
 * prescribed, the others keep their ratio to it.
 */
export function prescribeTarget(name: string, target: string, history: PastSession[]): Rx | null {
  const parts = target.split(/\s+\+\s+/);
  const rx = prescribe(name, parts[0], history);
  if (!rx || parts.length === 1) return rx;
  const top = parseRx(parts[0])?.load;
  const rest = parts.slice(1).map((x) => {
    const q = parseRx(x);
    if (!q || q.load === null || !top) return x;
    const load = Math.min(rx.load, roundTo(rx.load * (q.load / top), stepFor(name)));
    return x.replace(/@\s*\d+(?:\.\d+)?/, `@ ${fmt(load)}`);
  });
  return { ...rx, target: [rx.target, ...rest].join(" + ") };
}

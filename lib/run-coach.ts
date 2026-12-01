// The running coach's reasoning, rule-based: why Runna planned a session, how to run and fuel it (GT runs before work),
// and where a finished run leaves GT against the London objective. The same inputs can go to the AI coach later.
import type { RunnaSegment } from "@/db/schema";
import type { ActivitySummary, DaySummary } from "./garmin";
import { addDays, planWeek } from "./dates";
import { isQuality, repReview } from "./runna";
import { raceTime, workoutVdot, type Prediction } from "./predict";
import { ATHLETE } from "./athlete";
import { tierLine, tierStates, type RunPhase } from "./run-objective";

export type Session = { date: string; kind: string; title: string; distanceKm: number | null; easyPaceLimit?: string | null; segments?: RunnaSegment[] | null; completed?: boolean;
  actual?: { laps?: { km: number; pace: string }[] } | null };

const GOAL = 241; // 4:01/km
const WEIGHT_KG = 75; // GT's food list, 25 Nov 2026
const sec = (p?: string | null) => { const m = p?.match(/(\d+):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`;
const hm = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`; // same as the forecast card
const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
const dist = (km: number) => (km >= 1 ? `${km} km` : `${Math.round(km * 1000)} m`);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const short = (t: string) => t.replace(/^W\d+\s+\w{3}\s+/, "").split(" - ").pop()!.trim();

const hardSegs = (s: Session) => (s.segments ?? []).filter((x) => x.effort === "hard" && x.pace && (x.km || x.minutes));
/** The main block: the most hard kilometres, faster pace on a tie. */
export function mainBlock(s: Session): RunnaSegment | null {
  return [...hardSegs(s)].sort((a, b) => ((b.km ?? 0) * (b.reps ?? 1)) - ((a.km ?? 0) * (a.reps ?? 1)) || (sec(a.pace)! - sec(b.pace)!))[0] ?? null;
}
const hardKm = (s: Session) => hardSegs(s).reduce((t, x) => t + (x.km ?? 0) * (x.reps ?? 1), 0);
const totalMin = (s: Session) => (s.distanceKm ?? 0) * 5.8; // easy-ish average for GT

/** Pure: which training zone a pace sits in, for today's fitness (Daniels). */
export function paceZone(p: number, paces: Prediction["paces"] | null): { key: string; text: string } | null {
  if (!paces) return null;
  const z = Object.fromEntries(paces.map((x) => [x.key, x.range])) as Record<string, [number, number]>;
  if (p < z.I[0] - 4) return { key: "R", text: "quicker than your interval pace: speed and running economy" };
  if (p <= z.I[1] + 3) return { key: "I", text: `your interval (VO2 max) pace, ${fmt(z.I[0])}-${fmt(z.I[1])}` };
  if (p < z.T[0] - 3) return { key: "10K", text: "between interval and threshold pace, about your 10K race pace" };
  if (p <= z.T[1] + 3) return { key: "T", text: `your threshold pace, ${fmt(z.T[0])}-${fmt(z.T[1])}` };
  if (p < z.M[0] - 3) return { key: "HM", text: "between threshold and marathon pace, about half-marathon pace" };
  if (p <= z.M[1] + 6) return { key: "M", text: `your marathon pace for today's fitness (${fmt(z.M[0])}-${fmt(z.M[1])})` };
  if (p < z.E[0]) return { key: "S", text: "steady: quicker than easy, slower than marathon pace" };
  return { key: "E", text: "easy pace" };
}

/** Pure: why Runna put this session in the plan, and why on this day. */
export function whyPlanned(s: Session, plan: Session[], paces: Prediction["paces"] | null, phase: RunPhase): string[] {
  const out: string[] = [];
  const main = mainBlock(s), mp = main ? sec(main.pace)! : null;
  const zone = mp !== null ? paceZone(mp, paces) : null;
  const vsGoal = mp !== null ? (mp < GOAL ? `${GOAL - mp} s/km quicker than` : mp > GOAL ? `${mp - GOAL} s/km slower than` : "exactly") : "";
  const segs = s.segments ?? [];
  const alternating = segs.some((x, i) => x.reps && segs[i + 1]?.reps === x.reps && x.effort === "hard" && segs[i + 1].effort === "hard" && x.pace !== segs[i + 1].pace);
  const strides = /burst|stride/i.test(segs.map((x) => x.label).join(" "));

  if (s.kind === "race") {
    out.push("A race inside the plan: a real result is the best evidence of your fitness, and practice for race-morning routine, pacing and fuelling. I'll re-forecast London from it.");
  } else if (s.kind === "long") {
    if (main && hardKm(s) >= 5) {
      out.push(`A marathon-specific long run: easy to start, then ${dist(hardKm(s))} at pace (${hardSegs(s).map((x) => `${x.km ? dist(x.km) : `${x.minutes} min`} at ${x.pace}`).join(", ")}). Running at a strong pace on legs that are already tired is exactly what the last 10 km of London asks for. It builds fatigue resistance and teaches your body to save glycogen at speed.`);
      if (mp !== null) out.push(`${main.pace}/km is ${vsGoal} goal pace${zone ? `, ${zone.text}` : ""}. ${mp > GOAL ? "These blocks creep closer to 4:01 as the plan goes on, mostly after Cascais." : "Goal pace inside a long run is the most race-specific work there is."}`);
    } else {
      out.push(`Time on feet. Runs over about 90 minutes grow more capillaries and mitochondria in the leg muscles, increase how much glycogen they store, and toughen tendons and bones for 42 km. Conversational pace gets those benefits without needing days to recover.`);
      if ((s.distanceKm ?? 0) >= 20) out.push(`At ${s.distanceKm} km it's also fuelling practice: in London you'll need 60-90 g of carbs an hour, and the gut only learns that by doing it.`);
    }
  } else if (isQuality(s.kind) && main) {
    const rep = main.km ?? 0;
    if (alternating) out.push(`Alternating paces with no rest between them. The fast part makes lactate and the "float" teaches your body to clear and reuse it while still running quickly (the lactate shuttle). It raises the pace you can hold before tiring, and it's how surges feel in a race.`);
    else if (zone?.key === "I" || zone?.key === "R" || (rep && rep <= 1.2 && mp! < GOAL - 25)) out.push(`A VO2 max session. ${main.reps ? `${main.reps} × ${dist(rep)}` : dist(rep)} at ${main.pace}/km, with ${main.rest ? main.rest.replace(" walking rest", " walking rests") : "short rests"}: the rests let you spend more total time near your maximum oxygen uptake than one long effort could. A higher maximum makes 4:01/km a smaller share of it, so it's easier to hold for 42 km.`);
    else if (zone?.key === "T" || zone?.key === "10K" || zone?.key === "HM" || rep >= 3) out.push(`A threshold session: ${main.reps ? `${main.reps} × ` : ""}${dist(rep)} at ${main.pace}/km, about the pace you could race for an hour. Threshold is the best single predictor of marathon pace, because you race a marathon at roughly 85-90% of it. Raising it pulls 4:01/km further into "comfortably hard".`);
    else if (zone?.key === "M") out.push(`Marathon-pace work. ${main.pace}/km is close to the pace you'll race, so it trains rhythm, economy and fuel use at exactly that speed.`);
    else out.push(`A quality session at ${main.pace}/km.`);
    if (mp !== null && !alternating) out.push(`${main.pace}/km is ${vsGoal} marathon goal pace${zone ? `, ${zone.text}` : ""}.`);
    if (strides) out.push("The short fast bursts in the warm-up wake up your nervous system and legs, so the first rep feels smooth instead of rusty.");
  } else {
    out.push(`An easy run: most of your weekly kilometres are like this. Easy volume builds the aerobic base (more mitochondria, a stronger heart) with little stress, and it doubles as recovery between key sessions. ${s.easyPaceLimit ? `Runna's ${s.easyPaceLimit}/km is a limit, not a target.` : ""} Running it slow is the point.`.trim());
  }

  // Where it sits: the hard-easy pattern.
  const key = (x: Session) => (isQuality(x.kind) || x.kind === "long") && x.date !== s.date;
  const before = [...plan].reverse().find((x) => x.date < s.date && x.date >= addDays(s.date, -4) && key(x));
  const after = plan.find((x) => x.date > s.date && x.date <= addDays(s.date, 4) && key(x));
  const gap = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
  if (isQuality(s.kind) || s.kind === "long") {
    if (before || after) out.push(`It sits ${[before ? `${gap(before.date, s.date)} day${gap(before.date, s.date) > 1 ? "s" : ""} after ${dayName(before.date)}'s ${short(before.title)}` : null, after ? `${gap(s.date, after.date)} day${gap(s.date, after.date) > 1 ? "s" : ""} before ${dayName(after.date)}'s ${short(after.title)}` : null].filter(Boolean).join(" and ")}, with easy running between. That hard-easy rhythm is how coaches make sure every key session gets fresh legs.`);
  } else if (before && gap(before.date, s.date) === 1) {
    out.push(`It's the day after ${dayName(before.date)}'s ${short(before.title)}: blood flow to help the legs recover, without adding stress${after && gap(s.date, after.date) === 1 ? `, and keeping you fresh for ${dayName(after.date)}'s ${short(after.title)}` : ""}.`);
  } else if (after && gap(s.date, after.date) === 1) {
    out.push(`It's the day before ${dayName(after.date)}'s ${short(after.title)}, so keep it gentle and arrive fresh.`);
  }
  out.push(`Week ${planWeek(s.date)} of 26, ${phase.name.toLowerCase()} block. ${phase.now}`);
  return out;
}

export type Readiness = { date: string; sleepH: number | null; hrv: string | null; score: number | null; recoveryH: number | null };
export function readinessOf(d: DaySummary | null | undefined): Readiness | null {
  if (!d) return null;
  return { date: d.date, sleepH: num(d.sleep?.total_h), hrv: typeof d.hrv?.status === "string" ? d.hrv.status.toLowerCase() : null,
    score: num(d.training_readiness?.score), recoveryH: num(d.training_readiness?.recovery_time_h) };
}

/** Pure: how to run and fuel this session, before work. `today` decides whether this morning's readiness applies. */
export function preRunTips(s: Session, today: string, ready: Readiness | null): string[] {
  const out: string[] = [];
  const main = mainBlock(s);
  const long = s.kind === "long", quality = isQuality(s.kind), mins = totalMin(s);
  // Execution.
  if (long && main && hardKm(s) >= 5) {
    out.push(`Run the first part truly easy, then ease into ${main.pace}/km over the first kilometre of the block rather than jumping to it. The skill is holding form and pace when the legs get heavy, not banking time early.`);
    out.push("Fuel during: a gel (or 25-30 g of carbs) every 25-30 minutes from about 40 minutes in, with water. Take one just before the pace block starts. Use the same gels you'll race on.");
  } else if (long) {
    out.push(`Conversational the whole way${s.easyPaceLimit ? `, no faster than ${s.easyPaceLimit}/km` : ""}. Even or slightly quicker in the second half; don't chase pace in the first 10 km.`);
    if (mins >= 90) out.push("Fuel during: a gel (or 25-30 g of carbs) every 25-30 minutes from about 40 minutes in, building towards 60-90 g an hour. Note what you took and how your stomach felt.");
  } else if (quality && main) {
    out.push(`A full warm-up first. Then start the first ${main.reps ? "rep" : "block"} at the slow end${main.paceMax ? ` (${main.paceMax}/km)` : ""} and settle onto ${main.pace}. The last rep should look like the first: even beats fast.`);
    if (main.rest) out.push(`Take the full ${main.rest.replace(" walking rest", " walk")} between reps. The rest is what lets the next rep be quality; cutting it turns a VO2 max session into a grind.`);
    out.push("Running quicker than target doesn't add fitness; it adds fatigue that costs you the next session.");
  } else {
    out.push(`Truly easy: conversational, and you finish feeling you could do more.${s.easyPaceLimit ? ` ${s.easyPaceLimit}/km is a ceiling, not a target.` : ""} Heart rate under about ${ATHLETE.easyCeil}; if it creeps above, slow down.`);
  }
  // Fuel before: GT always runs first thing, before work, with breakfast after.
  if (long && (mins >= 90 || hardKm(s) >= 5)) out.push(`Before: about ${Math.round(WEIGHT_KG * 1)} g of carbs 60-90 minutes before you set off (a bagel or 2 slices of toast with honey or jam, plus a banana), low in fat and fibre, with 500 ml of water. Set the alarm about 90 minutes early. If that's too early to eat, have half and a gel 15 minutes before.`);
  else if (quality) out.push("Before: 30-50 g of quick carbs 30-60 minutes before you head out (a banana and a slice of toast with honey or jam), or a gel 15 minutes before if your stomach won't take food that early. Water and your usual coffee are fine. Last night's carb-rich dinner does most of the work.");
  else out.push(`Before: ${mins <= 75 ? "an easy run this length is fine on water and your coffee" : "a light snack 30 minutes before (half a banana or a slice of toast with honey)"}. If you wake up hungry, half a banana 15-30 minutes before. Breakfast with carbs and protein within an hour after.`);
  // This morning's body, when the session is today; tonight's sleep when it's tomorrow.
  if (ready && s.date === today && ready.date === today && (quality || long)) {
    const low = (ready.score !== null && ready.score < 40) || (ready.sleepH !== null && ready.sleepH < 6.5);
    const hrvBad = ready.hrv && !/balanced/.test(ready.hrv);
    if (hrvBad) out.push(`Your HRV is ${ready.hrv} this morning, a sign your body is still under stress. Do the warm-up and decide: if the legs or breathing feel off, swap it for an easy run and move this session in Runna.`);
    else if (low) out.push(`Readiness is ${ready.score ?? "low"}${ready.sleepH ? ` after ${ready.sleepH.toFixed(1)} h of sleep` : ""}, but HRV is balanced, so the session stays on. If the legs are heavy after the warm-up, run the reps at the slow end or drop the last one. Missing a rep costs nothing; digging a hole costs a week.`);
  } else if (ready && s.date === addDays(today, 1) && ready.sleepH !== null && ready.sleepH < 7 && (quality || long)) {
    out.push(`Tonight: aim for 8 hours in bed (last night was ${ready.sleepH.toFixed(1)} h), and carbs at dinner.`);
  }
  return out;
}

/** Pure: Pa:HR decoupling (Friel): how much heart rate drifted against pace from the first half of a steady run to the
 *  second, in percent. Under 5% = aerobic endurance holds at this duration. Needs laps with pace and HR. */
export function decoupling(laps: { distance_km?: number | null; pace?: string | null; avg_hr?: number | null }[] | null | undefined): number | null {
  const ls = (laps ?? []).filter((l) => (l.distance_km ?? 0) >= 0.5 && sec(l.pace) && l.avg_hr).map((l) => ({ km: l.distance_km!, s: sec(l.pace)! * l.distance_km!, hr: l.avg_hr! }));
  const total = ls.reduce((t, l) => t + l.s, 0);
  if (ls.length < 6 || total < 40 * 60) return null;
  let t = 0;
  const half = [{ km: 0, s: 0, beats: 0 }, { km: 0, s: 0, beats: 0 }];
  for (const l of ls) { const h = half[t + l.s / 2 < total / 2 ? 0 : 1]; h.km += l.km; h.s += l.s; h.beats += l.hr * l.s; t += l.s; }
  const ef = half.map((h) => (h.km / h.s) / (h.beats / h.s));
  return Math.round(((ef[0] - ef[1]) / ef[0]) * 1000) / 10;
}

export type StandInput = {
  a: ActivitySummary; plan: Session | null; kind: string; prediction: Prediction | null;
  weeks: { easyPaceSec: number | null; easyHr: number | null }[]; longest: number; peakLongKm: number | null;
};

/** Pure: where this run leaves GT against the objective. */
export function standAfter({ a, plan, kind, prediction: p, weeks, longest, peakLongKm }: StandInput): string[] {
  const out: string[] = [];
  const dc = num(a.decoupling), rpe = num(a.rpe);
  if (isQuality(kind) && kind !== "race" && plan) {
    const reps = repReview(plan.segments ?? [], plan.actual?.laps, a.steps);
    const main = reps.filter((r) => r.km >= 0.4).sort((x, y) => y.km * y.done - x.km * x.done)[0];
    if (main && p) {
      const med = [...main.paces].sort((x, y) => x - y)[main.paces.length >> 1];
      const z = (a.hr_zones ?? {}) as Record<string, number>;
      const strained = (z.z5_min ?? 0) > ((z.z4_min ?? 0) + (z.z5_min ?? 0)) * 0.55;
      const v = workoutVdot({ title: "", date: "", repKm: main.km, reps: main.done, pace: med, strained });
      const need = p.needVdot - 1;
      out.push(`Reps like these (${dist(main.km)} at ${fmt(med)}) are what a runner with a fitness score of about ${v.toFixed(0)} runs. Your score today is ${p.fitnessToday.toFixed(1)} and sub-2:50 needs about ${need.toFixed(1)} on race day${strained ? ". Most of it was in zone 5, so I count it a point lower: controlled reps tell me more than all-out ones" : ""}.`);
      out.push(v >= need ? "That's already goal-level evidence: the job now is to keep stacking sessions like this, and build the endurance to use it for 42 km."
        : `${(need - v).toFixed(1)} points to find, and the plan should add about ${p.gain.toFixed(1)} by April${p.fitnessToday + p.gain >= need ? ", so you're on course" : ""}.`);
    }
  } else if (kind === "long") {
    const block = plan ? mainBlock(plan) : null;
    if (block && plan && hardKm(plan) >= 5) out.push(`The pace block was ${block.pace}/km, ${sec(block.pace)! - GOAL} s/km off goal pace. For week ${planWeek(plan.date)} that's on plan: these blocks close in on 4:01 after Cascais.`);
    if (dc !== null && !(block && plan && hardKm(plan) >= 5)) out.push(dc < 5
      ? `Heart rate drifted only ${Math.max(0, dc).toFixed(1)}% against pace from the first half to the second. Under 5% means your aerobic endurance holds comfortably at ${a.distance_km?.toFixed(0)} km. That's the base the marathon is built on.`
      : `Heart rate drifted ${dc.toFixed(1)}% against pace from the first half to the second. Above 5% means the endurance at this distance is still building (or you ran short of fuel or water). Expect it to fall as the long runs grow.`);
    if (rpe !== null && rpe >= 7) out.push(`You rated the effort ${rpe}/10, high for a long run. Tell me if something was off (sleep, fuel, a niggle).`);
    const lever = p?.levers.find((l) => l.key === "long");
    const peak = Math.max(peakLongKm ?? 32, longest);
    out.push(`Longest run now ${Math.round(longest)} km; the plan builds to ${Math.round(peak)} km.${lever && lever.secs > 60 ? ` The forecast counts on those: about ${Math.round(lever.secs / 60)} min of your London time depends on them.` : ""}`);
  } else {
    const ok = weeks.filter((w) => w.easyPaceSec && w.easyHr);
    if (ok.length >= 6) {
      const early = ok.slice(0, 3), late = ok.slice(-3);
      const avg = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;
      const ep = avg(early.map((w) => w.easyPaceSec!)), lp = avg(late.map((w) => w.easyPaceSec!)), eh = avg(early.map((w) => w.easyHr!)), lh = avg(late.map((w) => w.easyHr!));
      const better = ep - lp >= 5 && lh <= eh + 2, worse = lp - ep >= 5 && lh >= eh - 2;
      out.push(better ? `Your easy pace is ${Math.round(ep - lp)} s/km quicker than 12 weeks ago at about the same heart rate (${Math.round(lh)}). That's the aerobic engine growing.`
        : worse ? `Easy runs are ${Math.round(lp - ep)} s/km slower than 12 weeks ago at a similar heart rate. Usually that's fatigue from a big block (or backpack commutes) rather than lost fitness; worth watching.`
          : `Easy pace and heart rate are about where they were 12 weeks ago (${fmt(lp)}/km at ${Math.round(lh)}). The engine grows slowly; the 12-week view will show it.`);
    }
    if (dc !== null && (a.duration_min ?? 0) >= 50) out.push(`Heart-rate drift ${Math.max(0, dc).toFixed(1)}% against pace${dc < 5 ? ": steady, a sign this was truly aerobic." : ": a bit high for an easy run, so next time start slower."}`);
  }
  if (p) {
    const states = tierStates(p);
    out.push(`London forecast after the plan: ${hm(p.endMid)} (${hm(p.end[0])}-${hm(p.end[1])}). ${tierLine(states)}.`);
  }
  return out;
}

/** Pure: the shape of a planned week, in one line: kilometres, key sessions, and how much of it is easy. */
export function weekShape(week: Session[]): string | null {
  const runs = week.filter((s) => s.kind !== "stretch" && s.kind !== "strength");
  const km = runs.reduce((t, s) => t + (s.distanceKm ?? 0), 0);
  if (!km) return null;
  const hard = runs.reduce((t, s) => t + hardKm(s), 0);
  const keys = runs.filter((s) => isQuality(s.kind) || s.kind === "long").length;
  const easyPct = Math.round((1 - hard / km) * 100);
  return `${Math.round(km)} km: ${keys} key session${keys === 1 ? "" : "s"} and ${runs.length - keys} easy run${runs.length - keys === 1 ? "" : "s"}. About ${easyPct}% of the kilometres are easy${easyPct >= 75 ? ", close to the 80/20 split the best marathoners use" : ""}.`;
}

/** Pure: the race time a fitness score gives, for one-liners. */
export const timeFor = (vdot: number) => hm(raceTime(vdot));

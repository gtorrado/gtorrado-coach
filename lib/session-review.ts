// A coach-style review of one run, written from the numbers: what went well, what to work on, what's next.
// Rule-based for now; the same inputs can be handed to the AI coach once the API key is on.
import { aerobicByHr, ATHLETE } from "./athlete";
import type { ActivitySummary, DaySummary } from "./garmin";
import type { Planned } from "./review";
import { isQuality, repReview, warmupLap } from "./runna";
import { executionLesson } from "./coach/rules/execution";
import { gutTarget } from "./food/gut-plan";
import { planWeek } from "./dates";

/** went: what went well · stand: where this leaves you against the objective · work: what to improve · next: what's next */
export type CoachReview = { headline: string; went: string[]; work: string[]; next: string[]; stand?: string[]; /** C7: the execution lesson, about the run itself. */ lesson?: string[] };
/** What the run check-in adds to a review (C6). */
export type ReviewCheckIn = { rpe: number | null; backpack: boolean | null; fuelG: number | null; gut: number | null };

const GOAL = 241; // 4:01/km (sub-2:50 marathon pace) in seconds
const sec = (p?: string | null) => { const m = p?.match(/(\d+):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const dist = (km: number) => (km >= 1 ? `${km} km` : `${Math.round(km * 1000)} m`);
const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });

/** What GT told the coach about a day, read from their comments: things that push heart rate up at the same pace. */
export function contextFrom(comments: string[]) {
  const t = comments.join(" ");
  const kg = t.match(/(\d+(?:[.,]\d+)?)(?:\s*(?:-|\/|to)\s*(\d+(?:[.,]\d+)?))?\s*kg/i);
  return {
    backpack: /back ?pack|rucksack|\bbag\b|commut/i.test(t),
    backpackKg: kg ? (kg[2] ? `${kg[1]}-${kg[2]}` : kg[1]) : null,
    hills: /hill|elevation|climb|incline|uphill/i.test(t),
    heavyLegs: /heavy|tired|fatigue|dead legs|exhausted|sore legs|legs (?:felt|were) (?:bad|off)/i.test(t),
    ill: /\b(sick|ill|cold|flu|fever|covid|virus)\b/i.test(t),
    niggle: /\b(pain|injur|hurt|niggle|twinge)/i.test(t) ? (t.match(/\b(knee|calf|calves|achilles|shin|hamstring|foot|hip|ankle|glute|quad|back)/i)?.[1] ?? "") : null,
    glitch: /\b(gps|glitch|strap|sensor|watch (?:was|went)|wrong)/i.test(t),
    treadmill: /treadmill|indoor/i.test(t),
  };
}

/** Pure: how hilly a run was, from Garmin's climb per km. */
export function hilliness(a: ActivitySummary): { gain: number; perKm: number; flat: boolean } | null {
  const gain = num(a.elevation_gain_m), km = num(a.distance_km);
  if (gain === null || !km) return null;
  const perKm = gain / km;
  return { gain: Math.round(gain), perKm: Math.round(perKm), flat: perKm < 10 };
}

export function coachReview(a: ActivitySummary, plan: Planned | null, kind: string, day: DaySummary | null, upcoming: Planned[], comments: string[] = [], checkIn: ReviewCheckIn | null = null): CoachReview | null {
  if (!/running/.test(a.type ?? "")) return null;
  const ctx = contextFrom(comments), hills = hilliness(a);
  // v3: the backpack is detected from the route (or tagged in one tap), not asked.
  if (checkIn?.backpack != null) ctx.backpack = checkIn.backpack;
  const went: string[] = [], work: string[] = [], next: string[] = [];
  const z = (a.hr_zones ?? {}) as Record<string, number>;
  const zmin = [z.z1_min ?? 0, z.z2_min ?? 0, z.z3_min ?? 0, z.z4_min ?? 0, z.z5_min ?? 0];
  const ztot = zmin.reduce((s, x) => s + x, 0) || 1;
  const te = num(a.aerobic_te), ante = num(a.anaerobic_te), load = num(a.training_load), cad = num(a.avg_cadence);
  const sleep = num(day?.sleep?.total_h), hrv = (day?.hrv?.status as string | undefined)?.toLowerCase(), ready = num(day?.training_readiness?.score);
  let headline = "";
  // Garmin's zones are set from max heart rate, so a calm aerobic run at ~140 shows as zone 3. When GT's own effort rating
  // or a flat heart rate over the run says it was aerobic, trust that over the zone split.
  const rpe = num(a.rpe), dc = num(a.decoupling), z45share = (zmin[3] + zmin[4]) / ztot;
  const byHr = aerobicByHr(a.avg_hr, z45share);
  const calm = byHr === true || (byHr === null && z45share < 0.05 && ((rpe !== null && rpe <= 4) || (dc !== null && dc < 5)));
  const zoneNote = `Average HR ${Math.round(a.avg_hr ?? 0)}, under your easy ceiling of about ${ATHLETE.easyCeil}${rpe !== null ? `, and you rated it ${rpe}/10` : ""}: aerobic, the right effort. (Garmin calls part of it zone 3 because its zones come from max heart rate; from your 5K races your threshold is about ${ATHLETE.lthr}.)`;

  if (isQuality(kind) && kind !== "race") {
    const reps = repReview(plan?.segments ?? [], plan?.actual?.laps, a.steps);
    if (reps.length) {
      const allOn = reps.every((r) => r.onPace === r.done && r.done === r.planned);
      const main = reps[0];
      for (const r of reps) {
        const ps = r.paces;
        const list = ps.map(fmt).join(", ");
        const spread = ps.length > 1 ? Math.max(...ps) - Math.min(...ps) : 0;
        const fade = ps.length > 1 ? ps[ps.length - 1] - ps[0] : 0;
        const target = sec(r.target)!;
        if (r.onPace === r.done) went.push(`${dist(r.km)} reps right on ${r.target}: ${list}.${spread <= 4 ? " Very even, which is exactly the skill: knowing the pace without chasing the watch." : ""}${fade < 0 ? " You finished faster than you started, a sign there was more in the tank." : ""}`);
        else {
          const counts = [`${r.onPace} on target`, r.fast ? `${r.fast} quicker` : "", r.slow ? `${r.slow} slower` : ""].filter(Boolean).join(", ");
          const sprint = r.fast && ps.length > 1 && Math.min(...ps) === ps[ps.length - 1];
          const advice = sprint ? "The last one turned into a sprint finish. Even reps are the skill here: going quicker than target costs recovery without adding fitness."
            : r.fast >= r.slow ? `Run them at ${r.target} and bank the rest: quicker than target costs recovery without adding fitness.`
              : fade > 4 ? "They faded as the session went on: start the first one at target, not quicker, so the last one still lands."
                : "Check the recoveries were full and that you fuelled beforehand.";
          work.push(`${dist(r.km)} reps went ${list} against ${r.target} (${counts}). ${advice}`);
        }
        if (r === main && target < GOAL) went.push(`For context: ${r.target} is ${GOAL - target} s/km quicker than marathon goal pace (${fmt(GOAL)}). Work like this is what makes ${fmt(GOAL)} feel controlled in April.`);
      }
      headline = allOn ? `Excellent session: every rep on target. This is exactly how ${plan?.title ?? "it"} should be run.`
        : reps.every((r) => r.slow === 0) || reps.reduce((t, r) => t + r.slow + r.fast, 0) <= reps.reduce((t, r) => t + r.done, 0) / 4 ? `Good session. The work got done; the one thing to tidy up is pacing the reps evenly.`
          : `Solid effort, but some reps fell short of target. Worth a look at why before the next one.`;
    } else {
      const z45 = zmin[3] + zmin[4];
      headline = `${plan?.title ?? a.name ?? "Quality session"} done: ${Math.round(z45)} minutes in zones 4-5.`;
      went.push(`Average HR ${Math.round(a.avg_hr ?? 0)} across ${a.distance_km?.toFixed(1)} km. I can't see the rep splits for this one yet: they appear once Runna writes the laps to your calendar and the app syncs.`);
    }
    // Warm-up discipline: the lap matched to the plan's easy opening block.
    const wu = warmupLap(plan?.segments ?? [], plan?.actual?.laps, a.steps), limit = sec(plan?.easyPaceLimit);
    if (wu && limit && sec(wu.pace)! >= limit) went.push(`Warm-up at ${wu.pace}/km, nicely held back${plan?.easyPaceLimit ? ` (limit ${plan.easyPaceLimit})` : ""}. Easy warm-ups are why the reps felt good.`);
    else if (wu && limit && sec(wu.pace)! < limit) work.push(`Warm-up went out at ${wu.pace}/km, quicker than the ${plan!.easyPaceLimit} limit. Keep it truly easy: it's there to prepare you, not to train.`);
  } else if (kind === "long") {
    const p = sec(a.avg_pace);
    headline = `Long run banked: ${a.distance_km?.toFixed(1)} km at ${a.avg_pace ?? "?"}.`;
    const easyShare = (zmin[0] + zmin[1]) / ztot;
    if (easyShare >= 0.7) went.push(`${Math.round(easyShare * 100)}% of it in zones 1-2. That's the right effort: time on feet at an aerobic pace is what builds marathon endurance.`);
    else if (calm) went.push(zoneNote);
    else work.push(`Only ${Math.round(easyShare * 100)}% was in zones 1-2. Unless the plan had marathon-pace blocks, slow the long run down: the benefit comes from duration, not speed.`);
    if (p && p - GOAL > 0) went.push(`Average ${a.avg_pace}, ${p - GOAL} s/km slower than goal pace, which is right for a long run.`);
    if ((a.duration_min ?? 0) >= 90) work.push("Over 90 minutes: practise race fuelling every time (60-90 g carbs an hour from about 45 minutes in). Note what you used so it's dialled in for Cascais.");
  } else {
    const easyShare = (zmin[0] + zmin[1]) / ztot;
    const limit = sec(plan?.easyPaceLimit), p = sec(a.avg_pace);
    if (easyShare < 0.7 && calm && !ctx.backpack) { headline = "A proper easy run. Exactly what was asked."; went.push(zoneNote); }
    else if (easyShare >= 0.7) { headline = "A proper easy run. Exactly what was asked."; went.push(`${byHr ? `Average HR ${Math.round(a.avg_hr!)}, under your easy ceiling of about ${ATHLETE.easyCeil}` : `${Math.round(easyShare * 100)}% in zones 1-2${a.avg_hr ? `, average HR ${Math.round(a.avg_hr)}` : ""}`}. Easy days done easy are what let the hard days be hard.`); }
    else if (ctx.backpack) {
      // GT said they ran it as a commute with a backpack: extra load lifts HR at the same pace, so the drift isn't a pacing error.
      headline = "An easy commute run, with a backpack on.";
      went.push(`${Math.round(easyShare * 100)}% in zones 1-2${a.avg_hr ? `, average HR ${Math.round(a.avg_hr)}` : ""}, carrying ${ctx.backpackKg ? `a ${ctx.backpackKg} kg` : "a"} backpack. Extra weight adds roughly 5-10 bpm at the same pace, so allowing for it this was an easy run.`);
      if (hills) went.push(hills.flat
        ? `On the route: Garmin logged ${hills.gain} m of climbing over ${a.distance_km?.toFixed(1)} km (about ${hills.perKm} m per km). That's gentle, too little to move heart rate much, so the backpack is the main reason for the higher HR.`
        : `On the route: Garmin logged ${hills.gain} m of climbing over ${a.distance_km?.toFixed(1)} km (about ${hills.perKm} m per km). That's hilly enough to lift heart rate on its own.`);
      work.push("On backpack commutes, run by feel and keep HR under about 140 rather than chasing zone 2. Do the zone 2 work on your runs without the bag.");
    }
    else { headline = "This one drifted harder than an easy run should be."; if (ctx.hills && hills) went.push(`On the route: Garmin logged ${hills.gain} m of climbing over ${a.distance_km?.toFixed(1)} km (about ${hills.perKm} m per km), ${hills.flat ? "which is gentle and doesn't explain much of the HR" : "which is hilly enough to lift heart rate"}.`); work.push(`${Math.round((1 - easyShare) * 100)}% of the time was in zone 3 or above${a.avg_hr ? ` (average HR ${Math.round(a.avg_hr)})` : ""}. Slow down until the HR settles under about ${ATHLETE.easyCeil}, even if the pace looks slow: that's where the aerobic engine is built.`); }
    if (limit && p && p < limit) work.push(`Average ${a.avg_pace} was quicker than the ${plan!.easyPaceLimit} easy limit.`);
  }

  if (cad && cad < 170 && isQuality(kind)) work.push(`Cadence averaged ${Math.round(cad)} steps a minute, including the walks. On the fast reps, think quick, light steps rather than reaching out with the stride.`);
  if (sleep !== null || hrv || ready !== null) {
    const ok = (sleep === null || sleep >= 7) && (!hrv || hrv === "balanced") && (ready === null || ready >= 60);
    const facts = [sleep !== null ? `${sleep.toFixed(1)} h sleep` : null, hrv ? `HRV ${hrv}` : null, ready !== null ? `readiness ${ready}` : null].filter(Boolean).join(", ");
    (ok ? went : work).push(ok ? `You came in recovered (${facts}), and it showed.` : `You started the day under-recovered (${facts}). Good that it got done; ${isQuality(kind) ? "on days like this it's fine to run the reps at the slow end of the range" : "on days like this keep the pace truly easy"}.`);
  }

  // What GT told the coach about this run.
  if (ctx.glitch) {
    for (let i = work.length - 1; i >= 0; i--) if (/\d:\d\d|HR|heart|zone|reps went/.test(work[i])) work.splice(i, 1);
    went.unshift("You flagged a watch or GPS glitch, so I haven't judged pace or heart rate on this one.");
  }
  if (ctx.treadmill) went.push("On a treadmill the watch's pace can be off by 5-10 s/km either way, so I read effort and heart rate more than pace. A 1% incline makes it closer to running outside.");
  if (ctx.heavyLegs) work.push(isQuality(kind)
    ? "You said your legs felt heavy. Some of that is the plan working: fatigue builds through a block. If it's still there after 2 easy days, or HRV dips, tell me and we'll make the next session lighter."
    : "You said your legs felt heavy. Easy pace, extra sleep and carbs at every meal for the next 48 hours. If it lasts into the next key session, run it at the slow end of the ranges.");
  if (ctx.ill) work.unshift("You mentioned feeling unwell. Symptoms only above the neck (runny nose): easy running is fine. Fever, chest or aches: rest until they're gone, and skip the next quality session. Fitness won't fade in a few days off.");
  if (ctx.niggle !== null) work.unshift(`You flagged ${ctx.niggle ? `your ${ctx.niggle.toLowerCase()}` : "a niggle"}. If it changes how you run or gets worse during a run, stop. Easy runs only until it's gone for 2 days in a row; still there after 3 days, see a physio. Tell the Strength check-in too, so it stays off that area.`);

  // What's next: recovery from this one, then the next key session.
  if ((te ?? 0) >= 4 || (ante ?? 0) >= 3 || (load ?? 0) >= 250) next.push(`Big day${load ? ` (training load ${Math.round(load)})` : ""}${te ? `, aerobic effect ${te.toFixed(1)}` : ""}. Within an hour: about 1 g of carbs per kg and 25-30 g protein, then make the next 24-48 hours genuinely easy.`);
  const key = upcoming.find((u) => isQuality(u.kind) || u.kind === "long");
  if (key) next.push(key.kind === "long"
    ? `Next key session: ${key.title} on ${dayName(key.date)}. Carb up the day before, and treat it as fuelling practice for Cascais.`
    : `Next key session: ${key.title} on ${dayName(key.date)}. Arrive fresh: keep the runs before it easy and get 7 h+ of sleep.`);
  const tomorrow = upcoming.find((u) => u.date > (a.start_local ?? "").slice(0, 10));
  if (tomorrow && tomorrow.kind === "easy" && tomorrow !== key) next.push(`Tomorrow's ${tomorrow.title} is recovery: ${tomorrow.easyPaceLimit ? `no faster than ${tomorrow.easyPaceLimit}/km` : "conversational pace"}.`);

  const runDate = (a.start_local ?? "").slice(0, 10);
  const lesson = executionLesson({
    kind: isQuality(kind) && kind !== "race" ? (["intervals", "tempo", "threshold"].includes(kind) ? kind : "intervals") : kind,
    reps: isQuality(kind) ? repReview(plan?.segments ?? [], plan?.actual?.laps, a.steps).map((r) => ({ paces: r.paces, target: sec(r.target) ?? 0 })) : undefined,
    decoupling: num(a.decoupling), avgPace: sec(a.avg_pace), easyCap: sec(plan?.easyPaceLimit), avgHr: num(a.avg_hr), easyCeil: ATHLETE.easyCeil,
    backpack: checkIn?.backpack ?? (ctx.backpack || null), rpe: checkIn?.rpe ?? num(a.rpe), minutes: num(a.duration_min),
    fuelG: checkIn?.fuelG ?? null, gut: checkIn?.gut ?? null, gutTarget: runDate ? gutTarget(planWeek(runDate)) : null,
  });
  return { headline, went: went.slice(0, 4), work: work.slice(0, 3), next: next.slice(0, 3), lesson };
}

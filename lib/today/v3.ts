/**
 * v3 step 3: Today, the 10-second screen. Pure helpers for the recovery line, today's training (with fuel)
 * and the 7-day strip. Every figure comes from the metrics service or the plan; nothing is asked.
 */
import type { Metrics } from "../metrics";
import type { Flag } from "../flags";
import { fuelPlan } from "../food/gut-plan";
import { preRunFuel } from "./next-action";

const QUALITY = ["tempo", "intervals", "threshold", "race"];

// ---------- 1. Recovery line ----------

export type RecoveryVerdict = { tone: "good" | "warn" | "bad"; label: "Recovered" | "Tired: keep it easy" | "Back off today" | "No data yet" };
export type RecoveryNum = { key: "sleep" | "hrv" | "rhr"; label: string; value: string; arrow: "up" | "down" | "flat" | null; tone: "good" | "warn" | "bad" | "plain"; vs: string };

/** Sleep (last night vs target), HRV and resting HR (7-day vs the 60-day normal): three numbers with arrows. */
export function recoveryNums(m: Metrics): RecoveryNum[] {
  const lastNightH = m.sleep.lastNightH;
  const out: RecoveryNum[] = [];
  const target = m.sleep.targetH;
  const sh = lastNightH ?? m.sleep.avg7H;
  if (sh != null) {
    const gap = sh - target;
    out.push({ key: "sleep", label: "Sleep", value: `${sh.toFixed(1)} h`, arrow: gap >= 0 ? "up" : "down",
      tone: gap >= -0.3 ? "good" : gap >= -1 ? "warn" : "bad", vs: `${lastNightH != null ? "last night" : "7-night average"}, target ${target} h` });
  }
  const base = (key: "hrv" | "rhr", label: string, b: Metrics["hrv"], unit: string, higherIsBetter: boolean) => {
    if (b.avg7 == null) return;
    const delta = b.delta ?? 0, swc = b.swc ?? 0;
    const worse = higherIsBetter ? delta < -swc : delta > swc;
    out.push({ key, label, value: `${Math.round(b.avg7)}${unit}`, arrow: b.trend,
      tone: worse ? (b.daysOff >= 3 ? "bad" : "warn") : "good", vs: b.baseline != null ? `7-day average, normal ${Math.round(b.baseline)}${unit}` : "7-day average" });
  };
  base("hrv", "HRV", m.hrv, " ms", true);
  base("rhr", "Resting HR", m.rhr, "", false);
  return out;
}

/**
 * One verdict from the readiness rules (not Garmin's score): any stop flag or two numbers off for 3+ days →
 * back off; a warn flag or any number off → tired; else recovered.
 */
export function recoveryVerdict(nums: RecoveryNum[], flags: Flag[]): RecoveryVerdict {
  if (!nums.length) return { tone: "warn", label: "No data yet" };
  const bad = nums.filter((n) => n.tone === "bad").length, warn = nums.filter((n) => n.tone === "warn").length;
  if (flags.some((f) => f.level === "stop") || bad >= 2) return { tone: "bad", label: "Back off today" };
  if (flags.some((f) => f.level === "warn" && f.code !== "readiness-recovery-only") || bad === 1 || warn >= 2) return { tone: "warn", label: "Tired: keep it easy" };
  return { tone: "good", label: "Recovered" };
}

/** The "Why?" behind the verdict: 3-5 short lines. */
export function recoveryWhy(nums: RecoveryNum[], flags: Flag[], v: RecoveryVerdict): string[] {
  const lines = nums.map((n) => `${n.label} ${n.value}: ${n.vs}.`);
  for (const f of flags.filter((x) => x.level !== "info").slice(0, 2)) lines.push(f.text);
  lines.push(v.tone === "good" ? "All three at or near your normal, so the plan stands as written."
    : v.tone === "warn" ? "One sign is off: do the session, but keep easy runs truly easy and don't chase paces."
      : "Several signs are off for days: swap hard work for easy or rest until they come back.");
  return lines.slice(0, 5);
}

// ---------- 3. Today's training ----------

/** Rough minutes for a planned run: easy 6:00/km, long 5:20/km, quality 5:10/km (warm-ups included). */
export function runMinutes(kind: string, km: number | null): number | null {
  if (!km) return null;
  const pace = kind === "long" ? 5.33 : QUALITY.includes(kind) ? 5.17 : 6;
  return Math.round(km * pace);
}

/** During-run fuel: none under 75 min; optional at 75-90; the gel plan (g/h, timings) from 90 min. */
export function duringRunFuel(minutes: number | null, week: number): string | null {
  if (minutes == null || minutes < 75) return null;
  if (minutes < 90) return `During (about ${minutes} min): water is fine; one gel at 40 min if you want the practice.`;
  const fp = fuelPlan(minutes, week);
  if (!fp) return null;
  return `During (about ${minutes} min): ${fp.count} × ${fp.product.name} at ${fp.times.join(", ")} min, ${fp.gph} g carbs an hour, plus electrolyte.`;
}

export type TrainingRun = { title: string; kind: string; summary: string; km: number | null; done: boolean; easyPaceLimit: string | null };
export type TrainingCard = {
  mode: "train" | "rest" | "recovery-week" | "done";
  run: (TrainingRun & { preFuel: string | null; duringFuel: string | null; why: string }) | null;
  gym: { title: string; done: boolean; why: string | null } | null;
  /** Evening once today is done: tomorrow's run, so the night before is covered. */
  tomorrow: { title: string; kind: string; preFuel: string | null; duringFuel: string | null } | null;
};

const runWhy = (r: TrainingRun) =>
  r.kind === "long" ? "Long runs build the endurance the marathon's last 10 km needs. Conversational pace; the gels are race practice."
    : r.kind === "intervals" ? "Short fast reps raise your VO2 max, the ceiling for every pace below it. Hit the target, don't beat it."
      : r.kind === "tempo" || r.kind === "threshold" ? "Running at threshold teaches your body to clear lactate, so marathon pace feels easier. Controlled, not all-out."
        : r.kind === "race" ? "A race is a test of where you stand. Pace the first half like the plan says."
          : `Easy running builds aerobic base and recovers you for the key sessions.${r.easyPaceLimit ? ` Stay slower than ${r.easyPaceLimit}/km.` : " Conversational pace."}`;

export function trainingCard(x: {
  hour: number; week: number; recoveryWeek: boolean;
  run: TrainingRun | null; gym: { title: string; done: boolean; why: string | null } | null;
  tomorrowRun: { title: string; kind: string; km: number | null } | null;
}): TrainingCard {
  if (x.recoveryWeek) return { mode: "recovery-week", run: x.run ? { ...x.run, preFuel: null, duringFuel: null, why: "Recovery week: sleep, HRV and resting HR back to normal is the goal." } : null, gym: null, tomorrow: null };
  const run = x.run ? {
    ...x.run,
    preFuel: x.run.done ? null : preRunFuel(x.run.kind, x.run.km).replace(/^Fuel: /, "Before: "),
    duringFuel: x.run.done ? null : duringRunFuel(runMinutes(x.run.kind, x.run.km), x.week),
    why: runWhy(x.run),
  } : null;
  const allDone = (!x.run || x.run.done) && (!x.gym || x.gym.done);
  const tm = x.tomorrowRun;
  const tomorrow = allDone && x.hour >= 17 && tm ? {
    title: tm.title, kind: tm.kind,
    preFuel: preRunFuel(tm.kind, tm.km).replace(/^Fuel: /, "Before: "),
    duringFuel: duringRunFuel(runMinutes(tm.kind, tm.km), x.week),
  } : null;
  const mode = !x.run && !x.gym ? "rest" : allDone ? "done" : "train";
  return { mode, run, gym: x.gym, tomorrow };
}

// ---------- 4. This week ----------

export type StripDay = { date: string; dow: string; day: number; today: boolean; past: boolean; run: { title: string; kind: string } | null; gym: string | null; travel: string | null; done: { run: boolean; gym: boolean } };

/** Monday to Sunday of today's week (from = that Monday), so what's done this week shows alongside what's to come. */
export function weekStrip(today: string, days: { date: string; run: { title: string; kind: string } | null; gym: string | null; runDone?: boolean; gymDone?: boolean }[], trips: { title: string; startDate: string; endDate: string }[], from = today): StripDay[] {
  const out: StripDay[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(`${from}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + i);
    const date = d.toISOString().slice(0, 10);
    const x = days.find((y) => y.date === date);
    const trip = trips.find((t) => t.startDate <= date && t.endDate >= date);
    out.push({ date, dow: d.toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" }), day: d.getUTCDate(), today: date === today, past: date < today,
      run: x?.run ?? null, gym: x?.gym ?? null, travel: trip?.title ?? null, done: { run: Boolean(x?.runDone), gym: Boolean(x?.gymDone) } });
  }
  return out;
}

/** The run's short name: "Kensington and Chelsea - W7 Mon Intervals - K200s" → "K200s"; "12km Easy Run" stays. */
export const shortTitle = (t: string) => t.split(" - ").pop()!.trim();

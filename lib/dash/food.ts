import { range } from "@/lib/nutrition";
/** Food dashboard: the week ahead's carb targets from the run plan, protein, weight trend and fuelling notes. */
import { and, asc, gte, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, londonDate } from "../dates";
import { daySummaries, type DaySummary } from "../garmin";
import { byPriority, type Insight } from "../insights";
import { dayType, targets, type DayType } from "../nutrition";
import { avg, inWeek, lastWeeks, round1, shortDate, weekdayShort } from "../weeks";

export type FoodDay = { date: string; label: string; type: DayType; typeLabel: string; carbs: [number, number]; run: string | null };

export type FoodDash = {
  today: string;
  weightKg: number | null;
  week: FoodDay[];
  weight: { label: string; value: number | null }[];
  nextLong: { date: string; title: string; distanceKm: number | null } | null;
  notes: Insight[];
  /** v3 Fuel: the Runna runs from today to 8 days ahead. */
  runs: Run[];
};

export type Run = { date: string; kind: string; title: string; distanceKm: number | null; durationMin: number | null };

export function buildFood(today: string, runs: Run[], days: DaySummary[]): FoodDash {
  const weights = days.map((d) => ({ date: d.date, w: typeof d.body?.weight_kg === "number" ? d.body.weight_kg : null }));
  const weightKg = [...weights].reverse().find((x) => x.w !== null)?.w ?? null;
  const kg = weightKg ?? 75;
  const week: FoodDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i);
    const kinds = runs.filter((r) => r.date === date).map((r) => r.kind);
    const tomorrow = runs.filter((r) => r.date === addDays(date, 1)).map((r) => r.kind);
    const t = targets(dayType(kinds, tomorrow), kg);
    return { date, label: i === 0 ? "Today" : weekdayShort(date), type: t.type, typeLabel: t.label, carbs: t.carbsG, run: runs.find((r) => r.date === date)?.title ?? null };
  });
  const weight = lastWeeks(today, 12).map((start) => ({ label: shortDate(start), value: (() => { const v = avg(weights.filter((x) => inWeek(start, x.date)).map((x) => x.w)); return v === null ? null : round1(v); })() }));
  const nl = runs.find((r) => r.date >= today && r.kind === "long") ?? null;
  const dash: FoodDash = { today, weightKg, week, weight, nextLong: nl && { date: nl.date, title: nl.title, distanceKm: nl.distanceKm }, notes: [], runs };
  dash.notes = foodNotes(dash, runs);
  return dash;
}

export function foodNotes(d: FoodDash, runs: Run[]): Insight[] {
  const out: Insight[] = [];
  const t = d.week[0];
  if (t.type === "pre-long") {
    out.push({ code: "food-preload", level: "act", text: `Long run tomorrow: aim for ${range(t.carbs)} g of carbs today, with a carb-heavy dinner (rice, pasta, potatoes, bread) and less fibre and fat in the evening.` });
  } else if (t.type === "long") {
    out.push({ code: "food-long-day", level: "act", text: `Long-run day: breakfast with 1-2 g carbs per kg about 2-3 h before, then refuel within an hour after with carbs and 30-40 g protein.` });
  } else if (t.type === "quality") {
    out.push({ code: "food-quality", level: "info", text: `Quality day: ${t.carbs[0]} g carbs, with a carb snack 60-90 min before the session.` });
  } else {
    out.push({ code: "food-easy", level: "info", text: `${t.typeLabel}: ${range(t.carbs)} g carbs today. Protein 130-150 g in 4 meals of about 35 g.` });
  }

  const longRun = runs.find((r) => r.date >= d.today && r.kind === "long" && (r.durationMin ?? 0) >= 90);
  if (longRun) {
    out.push({ code: "food-fuel-long", level: "info", text: `${longRun.title} (${weekdayShort(longRun.date)}) is over 90 min: take 60-90 g carbs per hour from 30-40 min in, and practise race-day gels. Check every gel and bar label for nuts.` });
  }

  const w = d.weight.map((x) => x.value).filter((v): v is number => v !== null);
  if (w.length >= 4) {
    const change = round1(w[w.length - 1] - w[w.length - 4]);
    if (change <= -1.5) out.push({ code: "food-weight-down", level: "watch", text: `Weight down ${Math.abs(change)} kg in about 3 weeks. With mileage rising, that usually means under-fuelling: add a carb snack around runs.` });
    else if (change >= 1.5) out.push({ code: "food-weight-up", level: "info", text: `Weight up ${change} kg in about 3 weeks. Some of that is water stored with carbs in heavy weeks; watch the trend, not single days.` });
    else out.push({ code: "food-weight-steady", level: "good", text: `Weight steady around ${w[w.length - 1]} kg over the last 3 weeks.` });
  } else if (d.weightKg === null) {
    out.push({ code: "food-no-weight", level: "info", text: "No weight readings in Garmin yet, so targets assume 75 kg. Weigh in on a Garmin scale or add it in Garmin Connect to personalise them." });
  }
  out.push({ code: "food-allergy", level: "info", text: "Nut allergy: gels, bars and granola often contain or may contain nuts. Check labels, especially new brands." });
  return byPriority(out);
}

export async function getFood(today = londonDate()): Promise<FoodDash> {
  const from = lastWeeks(today, 12)[0];
  const [runs, days] = await Promise.all([
    db().select({ date: schema.runnaSessions.date, kind: schema.runnaSessions.kind, title: schema.runnaSessions.title, distanceKm: schema.runnaSessions.distanceKm, durationMin: schema.runnaSessions.durationMin })
      .from(schema.runnaSessions).where(and(gte(schema.runnaSessions.date, today), lte(schema.runnaSessions.date, addDays(today, 8)))).orderBy(asc(schema.runnaSessions.date)),
    daySummaries(from, today).catch(() => [] as DaySummary[]),
  ]);
  return buildFood(today, runs, days);
}

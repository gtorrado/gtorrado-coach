/**
 * v3 step 8: the Fuel tab, pure. Run fuel for the next runs, the gel log summary and the race fuelling plans
 * (Cascais, London) from knowledge/nutrition-plan.md: carb load, race morning, gels, fluids, nitrate. Nut-free.
 */
import { addDays } from "../dates";
import { gutTarget, productByKey } from "../food/gut-plan";
import { fluidPlan } from "../food/sweat";
import { duringRunFuel, runMinutes } from "../today/v3";
import { preRunFuel } from "../today/next-action";

export type FuelRun = { date: string; kind: string; title: string; distanceKm: number | null };
export type RunFuel = { date: string; title: string; minutes: number | null; before: string; during: string | null };

const strip = (t: string) => t.replace(/^W\d+\s+\w{3}\s+/, "");

/** Today's run (if any) and the next run over 75 minutes in the coming week, each with before and during fuel. */
export function runFuel(today: string, runs: FuelRun[], week: (date: string) => number): RunFuel[] {
  const one = (r: FuelRun): RunFuel => {
    const minutes = runMinutes(r.kind, r.distanceKm);
    return { date: r.date, title: strip(r.title), minutes, before: preRunFuel(r.kind, r.distanceKm).replace(/^Fuel: /, ""), during: duringRunFuel(minutes, week(r.date))?.replace(/^During \(about \d+ min\): /, "") ?? null };
  };
  const out: RunFuel[] = [];
  const t = runs.find((r) => r.date === today);
  if (t) out.push(one(t));
  const big = runs.find((r) => r.date > today && r.date <= addDays(today, 7) && (runMinutes(r.kind, r.distanceKm) ?? 0) >= 75);
  if (big) out.push(one(big));
  return out;
}

export type GelEntry = { id: number | null; date: string; product: string; gph: number | null; gut: number; note: string | null };
export type GelSummary = { product: string; name: string; runs: number; avgGut: number; maxGph: number | null; last: string };

export const gelName = (p: string) => productByKey(p)?.name ?? p;

/** Per product: runs, average gut score and the highest g/h tolerated, best first. Old run check-ins count too. */
export function gelSummary(entries: GelEntry[]): GelSummary[] {
  const by = new Map<string, GelEntry[]>();
  for (const e of entries) by.set(e.product, [...(by.get(e.product) ?? []), e]);
  return [...by.entries()].map(([product, xs]) => {
    const gphs = xs.filter((x) => x.gut >= 7 && x.gph != null).map((x) => x.gph!);
    return { product, name: gelName(product), runs: xs.length, avgGut: Math.round((xs.reduce((a, x) => a + x.gut, 0) / xs.length) * 10) / 10,
      maxGph: gphs.length ? Math.max(...gphs) : null, last: xs.map((x) => x.date).sort().at(-1)! };
  }).sort((a, b) => b.avgGut - a.avgGut || b.runs - a.runs);
}

/** The gel to pack: the best-scoring product (gut 7+ on average), else null (the plan's default). */
export function bestGel(s: GelSummary[]): GelSummary | null {
  return s.find((x) => x.avgGut >= 7) ?? null;
}

export type RaceFuel = { key: "cascais" | "london"; name: string; date: string; sections: { title: string; lines: string[] }[] };

const g = (perKg: number, kg: number) => Math.round((perKg * kg) / 10) * 10;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Race fuelling plans. kg sets the grams; sweat (L/h) sets fluids; gel is the product to race with. */
export function racePlans(kg: number, sweatLph: number | null, gel: GelSummary | null, goalSecs: number): RaceFuel[] {
  const gelLabel = gel ? gel.name : "your race gel (pick by mid-February)";
  const cascais = "2027-02-07", london = "2027-04-25";
  const lMin = Math.round(goalSecs / 60);
  const gph = Math.min(gutTarget(26), gel?.maxGph ?? gutTarget(26));
  const per = productByKey(gel?.product)?.carbsG ?? 40;
  const lGels = Math.max(3, Math.round((gph * (lMin - 15)) / 60 / per));
  const every = Math.round((lMin - 30) / lGels);
  const fluids = (min: number) => sweatLph ? fluidPlan(sweatLph, kg, min, "Fluids").lines.slice(0, 2) : ["Do the sweat test (below) to set this. Until then: a few sips at most stations, electrolyte the day before."];
  return [
    { key: "cascais", name: "Cascais Half", date: cascais, sections: [
      { title: "Days before", lines: [`Normal training diet, then about 7 g/kg (${g(7, kg)} g carbs) on ${day(addDays(cascais, -1))}: no full carb load for a half.`, "Low fibre and fat at dinner the night before; nothing new."] },
      { title: "Nitrate", lines: [`A pint of beetroot juice with dinner ${day(addDays(cascais, -4))} to ${day(addDays(cascais, -1))}.`, "One Beet It Sport Nitrate 400 shot 2-3 h before the start (test it before a long run in January).", "No antibacterial mouthwash that week."] },
      { title: "Race morning", lines: [`Breakfast 2.5-3 h before: about 1.5 g/kg (${g(1.5, kg)} g carbs), toast or bagel with honey, a banana.`, `Coffee about 3 mg/kg (about ${Math.round((3 * kg) / 5) * 5} mg) 45-60 min before.`, "One gel 10-15 min before the start."] },
      { title: "During", lines: [`One ${gelLabel} at about 40 min, a second at 60 min if the gut is happy.`, ...fluids(81)] },
    ] },
    { key: "london", name: "London Marathon", date: london, sections: [
      { title: "Carb load", lines: [`8-10 g/kg a day (${g(8, kg)}-${g(10, kg)} g carbs) on ${day(addDays(london, -2))} and ${day(addDays(london, -1))}.`, "Rice, pasta, bagels, juice, sweets: low fibre and fat so it sits well. Expect about 1-2 kg of water weight."] },
      { title: "Nitrate", lines: [`A pint of beetroot juice with dinner ${day(addDays(london, -4))} to ${day(addDays(london, -1))}.`, "One Nitrate 400 shot 2-3 h before the start."] },
      { title: "Race morning", lines: [`Breakfast 3 h before: about 2-3 g/kg (${g(2, kg)}-${g(3, kg)} g carbs), the same one you used before the 30-38 km race-practice runs.`, `Coffee about 3 mg/kg 45-60 min before.`, "One gel 15 min before the start."] },
      { title: "During", lines: [`${lGels} × ${gelLabel}, about every ${every} min from 20 min: ${gph} g carbs an hour${gph < gutTarget(26) ? ` (the most your gut has handled so far; the block builds to ${gutTarget(26)})` : ""}.`, ...fluids(lMin)] },
    ] },
  ];
}

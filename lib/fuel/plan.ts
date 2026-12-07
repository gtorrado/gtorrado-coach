/**
 * v3 step 8: the Fuel tab, pure. Run fuel for the next runs and the race fuelling plans
 * (Cascais, London) from knowledge/nutrition-plan.md: carb load, race morning, gels, fluids, nitrate. Nut-free.
 */
import { addDays } from "../dates";
import { gutTarget } from "../food/gut-plan";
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

export type RaceFuel = { key: "cascais" | "london"; name: string; date: string; sections: { title: string; lines: string[] }[] };

const g = (perKg: number, kg: number) => Math.round((perKg * kg) / 10) * 10;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** The race gel is SiS Beta Fuel or Precision PF 30 (GT ruled out Maurten, 7 Dec 2026); GT picks by mid-February. */
const RACE_GEL = "SiS Beta Fuel (40 g) or PF 30 (30 g) gels";

/** Race fuelling plans. kg sets the grams; sweat (L/h) sets fluids. */
export function racePlans(kg: number, sweatLph: number | null, goalSecs: number): RaceFuel[] {
  const gelLabel = RACE_GEL;
  const cascais = "2027-02-07", london = "2027-04-25";
  const lMin = Math.round(goalSecs / 60);
  const gph = gutTarget(26);
  const totalG = Math.round((gph * (lMin - 15)) / 60);
  const sis = Math.round(totalG / 40), pf = Math.round(totalG / 30);
  const fluids = (min: number) => sweatLph ? fluidPlan(sweatLph, kg, min, "Fluids").lines.slice(0, 2) : ["Do the sweat test (below) to set this. Until then: a few sips at most stations, electrolyte the day before."];
  return [
    { key: "cascais", name: "Cascais Half", date: cascais, sections: [
      { title: "Days before", lines: [`Normal training diet, then about 7 g/kg (${g(7, kg)} g carbs) on ${day(addDays(cascais, -1))}: no full carb load for a half.`, "Low fibre and fat at dinner the night before; nothing new."] },
      { title: "Nitrate", lines: [`A pint of beetroot juice with dinner ${day(addDays(cascais, -4))} to ${day(addDays(cascais, -1))}.`, "One Beet It Sport Nitrate 400 shot 2-3 h before the start (test it before a long run in January).", "No antibacterial mouthwash that week."] },
      { title: "Race morning", lines: [`Breakfast 2.5-3 h before: about 1.5 g/kg (${g(1.5, kg)} g carbs), toast or bagel with honey, a banana.`, `Coffee about 3 mg/kg (about ${Math.round((3 * kg) / 5) * 5} mg) 45-60 min before.`, "One gel 10-15 min before the start."] },
      { title: "During", lines: [`One gel (${gelLabel.replace(/ gels$/, "")}) at about 40 min, a second at 60 min if the gut is happy.`, ...fluids(81)] },
    ] },
    { key: "london", name: "London Marathon", date: london, sections: [
      { title: "Carb load", lines: [`8-10 g/kg a day (${g(8, kg)}-${g(10, kg)} g carbs) on ${day(addDays(london, -2))} and ${day(addDays(london, -1))}.`, "Rice, pasta, bagels, juice, sweets: low fibre and fat so it sits well. Expect about 1-2 kg of water weight."] },
      { title: "Nitrate", lines: [`A pint of beetroot juice with dinner ${day(addDays(london, -4))} to ${day(addDays(london, -1))}.`, "One Nitrate 400 shot 2-3 h before the start."] },
      { title: "Race morning", lines: [`Breakfast 3 h before: about 2-3 g/kg (${g(2, kg)}-${g(3, kg)} g carbs), the same one you used before the 30-38 km race-practice runs.`, `Coffee about 3 mg/kg 45-60 min before.`, "One gel 15 min before the start."] },
      { title: "During", lines: [`${gph} g carbs an hour (about ${totalG} g): ${sis} Beta Fuel or ${pf} PF 30, evenly from 20 min. Rehearse the pick in the 30-38 km runs.`, ...fluids(lMin)] },
    ] },
  ];
}

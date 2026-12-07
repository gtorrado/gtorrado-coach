/** Food (Phase 4): gut training (N6), hydration and the sweat test (N5), coffee and drinks (N8), the fuelling check (N4). */
import { Fold } from "./today-v2";
import { SweatTestForm } from "./insight";
import { gutTarget, type fuelPlan } from "@/lib/food/gut-plan";
import { fluidPlan, londonPlan } from "@/lib/food/sweat";
import { clock } from "@/lib/metrics/defs";
import { shortDate, weekdayShort } from "@/lib/weeks";

type Props = {
  week: number; nextLong: { date: string; distanceKm: number | null } | null; longMin: number | null; plan: ReturnType<typeof fuelPlan>;
  gut: { key: string; name: string; runs: number; avgGut: number }[];
  sweat: { date: string; rateLph: number; tempC: number | null } | null;
  runs: { id: number; date: string; name: string; minutes: number; km: number | null; tempC: number | null }[];
  weightKg: number; goal: number; caf: { mg: number; cutoffMin: number };
  drinks: { since: string | null; effect: { text: string } | null; weekAlcohol: number; weekCoffeePerDay: number | null } | null;
  reds: { date: string; flags: string[]; verdict: { text: string; doctor: string | null } } | null;
  open?: boolean;
  /** v3 Fuel: only the coffee/drinks and fuelling-check folds (gut and hydration live on Fuel now). */
  extrasOnly?: boolean;
};

export function FoodInsights({ week, nextLong: nl, longMin, plan, gut, sweat, runs, weightKg, goal, caf, drinks, reds, open, extrasOnly }: Props) {
  const w = { forTargets: weightKg };
  const d = { nextLong: nl };
  return (
    <>
      {!extrasOnly && <>
      <Fold open={open} title="Gut training" sub={`${gutTarget(week)} g an hour this block`}>
        <div className="space-y-2 text-sm">
          {plan && d.nextLong ? (
            <p><span className="font-medium">{weekdayShort(d.nextLong.date)} long run ({d.nextLong.distanceKm} km, ~{Math.floor(plan ? longMin! / 60 : 0)} h {String(longMin! % 60).padStart(2, "0")}):</span> {plan.count} × {plan.product.name} ({plan.totalG} g, {plan.gph} g/h) at {plan.times.map((x) => `${x}`).join(", ")} min.</p>
          ) : <p className="muted">No long run over 90 minutes in the next week.</p>}
          <p className="muted text-xs">Building 40 → 60 → 80 → 90 g/h across the block. Nut-free products only; label-check every new batch for traces.</p>
          {gut.length > 0 ? (
            <ul className="divide-y divide-[var(--line)]">
              {gut.map((g) => <li key={g.key} className="flex justify-between gap-3 py-1.5"><span>{g.name} <span className="muted text-xs">{g.runs} run{g.runs === 1 ? "" : "s"}</span></span><span className={`tabular-nums ${g.avgGut >= 8 ? "text-good" : g.avgGut < 6 ? "text-warn" : ""}`}>gut {g.avgGut}/10</span></li>)}
            </ul>
          ) : <p className="muted text-xs">Products and gut scores from your run check-ins show here.</p>}
          <p className="text-xs">Pick the race gel by mid-February, then use it on every big long run.</p>
        </div>
      </Fold>

      <Fold open={open} title="Hydration" sub={sweat ? `${sweat.rateLph} L/h sweat rate` : "sweat test to do"}>
        <div className="space-y-3 text-sm">
          {sweat ? (
            <>
              <p className="muted text-xs">From your test on {shortDate(sweat.date)}{sweat.tempC != null ? ` at ${sweat.tempC} °C` : ""}. Hotter days push it up.</p>
              {longMin && <ul className="space-y-1">{fluidPlan(sweat.rateLph, w.forTargets, longMin, "Next long run").lines.map((l) => <li key={l}>{l}</li>)}</ul>}
              <div><ul className="space-y-1">{londonPlan(sweat.rateLph, w.forTargets, goal).lines.map((l) => <li key={l}>{l}</li>)}</ul></div>
              <p className="muted text-xs">Gels that need less water: Maurten Gel 100, SiS GO Isotonic. A soft flask only beyond ~25 km.</p>
            </>
          ) : <p>Garmin estimated about 1 L/h on the 23 km on 28 Nov. A proper test sets your London fluid and sodium plan.</p>}
          <SweatTestForm runs={runs} bare />
        </div>
      </Fold>

      </>}
      <Fold open={open} title="Coffee and drinks" sub={drinks?.weekCoffeePerDay != null ? `${drinks.weekCoffeePerDay} coffees a day, ${drinks.weekAlcohol} drinks this week` : "tap to log on Today"}>
        <div className="space-y-2 text-sm">
          <p>Before quality sessions: about {caf.mg} mg of caffeine (one strong coffee) 45-60 min before. None after {clock(caf.cutoffMin)}.</p>
          {drinks?.effect ? <p className="font-medium">{drinks.effect.text}</p>
            : <p className="muted">{drinks?.since ? `Logging since ${shortDate(drinks.since)}. ` : ""}After 4 weeks of logging, your own numbers show here: how 3+ drinks change your HRV and sleep.</p>}
        </div>
      </Fold>

      {reds && (
        <Fold title="Fuelling check" sub={`${shortDate(reds.date)} · ${reds.flags.length} flag${reds.flags.length === 1 ? "" : "s"}`}>
          <div className="space-y-1 text-sm"><p>{reds.verdict.text}</p>{reds.flags.length > 0 && <ul className="muted list-disc pl-4">{reds.flags.map((f) => <li key={f}>{f}</li>)}</ul>}{reds.verdict.doctor && <p>{reds.verdict.doctor}</p>}</div>
        </Fold>
      )}


    </>
  );
}

/** v3 step 8: the Fuel tab's read-only cards: run fuel, race fuelling plans and the sweat-rate calculator. */
import { Fold } from "./fold";
import { SweatTestForm } from "./insight";
import { fluidPlan } from "@/lib/food/sweat";
import type { RaceFuel, RunFuel } from "@/lib/fuel/plan";
import { addDays } from "@/lib/dates";
import { shortDate } from "@/lib/weeks";

const dayLabel = (d: string, today: string) => (d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }));

export function RunFuelCard({ items, today }: { items: RunFuel[]; today: string }) {
  return (
    <section className="card space-y-3">
      <h2>Run fuel</h2>
      {items.length === 0 && <p className="muted text-sm">No run today and nothing over 75 minutes this week: normal meals do the job.</p>}
      {items.map((r, i) => (
        <div key={r.date} className={i ? "border-t line pt-3" : ""}>
          <div className="eyebrow !text-[11px]">{dayLabel(r.date, today)}{r.minutes ? ` · about ${r.minutes} min` : ""}</div>
          <div className="mt-0.5 font-semibold">{r.title}</div>
          <p className="mt-1 text-sm"><span className="font-medium">Before: </span>{r.before}</p>
          <p className="mt-0.5 text-sm"><span className="font-medium">During: </span>{r.during ?? "Water if you want it; no gels needed under 75 minutes."}</p>
        </div>
      ))}
    </section>
  );
}

export function RaceFuelCard({ r, today }: { r: RaceFuel; today: string }) {
  const days = Math.round((Date.parse(`${r.date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5);
  return (
    <Fold title={`${r.name} fuel plan`} right={days >= 0 ? `in ${days} days` : undefined} preview={r.sections.map((s) => s.title).join(" · ")}>
      {r.sections.map((s) => (
        <div key={s.title} className="space-y-1">
          <div className="eyebrow">{s.title}</div>
          <ul className="space-y-1 text-sm">{s.lines.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      ))}
    </Fold>
  );
}

type SweatRun = { id: number; date: string; name: string; minutes: number; km: number | null; tempC: number | null };

export function SweatCard({ sweat, runs, weightKg, longMin, goal }: { sweat: { date: string; rateLph: number; tempC: number | null } | null; runs: SweatRun[]; weightKg: number; longMin: number | null; goal: number }) {
  return (
    <Fold id="sweat" title="Sweat rate" right={sweat ? `${sweat.rateLph} L/h` : "test to do"} preview={sweat ? `From your test on ${shortDate(sweat.date)}` : "Weigh before and after a ~60-min run to set your race fluids"}>
      {sweat ? (
        <>
          <p className="muted text-xs">From your test on {shortDate(sweat.date)}{sweat.tempC != null ? ` at ${sweat.tempC} °C` : ""}. Hotter days push it up.</p>
          {longMin && <ul className="space-y-1 text-sm">{fluidPlan(sweat.rateLph, weightKg, longMin, "Next long run").lines.map((l) => <li key={l}>{l}</li>)}</ul>}
          <p className="muted text-xs">Your race fluids are in the race plans above. Race goal {Math.floor(goal / 3600)}:{String(Math.round((goal % 3600) / 60)).padStart(2, "0")}.</p>
        </>
      ) : <p className="text-sm">Garmin estimated about 1 L/h on the 23 km on 28 Nov. A proper test sets your race fluid and sodium plan.</p>}
      <SweatTestForm runs={runs} bare />
    </Fold>
  );
}

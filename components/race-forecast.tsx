/**
 * v3 step 6: one Race forecast card. London on race day against the three targets (minimum 3:00, goal 2:50,
 * stretch 2:45), the checkpoints on the way (São Silvestre, Cascais), and the details folded underneath.
 */
import type { Prediction } from "@/lib/predict";
import type { TuneUp } from "@/lib/races";
import { tierStates } from "@/lib/run-objective";

const clock = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.round(s % 60) === 60 ? 59 : Math.round(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`;
};
const hm = (s: number) => `${Math.floor(s / 3600)}:${String(Math.round((s % 3600) / 60)).padStart(2, "0")}`;
const when = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const TONE = { "on-track": "text-good", reach: "text-accent", stretch: "muted" } as const;
const LABEL = { must: "Minimum", goal: "Goal", stretch: "Stretch" } as const;

export type Checkpoint = { name: string; date: string; daysToGo: number | null; forecast: number; keep: number; result: number | null };

/** Pure: São Silvestre and the other tune-ups, then Cascais, by date. */
export function checkpoints(p: Prediction, tuneUps: TuneUp[], cascaisDays: number | null): Checkpoint[] {
  const out: Checkpoint[] = tuneUps.map((u) => ({ name: u.race.short, date: u.race.date, daysToGo: u.race.daysToGo, forecast: u.onDay, keep: u.onTrack, result: null }));
  if (p.checkpoint) out.push({ name: p.checkpoint.name.replace(/ Half$/, " Half"), date: p.checkpoint.date, daysToGo: cascaisDays, forecast: p.checkpoint.onDayMid, keep: p.checkpoint.target, result: p.checkpoint.result });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function RaceForecastCard({ p, tuneUps, londonDays, cascaisDays, children }: { p: Prediction; tuneUps: TuneUp[]; londonDays: number | null; cascaisDays: number | null; children?: React.ReactNode }) {
  const tiers = tierStates(p);
  const cps = checkpoints(p, tuneUps, cascaisDays);
  return (
    <section id="forecast" className="card scroll-mt-6 space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="eyebrow !text-[11px]">Race forecast · London 25 Apr</span>
        {londonDays !== null && <span className="muted shrink-0 text-xs tabular-nums">{londonDays} days</span>}
      </div>
      <div>
        <p className="text-[28px] leading-tight tabular-nums" style={{ fontFamily: "var(--serif)" }}>{hm(p.endMid)} <span className="muted text-base">on race day</span></p>
        <p className="muted text-sm tabular-nums">Range {hm(p.end[0])}-{hm(p.end[1])} · today&apos;s fitness {hm(p.nowMid)}</p>
      </div>
      <ul className="divide-y divide-[var(--line)] rounded-2xl bg-[var(--fill)] px-3.5">
        {tiers.map((t) => (
          <li key={t.key} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
            <span><span className={t.key === "goal" ? "font-semibold" : "font-medium"}>{LABEL[t.key as keyof typeof LABEL] ?? t.label} {t.name.replace("Sub-", "")}</span> <span className="muted tabular-nums text-xs">{t.pace}/km</span></span>
            <span className={`shrink-0 text-xs font-medium ${TONE[t.state]}`}>{t.text}</span>
          </li>
        ))}
      </ul>
      {cps.length > 0 && (
        <div className="space-y-1.5">
          <div className="eyebrow !text-[11px]">Checkpoints</div>
          <ul className="space-y-2">
            {cps.map((c) => (
              <li key={c.date} className="text-sm leading-snug">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{c.name}</span>
                  <span className="muted shrink-0 text-xs tabular-nums">{when(c.date)}{c.daysToGo !== null ? ` · ${c.daysToGo} days` : ""}</span>
                </div>
                <p className="muted tabular-nums">{c.result !== null ? `Ran ${clock(c.result)}; ${clock(c.keep)} kept 2:50 on track.` : `Forecast ${clock(c.forecast)} on the day. ${clock(c.keep)} or faster keeps 2:50 on track.`}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {children && (
        <details className="group border-t line pt-2.5">
          <summary className="text-accent flex cursor-pointer list-none items-center gap-1 text-sm font-medium">What it&apos;s built on, the trend and your paces <span className="transition-transform group-open:rotate-90" aria-hidden>›</span></summary>
          <div className="mt-3 space-y-3">{children}</div>
        </details>
      )}
    </section>
  );
}

const pace = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** Training paces from today's fitness, inside the forecast card's details. */
export function PacesInline({ p }: { p: Prediction }) {
  return (
    <div className="space-y-1">
      <div className="text-sm font-medium">Your paces today</div>
      <p className="muted text-xs">From today&apos;s fitness ({p.fitnessToday.toFixed(1)}). Runna&apos;s targets come first; use these as a sense check.</p>
      <ul className="divide-y divide-[var(--line)]">
        {p.paces.map((z) => (
          <li key={z.key} className="flex items-baseline justify-between py-1.5 text-sm"><span>{z.label}</span><span className="font-medium tabular-nums">{pace(z.range[0])}-{pace(z.range[1])}/km</span></li>
        ))}
      </ul>
    </div>
  );
}

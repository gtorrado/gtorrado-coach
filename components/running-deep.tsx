/** Running deep dive: what the London forecast is built on, what moves it, the Cascais half, and training paces. */
import type { Prediction } from "@/lib/predict";
import { raceWeekTips, type TuneUp } from "@/lib/races";
import type { RunningDash } from "@/lib/dash/running";
import { addDays } from "@/lib/dates";
import { RunReview, type ShoeTags } from "./run-review";
import { shortReview } from "@/lib/review/short";
import { Fold } from "./fold";
import { NoteItem, type ReplyView } from "./notes";
import { clock, hmsClock, perKm } from "./dash";
import { preRunTips, whyPlanned } from "@/lib/run-coach";

const pace = (s: number) => { const p = Math.round(s); return `${Math.floor(p / 60)}:${String(p % 60).padStart(2, "0")}`; };
const mins = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : `${Math.round(s)} s`);
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function FitnessCard({ p, inline = false }: { p: Prediction; inline?: boolean }) {
  const need = p.needVdot, day = p.fitnessToday + p.gain;
  const lo = Math.floor(Math.min(p.fitnessToday, need) - 1), hi = Math.ceil(Math.max(day, need) + 1);
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const gap = need - day;
  return (
    <details className={inline ? "group border-t border-[var(--line)] pt-3" : "card group"}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
        <span>
          <span className={`block ${inline ? "text-sm font-medium" : "font-semibold"}`}>What it&apos;s built on</span>
          <span className="muted block text-xs tabular-nums">Fitness {p.fitnessToday.toFixed(1)} today, {(p.fitnessToday + p.gain).toFixed(1)} on race day, {p.needVdot.toFixed(1)} needed</span>
        </span>
        <span className="muted text-lg leading-none transition-transform group-open:rotate-90" aria-hidden>›</span>
      </summary>
      <div className="mt-4 space-y-4">
      <p className="muted text-xs">Fitness in VDOT, the race-fitness score from Jack Daniels&apos; running formulas.</p>
      <ul className="space-y-2.5">
        {p.evidence.map((e) => (
          <li key={e.label} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0">{e.label.replace(/: fitness.*$/, "")}</span>
              <span className="shrink-0 font-semibold tabular-nums">{e.vdot.toFixed(1)}</span>
            </div>
            <div className="h-1.5 rounded-full bg-[var(--track)]"><div className="h-full rounded-full bg-[var(--muted)] opacity-60" style={{ width: `${Math.round((e.weight ?? 0) * 100)}%` }} /></div>
            <div className="muted text-[11px]">counts {Math.round((e.weight ?? 0) * 100)}%</div>
          </li>
        ))}
      </ul>
      <div className="space-y-2 rounded-2xl bg-[var(--fill)] p-3">
        <div className="relative h-2.5 rounded-full bg-[var(--track)]">
          <div className="bg-accent absolute top-0 h-full rounded-full" style={{ left: x(p.fitnessToday), width: `calc(${x(day)} - ${x(p.fitnessToday)})` }} />
          <div className="absolute -top-1 h-4.5 w-0.5 rounded bg-[var(--ink)]" style={{ left: x(need) }} />
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div><div className="muted text-[11px]">Today</div><div className="font-semibold tabular-nums">{p.fitnessToday.toFixed(1)}</div></div>
          <div><div className="muted text-[11px]">Race day</div><div className="text-accent font-semibold tabular-nums">{day.toFixed(1)}</div></div>
          <div><div className="muted text-[11px]">Sub-{clock(p.goal)} needs</div><div className="font-semibold tabular-nums">{need.toFixed(1)}</div></div>
        </div>
        <p className="muted text-xs leading-relaxed">
          The plan should add about {p.gain.toFixed(1)} by April. {gap <= 0 ? `That's ${(-gap).toFixed(1)} more than sub-${clock(p.goal)} needs.` : `That leaves ${gap.toFixed(1)} to find.`} Long runs to 32 km+ decide how much of it holds over 42 km.
        </p>
      </div>
      </div>
    </details>
  );
}

export function LeversCard({ p, updated }: { p: Prediction; updated: string | null }) {
  const tag = (l: Prediction["levers"][number]) =>
    l.kind === "risk" && l.secs >= 20 ? { text: `worth ${mins(l.secs)}`, cls: "text-accent" }
    : l.kind === "gain" && l.secs >= 20 ? { text: `could save ${mins(l.secs)}`, cls: "text-warn" }
    : { text: "on track", cls: "text-good" };
  const top = [...p.levers].filter((l) => l.secs >= 20).sort((a, b) => b.secs - a.secs)[0];
  return (
    <Fold title="What moves it" preview={top ? `${top.label}: ${tag(top).text}` : "Everything you control is on track"}>
      <p className="muted text-xs">{updated ? `Updated after your last run: ${updated}.` : "Updated after every run."}</p>
      <ul className="space-y-3">
        {p.levers.map((l) => { const t = tag(l); return (
          <li key={l.key} className="space-y-0.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{l.label}</span>
              <span className={`shrink-0 text-xs font-medium tabular-nums ${t.cls}`}>{t.text}</span>
            </div>
            <div className="muted text-xs">{l.value}</div>
            <div className="text-xs leading-relaxed">{l.how}</div>
          </li>
        ); })}
      </ul>
      <div className="muted space-y-1 border-t line pt-3 text-xs leading-relaxed">
        <p><b>Could save</b>: how much faster your London estimate would be if this were perfect from now on. For example, 100% of plan runs instead of 75%.</p>
        <p><b>Worth</b>: time the estimate already assumes you&apos;ll gain by doing it. Skip it and the estimate gets this much slower.</p>
        <p><b>On track</b>: nothing left to gain here. Keep it up.</p>
      </div>
    </Fold>
  );
}

export function CascaisCard({ p, daysToGo }: { p: Prediction; daysToGo: number | null }) {
  const c = p.checkpoint;
  if (!c) return null;
  const half = 21.0975;
  const on = c.onDayMid <= c.target;
  return (
    <Fold title={c.name} right={`B race · ${shortDay(c.date)}${daysToGo !== null ? ` · ${daysToGo} days` : ""}`}
      preview={c.result ? `You ran ${hmsClock(c.result)}` : `Target ${hmsClock(c.target)} · forecast ${hmsClock(c.onDayMid)}`}>
      {c.result ? (
        <p className="text-sm">You ran <b className="tabular-nums">{hmsClock(c.result)}</b> ({perKm(c.result, half)}) against a target of {hmsClock(c.target)}.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {[["Now", c.now, false], ["On the day", c.onDayMid, true], ["Target", c.target, false]].map(([label, t, accent]) => (
              <div key={label as string} className="rounded-2xl bg-[var(--fill)] px-2 py-2.5 text-center">
                <div className="muted text-[11px]">{label as string}</div>
                <div className={`mt-0.5 text-lg font-semibold tabular-nums ${accent ? "text-accent" : ""}`}>{hmsClock(t as number)}</div>
                <div className="muted text-[11px] tabular-nums">{perKm(t as number, half)}</div>
              </div>
            ))}
          </div>
          <p className="text-sm leading-relaxed">
            {on ? `On course: the forecast for the day (${hmsClock(c.onDay[0])}-${hmsClock(c.onDay[1])}) is at or under the target.`
              : c.onDay[0] <= c.target ? `The forecast for the day is ${hmsClock(c.onDay[0])}-${hmsClock(c.onDay[1])}, so the target is within reach.`
              : `The forecast for the day is ${hmsClock(c.onDay[0])}-${hmsClock(c.onDay[1])}, about ${mins(c.onDayMid - c.target)} behind the target.`}{" "}
            Run {hmsClock(c.target)} or faster and sub-{clock(p.goal)} in London is on track. Treat it as a hard effort inside the plan, not a taper.
          </p>
        </>
      )}
    </Fold>
  );
}

const ms = (s: number) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`; };
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** A short B race (São Silvestre): Runna's target against the forecast, what it means for London, and race-week tips. */
export function TuneUpCard({ u, goal }: { u: TuneUp; goal: number }) {
  const r = u.race, t = r.target, km = r.distanceKm;
  const kmLabel = `${Number.isInteger(km) ? km : km.toFixed(1)} km`;
  const verdict = !t ? `The forecast for the day is ${ms(u.onDay)} (${perKm(u.onDay, km)}).`
    : u.onDay < t.timeLo - 20 ? `Your fitness points to about ${ms(u.onDay)}, a little quicker than Runna's target. Run the target for 8 km, then use what's left on the last 2.`
    : u.onDay <= t.timeHi ? `Runna's target fits your forecast of ${ms(u.onDay)}. Even pacing gets you there.`
    : `The forecast of ${ms(u.onDay)} is a bit slower than Runna's target. Start at ${ms(t.paceHi)}/km and only push from 8 km if it feels good.`;
  const ahead = t ? t.timeLo <= u.onTrack : null;
  return (
    <Fold title={r.short} right={`B race · ${r.daysToGo} days`}
      preview={`${longDay(r.date)} · ${t ? `target ${ms(t.timeLo)} · ` : ""}forecast ${ms(u.onDay)}`}>
      <p className="muted text-xs">{r.name} · {longDay(r.date)} · {kmLabel}. Includes about 2% for racing mid-block.</p>
      <div className="grid grid-cols-3 gap-2">
        {([["Now", ms(u.now), perKm(u.now, km), false], ["On the day", ms(u.onDay), perKm(u.onDay, km), true],
          ["Runna target", t ? ms(t.timeLo) : "–", t ? `${ms(t.paceLo)}-${ms(t.paceHi)}/km` : "not set", false]] as const).map(([label, big, small, accent]) => (
          <div key={label} className="rounded-2xl bg-[var(--fill)] px-2 py-2.5 text-center">
            <div className="muted text-[11px]">{label}</div>
            <div className={`mt-0.5 text-lg font-semibold tabular-nums ${accent ? "text-accent" : ""}`}>{big}</div>
            <div className="muted text-[11px] tabular-nums">{small}</div>
          </div>
        ))}
      </div>
      <p className="text-sm leading-relaxed">{verdict}</p>

      <div className="space-y-2 border-t border-[var(--line)] pt-3">
        <h3 className="text-sm font-semibold">What it says about London</h3>
        <ul className="divide-y divide-[var(--line)] text-sm">
          {u.targetMarathon && (
            <li className="flex items-baseline justify-between gap-3 py-2">
              <span>Runna&apos;s target as a marathon</span>
              <span className="shrink-0 font-medium tabular-nums">{clock(u.targetMarathon[0])}-{clock(u.targetMarathon[1])}</span>
            </li>
          )}
          <li className="flex items-baseline justify-between gap-3 py-2">
            <span>Keeps sub-{clock(goal)} on track</span>
            <span className="text-accent shrink-0 font-medium tabular-nums">{ms(u.onTrack)}</span>
          </li>
          <li className="flex items-baseline justify-between gap-3 py-2">
            <span>Sub-{clock(goal)} shape, by April</span>
            <span className="shrink-0 font-medium tabular-nums">{ms(u.goal)}</span>
          </li>
        </ul>
        <p className="text-sm leading-relaxed">
          Run <b className="tabular-nums">{ms(u.onTrack)}</b> ({perKm(u.onTrack, km)}) or faster and you&apos;re ahead of the line to sub-{clock(goal)}, with the rest of the plan still to come.
          {ahead === false ? ` Runna's target is a controlled effort inside a marathon block, so finishing near it and short of ${ms(u.onTrack)} is no verdict on London; Cascais is the real check.` : ""}
        </p>
        <p className="muted text-xs">Converted with Jack Daniels&apos; race tables, which assume full marathon endurance.</p>
      </div>

      <div className="space-y-2 border-t border-[var(--line)] pt-3">
        <h3 className="text-sm font-semibold">Race week</h3>
        <ul className="space-y-2">
          {raceWeekTips(r).map((tip) => (
            <li key={tip.title} className="text-sm leading-relaxed"><b>{tip.title}.</b> {tip.text}</li>
          ))}
        </ul>
      </div>
    </Fold>
  );
}

export function PacesCard({ p }: { p: Prediction }) {
  return (
    <Fold title="Your paces today" preview={`Marathon ${pace(p.paces[1].range[0])}-${pace(p.paces[1].range[1])}/km · goal ${perKm(p.goal)}`}>
      <div>
        <p className="muted text-xs">From today&apos;s fitness ({p.fitnessToday.toFixed(1)}). Runna&apos;s targets come first; use these as a sense check.</p>
      </div>
      <ul className="divide-y divide-[var(--line)]">
        {p.paces.map((z) => (
          <li key={z.key} className="flex items-baseline justify-between py-2 text-sm">
            <span>{z.label}</span>
            <span className="font-medium tabular-nums">{pace(z.range[0])}-{pace(z.range[1])}/km</span>
          </li>
        ))}
        <li className="flex items-baseline justify-between py-2 text-sm">
          <span>London goal pace</span>
          <span className="text-accent font-medium tabular-nums">{perKm(p.goal)}</span>
        </li>
      </ul>
    </Fold>
  );
}

const addDay = (d: string) => addDays(d, 1);
const shoeFor = (s: ShoeTags | null | undefined, id: number | undefined) => (s && id && s.tags[id] ? { tag: s.tags[id], options: s.options } : null);
const dayShort = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });

export function WeekRunsCard({ d, replies = {}, shoes }: { d: RunningDash; replies?: Record<string, ReplyView[]>; shoes?: ShoeTags | null }) {
  return (
    <Fold title={`Week ${d.planWeek}`} preview={`${d.thisWeek.km} of ${d.thisWeek.plannedKm} km · ${d.thisWeek.done} of ${d.thisWeek.planned} runs done${d.thisWeek.missed.length ? ` · ${d.thisWeek.missed.length} missed` : ""}`}>
      {d.weekShape && <p className="muted text-sm leading-relaxed">{d.weekShape}</p>}
      <ul className="space-y-1.5">
        {d.week.map((r) => {
          const today = r.date === d.today;
          const state = r.done ? "done" : r.past ? "missed" : today ? "today" : "next";
          const row = (
            <>
              <span className="muted w-8 shrink-0 text-xs">{dayShort(r.date)}</span>
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[10px] ${state === "done" ? "border-good bg-good text-white" : state === "missed" ? "border-warn text-warn" : "border-[var(--muted)]"}`} aria-hidden>
                {state === "done" ? "✓" : state === "missed" ? "!" : ""}
              </span>
              <span className={`min-w-0 flex-1 truncate ${state === "done" && !r.session ? "muted" : ""}`}>{r.title}</span>
              <span className="muted shrink-0 text-xs tabular-nums">{r.doneKm ?? r.plannedKm ?? ""}{r.doneKm ?? r.plannedKm ? " km" : ""}</span>
            </>
          );
          // A run that's done opens its review, the same one the Last session card shows.
          if (r.session) return (
            <li key={r.date + r.title}>
              <details className={`group rounded-xl ${today ? "bg-[var(--fill)]" : ""} open:bg-[var(--fill)]`}>
                <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2 text-sm">
                  {row}
                  <span className="muted -ml-1 text-base leading-none transition-transform group-open:rotate-90" aria-hidden>›</span>
                </summary>
                <div className="space-y-3 px-3 pt-1 pb-3">
                  {r.session.review ? <RunReview r={shortReview(r.session.review)} stats={r.session.stats} backpack={r.session.backpack} shoe={shoeFor(shoes, r.session.activityId)} /> : <p className="muted text-sm">No review for this one yet.</p>}
                  <div className="border-t border-[var(--line)] pt-3">
                    <ul><NoteItem date={r.date} replies={replies[r.date] ?? []}
                      note={{ code: "session-review", level: "info", text: (replies[r.date] ?? []).length ? "Your comments on this session" : "Does this review match how it felt? Tell the coach: heat, fatigue, a niggle, a watch glitch…" }} /></ul>
                  </div>
                </div>
              </details>
            </li>
          );
          return <li key={r.date + r.title} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${today ? "bg-[var(--fill)]" : ""}`}>{row}</li>;
        })}
      </ul>
      {d.week.some((r) => r.session) && <p className="muted text-xs">Tap a run you&apos;ve done to see its review.</p>}
    </Fold>
  );
}

export function LastRunCard({ s, today, replies = [], shoes }: { s: NonNullable<RunningDash["lastSession"]>; today: string; replies?: ReplyView[]; shoes?: ShoeTags | null }) {
  const when = s.date === today ? "Today" : dayShort(s.date);
  return (
    <Fold title="Last session" right={when} preview={`${s.title}${s.review ? ` · ${s.review.headline}` : ""}`}>
      <div>
        <div className="font-semibold">{s.title}</div>
      </div>
      {s.review ? <RunReview r={shortReview(s.review)} stats={s.stats} backpack={s.backpack} shoe={shoeFor(shoes, s.activityId)} /> : <p className="muted text-sm">No review for this one yet.</p>}
      <div className="border-t border-[var(--line)] pt-3">
        <ul><NoteItem date={s.date} replies={replies}
          note={{ code: "session-review", level: "info", text: replies.length ? "Your comments on this session" : "Does this review match how it felt? Tell the coach: heat, fatigue, a niggle, a watch glitch…" }} /></ul>
      </div>
    </Fold>
  );
}

export function SessionCard({ d, k, title, open = false, id }: { d: RunningDash; k: RunningDash["nextKey"]; title: string; open?: boolean; id?: string }) {
  if (!k) return null;
  const when = k.date === d.today ? "Today" : k.date === addDay(d.today) ? "Tomorrow" : `${dayShort(k.date)} ${shortDay(k.date)}`;
  const why = d.prediction || d.phase ? whyPlanned(k, d.plan, d.prediction?.paces ?? null, d.phase) : [];
  const tips = preRunTips(k, d.today, d.ready);
  const all = (k.segments ?? []).filter((s) => s.km !== undefined || s.minutes !== undefined);
  // A single block with no pace ("23 km easy") only repeats the title: show the breakdown only when it adds something.
  const segs = all.length > 1 || all.some((s) => s.pace || s.reps) ? all : [];
  return (
    <Fold id={id} open={open} title={title} right={when} preview={`${k.title} · why it's there and how to run it`}>
      <div className="font-semibold">{k.title}</div>
      {segs.length > 0 && (
        <ul className="space-y-1 border-t line pt-3 text-sm">
          {segs.map((s, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span>{s.reps ? `${s.reps} × ` : ""}{s.km !== undefined ? (s.km < 1 ? `${Math.round(s.km * 1000)} m` : `${s.km} km`) : `${s.minutes} min`}</span>
              <span className={s.pace ? "font-medium tabular-nums" : "muted"}>{s.pace ? `${s.pace}/km` : "easy"}{s.rest ? <span className="muted"> · {s.rest.replace(" walking rest", " walk")}</span> : null}</span>
            </li>
          ))}
        </ul>
      )}
      {k.easyPaceLimit && k.kind !== "easy" && <p className="muted text-xs">Easy parts: no faster than {k.easyPaceLimit}/km.</p>}
      {why.length > 0 && (
        <div className="space-y-1">
          <div className="eyebrow !text-[11px]">Why Runna planned it</div>
          <div className="space-y-1.5 text-sm leading-relaxed">{why.map((t) => <p key={t}>{t}</p>)}</div>
        </div>
      )}
      {tips.length > 0 && (
        <div className="space-y-1">
          <div className="eyebrow !text-[11px]">Before you run</div>
          <ul className="space-y-1.5 text-sm leading-relaxed">
            {tips.map((t) => <li key={t} className="flex gap-2"><span className="bg-accent mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" />{t}</li>)}
          </ul>
        </div>
      )}
    </Fold>
  );
}

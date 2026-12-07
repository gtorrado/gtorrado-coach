"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { guideFor } from "@/lib/exercise-guide";
import { isQuality } from "@/lib/runna";
import { fitToTime, total } from "@/lib/workout-time";
import { addDays } from "@/lib/dates";
import type { Exercise, Feel, PlanDay, StrengthPlan, TodayWorkout } from "@/lib/strength-plan";
import type { LoggedView } from "@/lib/strength-log-load";
import { DoneSheet, openCount } from "./strength-done";
import { withTransition } from "@/lib/ui/transition";
import { flushSync } from "react-dom";
import { gymRows } from "@/lib/hevy/format";
import type { HevyName } from "@/lib/hevy/names";
import { GymView } from "./gym-view";

type Time = 20 | 30 | 45 | 60;
type Where = "gym" | "home";

const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
const dayShort = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
const LEGS = ["lower", "full", "home-legs"];

/** Trim and soften the workout from three quick answers. Pure, so it's easy to follow. */
export function adjust(w: TodayWorkout, home: StrengthPlan["home"], a: { time: Time; feel: Feel; where: Where }) {
  const notes: string[] = [];
  const light = a.feel === "tired" || w.planLight;
  let ex: Exercise[] = a.where === "home" && !w.day.session?.startsWith("home") ? (LEGS.includes(w.day.session ?? "") ? home.legs : home.upper) : w.exercises;
  if (a.where === "home" && !w.day.session?.startsWith("home")) notes.push("No gym: swapped to the home version with a band, a step and a backpack.");
  const run = w.day.run;
  const hardRunToday = run && (isQuality(run.kind) || run.kind === "long") ? run.title : null;
  const fit = fitToTime(ex, a.time, { light, hardRunToday, legsLight: w.planLight, tired: a.feel === "tired", home: a.where === "home" || Boolean(w.day.session?.startsWith("home")), status: w.muscles });
  ex = fit.exercises.map((e) => ({ ...e, target: light ? e.lightTarget : e.target, rx: light ? undefined : e.rx }));
  if (light) {
    const before = ex.length;
    ex = ex.filter((e) => e.target !== "Skip today");
    notes.push(a.feel === "tired" ? "Feeling tired: 2 sets each, stop well short of failure" + (before > ex.length ? ", and no jumps." : ".") : "Light session to protect the next run.");
  } else if (a.feel === "fresh") notes.push("Feeling fresh: go for the targets.");
  notes.push(...fit.notes);
  const minutes = Math.max(15, Math.round(total(ex, false) / 5) * 5);
  return { exercises: ex, notes, minutes };
}

function Guides({ row }: { row: string }) {
  const gs = guideFor(row);
  if (!gs.length) return <p className="muted ml-8 mt-2 text-xs">No notes for this one yet.</p>;
  return (
    <div className="ml-8 mt-2 space-y-3 rounded-2xl bg-[var(--card)] p-3 text-sm" style={{ animation: "fade .25s var(--ease)" }}>
      {gs.map((g) => (
        <div key={g.name} className="space-y-1">
          {gs.length > 1 && <div className="font-medium">{g.name}</div>}
          <p><span className="font-medium">How: </span>{g.how}</p>
          <p><span className="font-medium">Tip: </span>{g.tip}</p>
          <p className="muted"><span className="font-medium">Why: </span>{g.why}</p>
        </div>
      ))}
    </div>
  );
}

/** v3 step 7: the top 2-3 reasons, one line each, with what they used from coach memory; the full list on tap. */
function Reasons({ w }: { w: TodayWorkout }) {
  const [all, setAll] = useState(false);
  const top = w.reasons ?? [];
  if (!top.length && !w.why.length) return null;
  if (!top.length) return <div className="mt-2 space-y-0.5">{w.why.map((x) => <p key={x} className="muted text-sm">{x}</p>)}</div>;
  return (
    <div className="mt-3 space-y-2">
      <ul className="space-y-2">
        {top.map((r) => (
          <li key={r.text} className="text-sm">
            <p>{r.text}</p>
            {r.cites.length > 0 && <p className="muted text-xs">From what I know: {r.cites.join(", ")}</p>}
          </li>
        ))}
      </ul>
      {w.why.length > top.length && (
        <>
          <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="text-accent text-sm font-medium">{all ? "Fewer reasons" : "All reasons"}</button>
          {all && <div className="space-y-1 rounded-2xl bg-[var(--card)] px-4 py-3">{w.why.map((x) => <p key={x} className="muted text-sm">{x}</p>)}</div>}
        </>
      )}
    </div>
  );
}

function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="space-y-1.5">
      <div className="muted text-xs font-medium">{label}</div>
      <div className="seg grid gap-1 rounded-full p-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
        {options.map(([v, l]) => (
          <button key={String(v)} type="button" onClick={() => onChange(v)} className={`rounded-full py-1.5 text-sm font-medium ${v === value ? "seg-on" : "muted"}`}>{l}</button>
        ))}
      </div>
    </div>
  );
}

function Sheet({ w, home, hevy, onClose }: { w: TodayWorkout; home: StrengthPlan["home"]; hevy: Record<string, HevyName>; onClose: () => void }) {
  // GT's default is 45 minutes (60 decided on the day); home sessions are 30.
  // v3: "Short on time" from the gym view sets it for the day.
  const start: Time = w.tweaked?.minutes ?? (w.day.session?.startsWith("home") ? 30 : 45);
  const [time, setTime] = useState<Time>(start);
  const [feel, setFeel] = useState<Feel>(w.feel?.feel ?? "ok");
  const [where, setWhere] = useState<Where>(w.day.mode === "home" ? "home" : "gym");
  const r = useMemo(() => adjust(w, home, { time, feel, where }), [w, home, time, feel, where]);
  const [openEx, setOpenEx] = useState<string | null>(null);
  const [gym, setGym] = useState(false);
  const rows = useMemo(() => gymRows(r.exercises, hevy), [r.exercises, hevy]);
  const heading = where === "home" && !w.day.session?.startsWith("home") ? `Home: ${LEGS.includes(w.day.session ?? "") ? "legs + core" : "upper + core"}` : w.day.title ?? "Strength";
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && !gym && onClose();
    document.addEventListener("keydown", k); document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [onClose, gym]);
  // Portal to <body>: the page's entrance animation transforms <main>, which would trap a fixed overlay inside it.
  return createPortal(
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label={`${w.day.title} workout`} onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--line)]" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="eyebrow">{dayName(w.day.date)} · about {r.minutes} min</div>
            <h2 className="mt-0.5 text-2xl font-semibold">{heading}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--card)] muted">✕</button>
        </div>
        <Reasons w={w} />

        <div className="mt-4 space-y-3">
          <Segmented label="How long have you got?" value={time} onChange={setTime} options={[[20, "20 min"], [30, "30 min"], [45, "45 min"], [60, "60+ min"]]} />
          <div className="space-y-1">
            <Segmented label="How do you feel?" value={feel} onChange={setFeel} options={[["fresh", "Fresh"], ["ok", "OK"], ["tired", "Tired"]]} />
            <p className="muted text-xs">{w.feel ? `${w.feel.reason} Change it if it's wrong.` : "Your watch data for this day isn't in yet: I'll suggest an answer on the day."}</p>
          </div>
          <Segmented label="Where?" value={where} onChange={setWhere} options={[["gym", "Gym"], ["home", "Home"]]} />
        </div>

        {r.notes.length > 0 && <div className="mt-4 space-y-0.5">{r.notes.map((x) => <p key={x} className="text-sm text-accent">{x}</p>)}</div>}
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="muted text-xs">Named as in Hevy. Tap an exercise for how to do it and why.</p>
          {rows.length > 0 && <button type="button" onClick={() => withTransition(() => flushSync(() => setGym(true)))} className="bg-accent shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium text-white">Gym view</button>}
        </div>
        <ol className="mt-2 space-y-3">
          {r.exercises.map((e, i) => {
            const row = rows[i];
            const grouped = row && row.group && row.lines.length > 1;
            const planWords = row?.lines.filter((l) => l.hevy.toLowerCase() !== l.plan.toLowerCase()).map((l) => l.plan) ?? [];
            return (
              <li key={e.name}>
                <button type="button" onClick={() => setOpenEx(openEx === e.name ? null : e.name)} aria-expanded={openEx === e.name} className="flex w-full gap-3 text-left">
                  <span className="muted w-5 shrink-0 pt-0.5 text-sm tabular-nums">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    {grouped && <div className="eyebrow !text-[11px]">{row.group === "core" ? "Superset · core" : row.group === "plyos" ? "Plyos" : "Superset"}</div>}
                    <div className={grouped ? "space-y-1 border-l-2 border-accent pl-2.5" : ""}>
                      {(row?.lines ?? [{ hevy: e.name, sets: e.target, plan: e.name, mapped: "plan" as const }]).map((l) => (
                        <div key={l.hevy + l.plan}>
                          <div className="font-medium">{l.hevy}</div>
                          <div className="text-accent text-sm font-medium tabular-nums">{l.sets}</div>
                        </div>
                      ))}
                    </div>
                    {planWords.length > 0 && <div className="muted text-xs">Plan: {planWords.join(" + ")}</div>}
                    {e.rx && <div className="muted text-xs">{e.rx}</div>}
                    {e.inRests && <div className="muted text-xs">Between sets of {e.inRests.toLowerCase()}, same station</div>}
                    {e.last && <div className="muted text-xs">Last time: {e.last}</div>}
                    {e.coach && <div className="text-xs font-medium" style={{ color: "var(--ink)" }}><span className="text-accent">Coach: </span>{e.coach}</div>}
                  </div>
                  <span className={`muted shrink-0 pt-0.5 text-xs transition-transform ${openEx === e.name ? "rotate-90" : ""}`} aria-hidden>›</span>
                </button>
                {openEx === e.name && <Guides row={/warm/i.test(e.name) ? `${e.name}: ${e.target}` : e.name} />}
              </li>
            );
          })}
        </ol>
        {r.exercises.length === 0 && <p className="muted mt-3 text-sm">No logged session of this type in Hevy yet, so follow the plan in Hevy.</p>}
        <p className="muted mt-4 text-xs">Warm up 5-8 minutes first. Stop if anything hurts sharply. Not medical advice.</p>
      </div>
      {gym && <GymView title={heading} date={dayName(w.day.date)} iso={w.day.done ? undefined : w.day.date} minutes={w.tweaked?.minutes ?? null} rows={rows} onClose={() => withTransition(() => flushSync(() => setGym(false)))} />}
    </div>,
    document.body,
  );
}

/** Today's card, My week (passed in) and the next 7 days. Tapping a session opens its workout. */
export function StrengthPlanner({ plan, weekPicker, logged = [] }: { plan: StrengthPlan; weekPicker: ReactNode; logged?: LoggedView[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const log = (d: string) => logged.find((l) => l.session.date === d) ?? null;
  const doneSel = done ? log(done) : null;
  const todayLog = log(plan.today);
  const t = plan.weeks.flatMap((x) => x.days).find((d) => d.date === plan.today)!;
  const w = plan.workout;
  const sel = open ? plan.workouts[open] : null;
  return (
    <>
      {w ? (
        <button type="button" onClick={() => withTransition(() => flushSync(() => setOpen(plan.today)))} className="card block w-full space-y-2 text-left">
          <div className="eyebrow">Today{w.minutes ? ` · about ${w.minutes} min` : ""}{w.day.light ? " · light" : ""}</div>
          <h2 className="text-xl font-semibold">{w.day.title}</h2>
          {(w.reasons?.length ? w.reasons.slice(0, 2).map((r) => r.text) : w.why).map((x) => <p key={x} className="muted text-sm">{x}</p>)}
          <ul className="space-y-1 pt-1 text-sm">
            {w.exercises.filter((e) => !(w.day.light && e.lightTarget === "Skip today")).slice(0, 4).map((e) => (
              <li key={e.name}><span>{e.name}</span> <span className="muted">· {w.day.light ? e.lightTarget : e.target}</span></li>
            ))}
          </ul>
          <div className="text-accent pt-1 text-sm font-medium">See the full workout and adjust it →</div>
        </button>
      ) : todayLog ? (
        <button type="button" onClick={() => setDone(plan.today)} className="card block w-full space-y-1 text-left">
          <div className="eyebrow">Today · done ✓</div>
          <h2 className="text-xl font-semibold">{todayLog.session.title}</h2>
          <p className="muted text-sm">{todayLog.review.headline}</p>
          <div className="text-accent pt-1 text-sm font-medium">{openCount(todayLog) ? `See the session · ${openCount(todayLog)} questions from Claudio →` : "See the session and the coach's review →"}</div>
        </button>
      ) : (
        <section className="card">
          <div className="eyebrow">Today</div>
          <h2 className="mt-1 text-xl font-semibold">{t.done ? `${t.done}: done ✓` : "No strength today"}</h2>
          <p className="muted mt-1 text-sm">{t.done ? "Nice work. Rest the legs and refuel." : plan.next ? `Next: ${plan.next.title}, ${dayName(plan.next.date)}.` : "Nothing planned. Set your days in My week."}</p>
        </section>
      )}

      {weekPicker}

      <section className="card">
        <h2 className="font-semibold">Next 7 days</h2>
        <p className="muted text-xs">Tap a session to see the workout.</p>
        <ul className="mt-2 divide-y line">
          {plan.preview.map((d: PlanDay) => {
            const lg = d.done ? log(d.date) : null;
            const tappable = !!plan.workouts[d.date] || !!lg;
            const Row = tappable ? "button" : "div";
            return (
              <li key={d.date}>
                <Row type={tappable ? "button" : undefined} onClick={tappable ? () => withTransition(() => flushSync(() => (lg ? setDone(d.date) : setOpen(d.date)))) : undefined} className="flex w-full items-start gap-3 py-2.5 text-left text-sm">
                  <span className="muted w-10 shrink-0">{dayShort(d.date)}</span>
                  <div className="min-w-0 flex-1">
                    <div className={d.session ? "font-medium" : "muted"}>{d.done ? `${d.done} ✓` : d.title ?? "No strength"}{d.light && !d.done ? " · light" : ""}</div>
                    <div className="muted truncate text-xs">Run: {d.run ? d.run.title : "none"}</div>
                    {d.mobility && <div className="muted truncate text-xs">Runna: {d.mobility}</div>}
                    {d.recovery && <div className="mt-0.5 text-xs text-good">{d.recovery}</div>}
                    {d.why && !d.done && <div className="muted mt-0.5 text-xs">{d.why}</div>}
                    {lg && <div className="text-accent mt-0.5 text-xs font-medium">{openCount(lg) ? "Tap for the coach's review and a quick check-in" : "Tap for your sets and the coach's review"}</div>}
                    {!d.done && d.flags[0] && <div className="text-warn mt-0.5 text-xs">{d.flags[0]}</div>}
                  </div>
                  {tappable && <span className="muted shrink-0 pt-0.5" aria-hidden>›</span>}
                </Row>
              </li>
            );
          })}
        </ul>
      </section>

      {logged.length > 0 && (
        <section className="card">
          <h2 className="font-semibold">Done recently</h2>
          <p className="muted text-xs">Tap a session for your sets, the coach's review and your notes.</p>
          <ul className="mt-2 divide-y line">
            {logged.slice(0, 6).map((l) => {
              // Only nag about recent sessions: questions on a session from last week are noise.
              const q = l.session.date >= addDays(plan.today, -2) ? openCount(l) : 0;
              return (
                <li key={l.session.date}>
                  <button type="button" onClick={() => withTransition(() => flushSync(() => setDone(l.session.date)))} className="flex w-full items-start gap-3 py-2.5 text-left text-sm">
                    <span className="muted w-10 shrink-0">{dayShort(l.session.date)} {Number(l.session.date.slice(8))}</span>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{l.session.title} ✓</div>
                      <div className="muted truncate text-xs">{l.session.minutes ?? "–"} min · {l.session.exercises.length} exercises{l.session.source === "watch" ? " · from your watch" : ""}</div>
                      {l.suggestedSwap && <div className="mt-1 text-xs"><span className="font-medium">Swapped: {l.suggestedSwap.planned} → {l.suggestedSwap.done}</span>{l.swapTake && <span className="muted"> · {l.swapTake}</span>}</div>}
                      {q > 0 ? <div className="text-accent mt-0.5 text-xs font-medium">{q} question{q > 1 ? "s" : ""} from Claudio</div>
                        : l.checkIn.notes.trim() ? <div className="muted mt-0.5 truncate text-xs">Note: {l.checkIn.notes}</div> : null}
                    </div>
                    <span className="muted shrink-0 pt-0.5" aria-hidden>›</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {sel && <Sheet w={sel} home={plan.home} hevy={plan.hevy ?? {}} onClose={() => setOpen(null)} />}
      {doneSel && <DoneSheet v={doneSel} onClose={() => setDone(null)} />}
    </>
  );
}

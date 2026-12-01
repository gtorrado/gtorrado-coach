"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ATHLETE } from "@/lib/athlete";
import type { RunObjective, RunPhase, TierState } from "@/lib/run-objective";

const hm = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
const hms = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(Math.round(s % 60) === 60 ? 59 : Math.round(s % 60)).padStart(2, "0")}`;
const TONE = { "on-track": "text-good", reach: "text-accent", stretch: "muted" } as const;

/** The top of Running: GT's objective in their words, the three targets against the forecast, the block they're in,
 *  and how the coach is coaching it. Everything else on the page flows from this. */
export function RunObjectiveCard({ objective, tiers, phase, forecast, checkpoint }: {
  objective: RunObjective; tiers: TierState[]; phase: RunPhase;
  forecast: { mid: number; lo: number; hi: number } | null; checkpoint: { target: number; daysToGo: number | null } | null;
}) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [goal, setGoal] = useState(objective.goal);
  const [details, setDetails] = useState(objective.details);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const r = await fetch("/api/run-objective", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ goal, details }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) { setEdit(false); router.refresh(); }
  }
  return (
    <section className="card space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <div className="eyebrow">Your objective</div>
        {!edit && <button type="button" onClick={() => setEdit(true)} className="text-accent text-xs font-medium">Edit</button>}
      </div>
      {edit ? (
        <div className="space-y-2">
          <label className="sr-only" htmlFor="robj-goal">Main goal</label>
          <textarea id="robj-goal" value={goal} onChange={(e) => setGoal(e.target.value)} rows={2} className="w-full rounded-xl border line p-2.5 text-sm" />
          <label className="sr-only" htmlFor="robj-details">Also</label>
          <textarea id="robj-details" value={details} onChange={(e) => setDetails(e.target.value)} rows={4} className="w-full rounded-xl border line p-2.5 text-sm" />
          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={busy || goal.trim().length < 3} className="bg-accent rounded-full px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40">{busy ? "Saving…" : "Save"}</button>
            <button type="button" onClick={() => { setEdit(false); setGoal(objective.goal); setDetails(objective.details); }} className="muted px-2 text-sm">Cancel</button>
          </div>
        </div>
      ) : (
        <p className="text-[19px] leading-snug" style={{ fontFamily: "var(--serif)" }}>{objective.goal}</p>
      )}

      <div className="grid grid-cols-3 gap-2">
        {tiers.map((t) => (
          <div key={t.key} className={`rounded-xl px-2.5 py-2 ${t.key === "goal" ? "bg-[var(--fill)] ring-1 ring-accent/40" : "bg-[var(--fill)]"}`}>
            <div className="muted text-[11px] font-medium uppercase tracking-wide">{t.label}</div>
            <div className="text-[15px] font-semibold tabular-nums">{t.name}</div>
            <div className="muted text-[11px] tabular-nums">{t.pace}/km</div>
            <div className={`mt-1 text-xs font-medium ${TONE[t.state]}`}>{t.text}</div>
          </div>
        ))}
      </div>
      {forecast && (
        <p className="text-sm leading-relaxed">
          <span className="muted">Forecast after the plan: </span><span className="font-medium tabular-nums">{hm(forecast.mid)}</span>
          <span className="muted tabular-nums"> ({hm(forecast.lo)}-{hm(forecast.hi)})</span>
          {checkpoint && <span className="muted">. Cascais in {checkpoint.daysToGo ?? "–"} days: about <span className="tabular-nums">{hms(checkpoint.target)}</span> keeps 2:50 on track.</span>}
        </p>
      )}

      <div className="space-y-1.5 rounded-2xl bg-[var(--fill)] p-3">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="font-medium">To London Marathon · 25 Apr</span>
          <span className="muted shrink-0 text-xs tabular-nums">week {phase.season.week} of {phase.season.weeks}</span>
        </div>
        <div className="flex h-1.5 gap-1">
          {[[1, 15], [2, 7], [3, 4]].map(([b, w]) => {
            const from = b === 1 ? 0 : b === 2 ? 15 : 22, done = Math.min(w, Math.max(0, phase.season.week - from));
            return <div key={b} className="h-full overflow-hidden rounded-full bg-[var(--line)]" style={{ flex: w }}><div className="bg-accent h-full rounded-full" style={{ width: `${(done / w) * 100}%` }} /></div>;
          })}
        </div>
        <div className="muted flex justify-between text-[11px]"><span>Base</span><span>Cascais ↑ marathon-specific</span><span>Taper</span></div>
        <p className="pt-1 text-sm"><span className="font-medium">Block {phase.season.block} of 3: {phase.name}</span><span className="muted">, week {phase.week} of {phase.weeks}, to {phase.untilLabel}.</span></p>
        <p className="text-sm leading-relaxed">{phase.focus}</p>
      </div>

      {phase.principles.length > 0 && (
        <details className="group">
          <summary className="text-accent flex cursor-pointer list-none items-center gap-1 text-sm font-medium">How I&apos;m coaching you <span className="transition-transform group-open:rotate-90" aria-hidden>›</span></summary>
          <p className="muted mt-2 text-sm leading-relaxed">Runna plans the sessions. My job: explain why each one is there, review every run (what went well, where you stand, what to improve) and get you to the start line ready. The methods:</p>
          <ul className="mt-2 space-y-2.5">
            {phase.principles.map((p) => (
              <li key={p.title} className="text-sm leading-relaxed"><span className="font-medium">{p.title}. </span><span className="muted">{p.text}</span></li>
            ))}
          </ul>
        </details>
      )}
      <details className="group">
        <summary className="text-accent flex cursor-pointer list-none items-center gap-1 text-sm font-medium">What I know about you <span className="transition-transform group-open:rotate-90" aria-hidden>›</span></summary>
        <div className="mt-2 space-y-2 text-sm leading-relaxed">
          <div className="grid grid-cols-4 gap-1.5">
            {ATHLETE.pbs.map((b) => (
              <div key={b.label} className="rounded-xl bg-[var(--fill)] px-2 py-1.5">
                <div className="muted text-[11px]">{b.label}</div>
                <div className="font-semibold tabular-nums">{b.time}</div>
              </div>
            ))}
          </div>
          <p><span className="font-medium">Heart rate. </span><span className="muted">Threshold about {ATHLETE.lthr} bpm (from your all-out 5Ks), max about {ATHLETE.maxHr}. Easy running is anything under about {ATHLETE.easyCeil}. Garmin&apos;s zones come from max heart rate and call 138+ &quot;zone 3&quot;, so I judge your easy runs by the {ATHLETE.easyCeil} ceiling instead.</span></p>
          <p><span className="font-medium">Injuries. </span><span className="muted">Two left ankle sprains this autumn (the mileage dips in the weeks of 5 Sep and 2 Nov), on top of older ones from football. Those dips, and the careful build-backs after them, were injury caution, not lost fitness. A sprain that repeats is the biggest threat to your block: a few minutes of single-leg balance most days cuts the risk of another by roughly a third to a half in studies. If it keeps feeling loose, a physio check is worth it.</span></p>
        </div>
      </details>
      {!edit && objective.details && (
        <details className="group">
          <summary className="muted flex cursor-pointer list-none items-center gap-1 text-xs">Details in your words <span className="transition-transform group-open:rotate-90" aria-hidden>›</span></summary>
          <div className="mt-1.5 space-y-0.5">{objective.details.split("\n").filter(Boolean).map((l) => <p key={l} className="muted text-sm">{l}</p>)}</div>
        </details>
      )}
    </section>
  );
}

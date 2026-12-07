"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LoggedView } from "@/lib/strength-log-load";
import type { CheckIn, Review } from "@/lib/strength-log";
import { NoteComposer } from "./note-composer";
import { WeighIn } from "./loops";
import { feelLabel } from "@/lib/effort";

const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
const ARROW = { up: { t: "↑", c: "text-good" }, same: { t: "=", c: "muted" }, down: { t: "↓", c: "text-warn" }, new: { t: "•", c: "muted" } } as const;
const QUESTIONS = ["rpe", "feel", "pain", "finished"] as const;
const STATUS = { done: { t: "Done ✓", c: "text-good" }, swapped: { t: "Swapped", c: "text-warn" }, missed: { t: "Not done", c: "muted" }, extra: { t: "Extra", c: "muted" } } as const;
/** Open check-in questions; none while the check-in is switched off (v3 default). */
export const openCount = (v: { checkIn: CheckIn; ask?: boolean }) => (v.ask === false ? 0 : QUESTIONS.filter((k) => v.checkIn[k] === null).length);

function Choice<T extends string | number>({ label, value, options, onChange, cols }: { label: string; value: T | null; options: [T, string][]; onChange: (v: T) => void; cols?: number }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-sm font-medium">{value === null && <span className="bg-accent h-1.5 w-1.5 rounded-full" aria-hidden />}{label}</div>
      <div className="seg grid gap-1 rounded-full p-1" style={{ gridTemplateColumns: `repeat(${cols ?? options.length}, 1fr)` }}>
        {options.map(([v, l]) => (
          <button key={String(v)} type="button" onClick={() => onChange(v)} aria-pressed={v === value}
            className={`rounded-full py-1.5 text-sm font-medium tabular-nums ${v === value ? "seg-on" : "muted"}`}>{l}</button>
        ))}
      </div>
    </div>
  );
}

function Lines({ items, dot }: { items: string[]; dot: string }) {
  return <>{items.map((t) => <li key={t} className="flex gap-2"><span className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} aria-hidden />{t}</li>)}</>;
}

/** A done session: what was lifted, the coach's review, the check-in questions and GT's notes. */
export function DoneSheet({ v, onClose }: { v: LoggedView; onClose: () => void }) {
  const router = useRouter();
  const s = v.session;
  const [c, setC] = useState<CheckIn>(v.checkIn);
  const [review, setReview] = useState<Review>(v.review);
  const notes = v.checkIn.notes;
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const seq = useRef(0);
  const questionsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k); document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [onClose]);

  async function save(next: CheckIn) {
    setC(next);
    const n = ++seq.current;
    setState("saving");
    const r = await fetch("/api/strength-checkin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date: s.date, checkIn: next }) }).catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    if (n !== seq.current) return; // a newer answer is on its way
    if (d?.review) setReview(d.review);
    setState(d ? "saved" : "idle");
    router.refresh();
  }
  const set = <K extends keyof CheckIn>(k: K, val: CheckIn[K]) => save({ ...c, [k]: val, notes });
  const open = openCount({ checkIn: c, ask: v.ask });
  const hardMin = Math.round(s.zoneMin[2] + s.zoneMin[3] + s.zoneMin[4]);

  return createPortal(
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label={`${s.title} session`} onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--line)]" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="eyebrow">{dayName(s.date)} · done ✓</div>
            <h2 className="mt-0.5 text-2xl font-semibold">{s.title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--card)] muted">✕</button>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          {[[s.minutes !== null ? `${s.minutes}` : "–", "min"], [`${s.setCount}`, "sets"], [s.avgHr ? `${s.avgHr}` : "–", "avg bpm"], [s.load !== null ? `${Math.round(s.load)}` : "–", "load"]].map(([n, l]) => (
            <div key={l} className="rounded-2xl bg-[var(--card)] py-2"><div className="text-lg font-semibold tabular-nums">{n}</div><div className="muted text-[11px]">{l}</div></div>
          ))}
        </div>
        {(v.watch.rpe !== null || v.watch.feel !== null) && (
          <p className="muted mt-2 text-xs">On your watch: {[v.watch.rpe !== null && `effort ${v.watch.rpe}/10`, feelLabel(v.watch.feel) && `felt ${feelLabel(v.watch.feel)!.toLowerCase()}`].filter(Boolean).join(" · ")}</p>
        )}
        {open > 0 && (
          <button type="button" onClick={() => questionsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })} className="chip mt-3 flex w-full items-center justify-between text-left">
            <span className="text-accent font-medium">Claudio has {open} quick question{open > 1 ? "s" : ""} for you</span><span className="muted" aria-hidden>↓</span>
          </button>
        )}

        <section className="mt-5 space-y-3">
          <div className="eyebrow">Coach's review</div>
          <p className="text-[17px] leading-snug" style={{ fontFamily: "var(--serif)" }}>{review.headline}</p>
          <ul className="space-y-2 text-sm leading-relaxed">
            <Lines items={review.went} dot="bg-good" />
            <Lines items={review.work} dot="bg-warn" />
            <Lines items={review.next} dot="bg-accent" />
          </ul>
          {hardMin > 0 && s.avgHr && <p className="muted text-xs">Heart rate: average {s.avgHr}, max {s.maxHr ?? "–"} bpm, {hardMin} min in zone 3 or above.</p>}
        </section>

        {v.vsPlan && v.vsPlan.plannedCount > 0 && (
          <section className="mt-6 space-y-2">
            <div className="flex items-baseline justify-between">
              <div className="eyebrow">Planned vs done</div>
              <span className="muted text-xs tabular-nums">{v.vsPlan.doneCount} of {v.vsPlan.plannedCount} as planned</span>
            </div>
            <ol className="divide-y divide-[var(--line)] text-sm">
              {v.vsPlan.rows.map((r) => (
                <li key={r.hevy + r.status} className="py-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={`min-w-0 font-medium ${r.status === "missed" ? "muted line-through" : ""}`}>{r.hevy}</span>
                    <span className={`shrink-0 text-xs font-medium ${STATUS[r.status].c}`}>{STATUS[r.status].t}</span>
                  </div>
                  {r.planned && <div className="muted text-xs tabular-nums">Plan: {r.planned}</div>}
                  {r.done && <div className="text-xs tabular-nums">Done: {r.done.filter((x) => !x.startsWith("W ")).join(", ")}</div>}
                  {r.instead && <div className="text-xs tabular-nums"><span className="text-warn font-medium">Instead: {r.instead.name}</span> · {r.instead.sets.filter((x) => !x.startsWith("W ")).join(", ")}</div>}
                </li>
              ))}
            </ol>
          </section>
        )}

        <section className="mt-6 space-y-3">
          <div className="eyebrow">What you did</div>
          {s.source === "watch" && <p className="muted text-xs">From your watch, which counts reps but not weights. The full sets from Hevy replace this once it syncs.</p>}
          <ol className="divide-y divide-[var(--line)]">
            {s.exercises.map((e) => (
              <li key={e.name} className="space-y-1 py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-medium">{e.name}</span>
                  {e.change && <span className={`shrink-0 text-sm font-semibold ${ARROW[e.change.verdict].c}`} aria-label={e.change.verdict}>{ARROW[e.change.verdict].t}</span>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {e.sets.map((x, i) => <span key={i} className="rounded-full bg-[var(--card)] px-2.5 py-0.5 text-xs tabular-nums">{/^\d+$/.test(x) ? `${x} reps` : x}</span>)}
                </div>
                {e.change && <div className="muted flex justify-between gap-3 text-xs"><span>{e.change.before ? `Last time ${e.change.before}` : "First time logged"}</span><span className="text-right">{e.change.next}</span></div>}
              </li>
            ))}
          </ol>
          {!s.exercises.length && <p className="muted text-sm">No exercises in yet. They appear once Hevy syncs to Garmin.</p>}
        </section>

        {v.ask && <section ref={questionsRef} className="mt-6 scroll-mt-4 space-y-4">
          <div className="flex items-baseline justify-between">
            <div className="eyebrow">Your check-in</div>
            <span className="muted text-xs" aria-live="polite">{state === "saving" ? "Saving…" : state === "saved" ? "Saved ✓" : open ? "Tap to answer" : ""}</span>
          </div>
          <div className="space-y-1">
            <Choice label="How hard was it, out of 10?" value={c.rpe} cols={10} onChange={(x) => set("rpe", x)}
              options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, String(n)] as [number, string])} />
            <div className="muted flex justify-between px-1 text-[11px]"><span>Easy</span><span>7-8: 2 reps left</span><span>Max</span></div>
          </div>
          <Choice label="How did the weights feel?" value={c.feel} onChange={(x) => set("feel", x)} options={[["strong", "Strong"], ["ok", "Normal"], ["heavy", "Heavy"]]} />
          <div className="space-y-2">
            <Choice label="Any pain or niggles?" value={c.pain} onChange={(x) => set("pain", x)} options={[["none", "None"], ["little", "A little"], ["yes", "Yes"]]} />
            {(c.pain === "little" || c.pain === "yes") && (
              <input value={c.painWhere} onChange={(e) => setC({ ...c, painWhere: e.target.value })} onBlur={() => save({ ...c, notes })}
                placeholder="Where? e.g. left knee on lunges" aria-label="Where is the pain?" className="w-full rounded-xl border line p-2.5 text-sm" />
            )}
          </div>
          <Choice label="Did you finish the session?" value={c.finished} onChange={(x) => set("finished", x)} options={[["all", "All of it"], ["most", "Most"], ["short", "Cut short"]]} />
          {c.notes.trim() && <p className="text-sm"><span className="muted text-xs">Earlier note: </span>{c.notes}</p>}
          {Date.now() - Date.parse(`${s.date}T12:00:00Z`) < 2 * 864e5 && <WeighIn date={s.date} prompt="Weighed at the gym? Add it here (lunchtime reads run 0.5-1 kg high, that's fine)." />}
          <NoteComposer date={s.date} sessionRef={`strength:${s.date}`} planned={v.planned} done={v.loggedNames} suggestedSwap={v.suggestedSwap} initial={v.notes} />
          <p className="muted text-xs">Your answers shape this review and your next session. Stop if anything hurts sharply. Not medical advice.</p>
        </section>}
      </div>
    </div>,
    document.body,
  );
}

"use client";
/**
 * v3 step 5: tweak anything. The run sheet (move, shorten, easy, skip) with the rule check and the consequence
 * preview before confirming; the "What changed" card with Undo and "Done in Runna"; Swap and Short on time in the gym.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { Check } from "@/lib/tweaks/rules";
import type { TweakView } from "@/lib/tweaks/load";
import { swapOptions } from "@/lib/tweaks/swaps";

export type TweakRun = { date: string; title: string; kind: string; km: number | null };
type Mode = "run-move" | "run-shorten" | "run-easy" | "run-skip";

const send = async (body: unknown) => {
  const r = await fetch("/api/tweaks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return r?.ok ? r.json().catch(() => null) : null;
};
const dow = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
const add = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const name = (t: string) => t.split(" - ").pop()!.trim();

/** A "Tweak" link that opens the run sheet. */
export function TweakRunButton({ run, today, label = "Tweak" }: { run: TweakRun; today: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-accent text-xs font-medium">{label}</button>
      {open && <RunTweakSheet run={run} today={today} onClose={() => setOpen(false)} />}
    </>
  );
}

export function RunTweakSheet({ run, today, onClose, demo }: { run: TweakRun; today: string; onClose: () => void;
  /** Screenshots only: open on a choice with its check already made. */
  demo?: { mode: Mode; to?: string; check: Check } }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode | null>(demo?.mode ?? null);
  const [to, setTo] = useState<string | null>(demo?.to ?? null);
  const [km, setKm] = useState<string>(run.km ? String(Math.max(3, Math.round(run.km * 0.7))) : "");
  const [check, setCheck] = useState<Check | null>(demo?.check ?? null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<TweakView | null>(null);
  const tweak = mode === "run-move" ? (to ? { kind: mode, run: { date: run.date, title: run.title }, to } : null)
    : mode === "run-shorten" ? (Number(km) > 0 ? { kind: mode, run: { date: run.date, title: run.title }, km: Number(km) } : null)
    : mode ? { kind: mode, run: { date: run.date, title: run.title } } : null;
  const key = JSON.stringify(tweak);
  useEffect(() => {
    if (demo) return;
    setCheck(null);
    if (!tweak) return;
    const t = setTimeout(() => { send({ action: "preview", tweak }).then((d) => setCheck(d?.check ?? null)); }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k); document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [onClose]);
  async function confirm() {
    setBusy(true);
    const d = await send({ action: "create", tweak });
    setBusy(false);
    if (d?.tweak) { setDone(d.tweak); router.refresh(); }
  }
  const days = Array.from({ length: 7 }, (_, i) => add(today, i)).filter((d) => d !== run.date);
  const MODES: [Mode, string][] = [["run-move", "Move"], ["run-shorten", "Shorten"], ...(run.kind !== "easy" ? [["run-easy", "Easy"] as [Mode, string]] : []), ["run-skip", "Skip"]];
  return createPortal(
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label={`Tweak ${name(run.title)}`} onClick={onClose}>
      <div className="sheet space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-[var(--line)]" />
        <div>
          <div className="eyebrow !text-[11px]">Tweak · {dow(run.date)}{run.km ? ` · ${run.km} km` : ""}</div>
          <h2 className="text-[19px] leading-snug" style={{ fontFamily: "var(--serif)" }}>{name(run.title)}</h2>
        </div>
        {done ? <Changed t={done} onUndone={onClose} /> : (
          <>
            <div className="seg grid gap-1 rounded-full p-1" style={{ gridTemplateColumns: `repeat(${MODES.length}, 1fr)` }}>
              {MODES.map(([m, l]) => <button key={m} type="button" onClick={() => setMode(m)} className={`rounded-full py-1.5 text-sm font-medium ${m === mode ? "seg-on" : "muted"}`}>{l}</button>)}
            </div>
            {mode === "run-move" && (
              <div className="grid grid-cols-6 gap-1.5">
                {days.map((d) => <button key={d} type="button" onClick={() => setTo(d)} className={`rounded-xl border line py-1.5 text-sm ${to === d ? "bg-accent border-transparent text-white" : ""}`}>{dow(d)}<span className="block text-[11px] opacity-70">{Number(d.slice(8))}</span></button>)}
              </div>
            )}
            {mode === "run-shorten" && (
              <label className="flex items-center gap-2 text-sm">To <input type="number" inputMode="decimal" min={1} max={50} value={km} onChange={(e) => setKm(e.target.value)} className="w-20 rounded-xl border line p-2 tabular-nums" /> km</label>
            )}
            {tweak && !check && <p className="muted text-sm">Checking the plan…</p>}
            {check && (
              <div className="space-y-2">
                {check.warnings.length > 0 && <ul className="space-y-1 text-sm">{check.warnings.map((w) => <li key={w} className="text-warn">⚠︎ {w}</li>)}</ul>}
                <div className="rounded-2xl bg-[var(--fill)] p-3">
                  <div className="eyebrow !text-[11px]">What changes</div>
                  <ul className="mt-1 space-y-1 text-sm">{check.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                  {check.runna && <p className="muted mt-2 text-xs">{check.runna}</p>}
                </div>
                <button type="button" disabled={busy} onClick={confirm} className="bg-accent w-full rounded-full py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                  {check.warnings.length ? "Do it anyway" : "Confirm"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** One tweak: what changed and why, Runna instruction with "Done in Runna", and Undo while it's under 24 h old. */
export function Changed({ t, onUndone }: { t: TweakView; onUndone?: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState(t.status);
  const [runna, setRunna] = useState(t.runnaDone);
  const [busy, setBusy] = useState(false);
  async function undo() {
    setBusy(true);
    const d = await send({ action: "undo", id: t.id });
    setBusy(false);
    if (d?.tweak) { setStatus(d.tweak.status); router.refresh(); onUndone?.(); }
  }
  if (status === "undone") return <p className="muted text-sm">Undone: {t.title}. The plan is back as it was.</p>;
  return (
    <div className="space-y-1.5">
      <p className="font-medium leading-snug">✓ {t.title}</p>
      <ul className="space-y-0.5 text-sm">{t.lines.map((l) => <li key={l}>{l}</li>)}</ul>
      {t.runna && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={runna} onChange={(e) => { setRunna(e.target.checked); send({ action: "runna", id: t.id, done: e.target.checked }); }} className="mt-0.5 h-4 w-4 accent-[var(--accent)]" />
          <span className={runna ? "muted line-through" : ""}>{t.runna} <span className="muted">Done in Runna</span></span>
        </label>
      )}
      {t.undo && <button type="button" disabled={busy} onClick={undo} className="rounded-full border line px-3 py-1 text-xs font-medium">Undo</button>}
    </div>
  );
}

/** Today: tweaks from the last 24 h. */
export function ChangesCard({ tweaks }: { tweaks: TweakView[] }) {
  const live = tweaks.filter((t) => t.status === "active");
  if (!live.length) return null;
  return (
    <section className="card space-y-3">
      <div className="eyebrow !text-[11px]">What changed</div>
      {live.map((t) => <div key={t.id} className="border-t line pt-2.5 first:border-0 first:pt-0"><Changed t={t} /></div>)}
    </section>
  );
}

/** Settings: every tweak, newest first. */
export function TweakHistory({ tweaks }: { tweaks: TweakView[] }) {
  if (!tweaks.length) return <p className="muted text-sm">No tweaks yet.</p>;
  return (
    <ul className="space-y-2 text-sm">
      {tweaks.map((t) => (
        <li key={t.id} className="flex items-start justify-between gap-2">
          <span className={t.status === "undone" ? "muted line-through" : ""}>{t.title}</span>
          <span className="muted shrink-0 text-xs tabular-nums">{new Date(t.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" })}</span>
        </li>
      ))}
    </ul>
  );
}

/** Gym floor: Short on time (re-trim to 30 or 20 min) for the whole session. */
export function ShortOnTime({ date, title }: { date: string; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function pick(minutes: 20 | 30) {
    setBusy(true);
    if (await send({ action: "gym-time", date, minutes, title })) router.refresh();
    setBusy(false); setOpen(false);
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="rounded-full border line px-3.5 py-2 text-sm font-medium">Short on time</button>;
  return (
    <span className="flex gap-1.5">
      {([30, 20] as const).map((m) => <button key={m} type="button" disabled={busy} onClick={() => pick(m)} className="bg-accent rounded-full px-3 py-2 text-sm font-medium text-white">{m} min</button>)}
    </span>
  );
}

/** Gym floor: Swap one exercise (machine busy), from the substitution table. */
export function SwapExercise({ date, exercise }: { date: string; exercise: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const opts = swapOptions(exercise);
  if (!opts.length) return null;
  async function pick(to: string) {
    setBusy(true);
    if (await send({ action: "gym-swap", date, from: exercise, to })) router.refresh();
    setBusy(false); setOpen(false);
  }
  return (
    <div className="mt-1">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-accent text-sm font-medium">{open ? "Keep it" : "Swap"}</button>
      {open && (
        <ul className="mt-1.5 space-y-1.5">
          {opts.map((o) => (
            <li key={o.name}>
              <button type="button" disabled={busy} onClick={() => pick(o.name)} className="w-full rounded-xl border line p-2.5 text-left">
                <span className="block text-base font-semibold">{o.name}{o.good ? "" : " · partial"}</span>
                <span className="muted block text-sm">{o.line}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Screenshots only: the run sheet, open when the page's hash is #tweak-sheet. */
export function DemoTweakSheet(p: { run: TweakRun; today: string; demo: { mode: Mode; to?: string; check: Check } }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(location.hash === "#tweak-sheet"); }, []);
  return open ? <RunTweakSheet {...p} onClose={() => setOpen(false)} /> : null;
}

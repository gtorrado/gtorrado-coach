"use client";
/**
 * v3 step 5: gym tweaks. The "What changed" card with Undo; Swap and Short on time in the gym view.
 * Runs aren't tweaked in the app: Runna holds the pen on the running plan.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { TweakView } from "@/lib/tweaks/load";
import { swapOptions } from "@/lib/tweaks/swaps";

const send = async (body: unknown) => {
  const r = await fetch("/api/tweaks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return r?.ok ? r.json().catch(() => null) : null;
};
/** One tweak: what changed and why, and Undo while it's under 24 h old. */
export function Changed({ t, onUndone }: { t: TweakView; onUndone?: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState(t.status);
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
              <button type="button" disabled={busy} onClick={() => pick(o.name)} className="w-full rounded-2xl border line bg-[var(--bg)] px-4 py-3 text-left">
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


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

/** One line for a change: the week's moves themselves (not "Strength week … changed"), else the title. */
export function oneLine(t: Pick<TweakView, "kind" | "title" | "lines">): string {
  if (t.kind !== "gym-week" || !t.lines.length) return t.title;
  const d = (x: string) => x.slice(0, 3);
  return t.lines.map((l) => l.replace(/\.$/, "")
    .replace(/^(.+) moves from (\w+) to (\w+)$/, (_, a, b, c) => `${a}: ${d(b)} → ${d(c)}`)
    .replace(/^(\w+) becomes (.+) \(was (.+)\)$/, (_, a, b, c) => `${d(a)}: ${c} → ${b}`)
    .replace(/^(.+) on (\w+) comes out of the plan$/, (_, a, b) => `${a} on ${d(b)} dropped`)
    .replace(/^(.+) added on (\w+)$/, (_, a, b) => `${a} added on ${d(b)}`)).join(" · ");
}

/** Who made the change and where, so a line is never a mystery. */
export function madeBy(kind: string): string {
  return kind === "gym-week" ? "You, in My week" : kind.startsWith("gym") ? "You, in the gym sheet" : "Your change";
}

/** "today 18:27" / "yesterday 22:40", London time. */
export function when(iso: string, now = new Date()): string {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const d = new Date(iso);
  const t = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  if (day(d) === day(now)) return `today ${t}`;
  const y = new Date(now.getTime() - 86_400_000);
  return day(d) === day(y) ? `yesterday ${t}` : `${d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "Europe/London" })} ${t}`;
}

function ChangeLine({ t }: { t: TweakView }) {
  const router = useRouter();
  const [status, setStatus] = useState(t.status);
  const [busy, setBusy] = useState(false);
  async function undo() {
    setBusy(true);
    const d = await send({ action: "undo", id: t.id });
    setBusy(false);
    if (d?.tweak) { setStatus(d.tweak.status); router.refresh(); }
  }
  const text = oneLine(t);
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0">
        <span className={`block truncate text-sm ${status === "undone" ? "muted line-through" : ""}`} title={text}>{text}</span>
        <span className="muted block text-xs">{madeBy(t.kind)} · {when(t.createdAt)}</span>
      </span>
      {status === "undone" ? <span className="muted shrink-0 text-xs">Undone</span>
        : t.undo && <button type="button" disabled={busy} onClick={undo} className="text-accent shrink-0 px-2 py-1 text-sm font-medium">Undo</button>}
    </li>
  );
}

/** Today: changes from the last 24 h, one line each, with Undo. The detail is in Settings → Tweak history. */
export function ChangesCard({ tweaks }: { tweaks: TweakView[] }) {
  const live = tweaks.filter((t) => t.status === "active");
  if (!live.length) return null;
  return (
    <section className="card !py-3">
      <div className="eyebrow !text-[11px]">What changed</div>
      <ul className="divide-y divide-[var(--line)]">{live.map((t) => <ChangeLine key={t.id} t={t} />)}</ul>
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


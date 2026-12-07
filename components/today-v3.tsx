"use client";
/** v3 Today: recovery line, today's training, this week, footer links. Nothing on this screen needs a tap. */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { RecoveryNum, RecoveryVerdict, StripDay, TrainingCard } from "@/lib/today/v3";
import { shortTitle } from "@/lib/today/v3";
import { PAIN_AREAS } from "@/lib/coach/note-kinds";
import { TweakRunButton, type TweakRun } from "./tweaks";

const TONE = { good: "text-good", warn: "text-warn", bad: "text-bad", plain: "" } as const;
const DOT = { good: "bg-good", warn: "bg-warn", bad: "bg-bad" } as const;
const ARROW = { up: "↑", down: "↓", flat: "→" } as const;

function Why({ lines, label = "Why?" }: { lines: string[]; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-accent text-xs font-medium">{open ? "Hide" : label}</button>
      {open && <ul className="muted mt-1.5 space-y-1 text-xs leading-relaxed">{lines.map((l) => <li key={l}>{l}</li>)}</ul>}
    </>
  );
}

export function RecoveryLine({ v, nums, why }: { v: RecoveryVerdict; nums: RecoveryNum[]; why: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card !py-3">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full text-left">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-[17px] font-semibold">
            {v.tone in DOT && <span className={`h-2.5 w-2.5 rounded-full ${DOT[v.tone as keyof typeof DOT]}`} aria-hidden />}{v.label}
          </span>
          <span className="text-accent text-xs font-medium">{open ? "Hide" : "Why?"}</span>
        </div>
        {nums.length > 0 && (
          <div className="mt-1.5 flex gap-4 text-sm tabular-nums">
            {nums.map((n) => (
              <span key={n.key}><span className="muted text-xs">{n.label} </span><span className={`font-semibold ${TONE[n.tone]}`}>{n.value}{n.arrow && <span className="ml-0.5 text-xs" aria-label={n.arrow}>{ARROW[n.arrow]}</span>}</span></span>
            ))}
          </div>
        )}
      </button>
      {open && <ul className="muted mt-2 space-y-1 text-xs leading-relaxed">{why.map((l) => <li key={l}>{l}</li>)}</ul>}
    </section>
  );
}

export function TrainingCardView({ c, verdict, tweak }: { c: TrainingCard; verdict: string | null;
  /** v3 step 5: today's run as planned, for the Tweak sheet (left out once it's done). */
  tweak?: { run: TweakRun; today: string } | null }) {
  const r = c.run;
  return (
    <section className="card space-y-2.5">
      <div className="eyebrow !text-[11px]">{c.mode === "recovery-week" ? "Recovery week" : c.mode === "rest" ? "Rest day" : "Today's training"}</div>
      {c.mode === "rest" && <p className="text-[17px] leading-snug" style={{ fontFamily: "var(--serif)" }}>Rest from running. Let the legs absorb the week.</p>}
      {c.mode === "recovery-week" && !r && <p className="text-[17px] leading-snug" style={{ fontFamily: "var(--serif)" }}>No prescribed training. Optional 15-20 min of mobility.</p>}
      {r && (
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className={`text-[19px] leading-snug ${r.done ? "muted" : ""}`} style={{ fontFamily: "var(--serif)" }}>{shortTitle(r.title)}{r.done && " ✓"}</h2>
            {r.km && <span className="muted shrink-0 text-sm tabular-nums">{r.km} km</span>}
          </div>
          {!r.done && r.summary && <p className="text-sm">{r.summary}</p>}
          {r.done && verdict && <p className="text-sm">{verdict} <Link href="/running" className="text-accent text-xs font-medium">Review ›</Link></p>}
          {r.preFuel && <p className="text-sm"><span className="muted">⛽ </span>{r.preFuel}</p>}
          {r.duringFuel && <p className="text-sm"><span className="muted">⛽ </span>{r.duringFuel}</p>}
          <div className="flex flex-wrap gap-x-4 [&>ul]:order-last [&>ul]:basis-full"><Why lines={[r.why]} />{tweak && !r.done && <TweakRunButton run={tweak.run} today={tweak.today} />}</div>
        </div>
      )}
      {c.gym && (
        <Link href="/strength" className="flex items-center justify-between gap-2 border-t line pt-2.5">
          <span className="text-sm"><span className="font-medium">{c.gym.done ? "✓ " : "🏋️ "}{c.gym.title}</span>{c.gym.why && <span className="muted block text-xs">{c.gym.why}</span>}</span>
          <span className="muted" aria-hidden>›</span>
        </Link>
      )}
      {c.tomorrow && (
        <div className="space-y-1 border-t line pt-2.5">
          <div className="eyebrow !text-[11px]">Tomorrow · {shortTitle(c.tomorrow.title)}</div>
          {c.tomorrow.preFuel && <p className="text-sm"><span className="muted">⛽ </span>{c.tomorrow.preFuel}</p>}
          {c.tomorrow.duringFuel && <p className="text-sm"><span className="muted">⛽ </span>{c.tomorrow.duringFuel}</p>}
        </div>
      )}
    </section>
  );
}

const runIcon = (kind: string) => (kind === "long" ? "L" : ["intervals", "tempo", "threshold", "race"].includes(kind) ? "Q" : "E");

export function WeekStrip({ days, today }: { days: StripDay[]; today?: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const d = days.find((x) => x.date === sel) ?? null;
  return (
    <section className="card !py-3">
      <div className="eyebrow !text-[11px]">This week</div>
      <div className="mt-2 grid grid-cols-7 gap-1 text-center">
        {days.map((x) => (
          <button key={x.date} type="button" onClick={() => setSel(sel === x.date ? null : x.date)} aria-pressed={sel === x.date}
            className={`rounded-xl py-1.5 ${sel === x.date ? "bg-accent/10" : ""}`} aria-label={`${x.date}: ${[x.run?.title, x.gym, x.travel].filter(Boolean).join(", ") || "rest"}`}>
            <div className={`text-[11px] ${x.today ? "text-accent font-semibold" : "muted"}`}>{x.dow}</div>
            <div className={`text-sm tabular-nums ${x.today ? "font-semibold" : ""}`}>{x.day}</div>
            <div className="mt-1 flex h-4 items-center justify-center gap-0.5 text-[10px] font-semibold">
              {x.run && <span className={`rounded px-1 ${x.done.run ? "muted line-through" : runIcon(x.run.kind) === "E" ? "muted" : "text-accent"}`}>{runIcon(x.run.kind)}</span>}
              {x.gym && <span className={x.done.gym ? "muted" : ""}>🏋️</span>}
              {x.travel && <span>✈️</span>}
            </div>
          </button>
        ))}
      </div>
      {d && (
        <div className="mt-2 space-y-0.5 border-t line pt-2 text-sm">
          {d.run && <p>{d.done.run ? "✓ " : ""}{shortTitle(d.run.title)}</p>}
          {d.gym && <p>🏋️ {d.gym}{d.done.gym ? " ✓" : ""}</p>}
          {d.travel && <p>✈️ {d.travel}</p>}
          {!d.run && !d.gym && !d.travel && <p className="muted">Rest day.</p>}
          <div className="flex gap-4">
            {d.run && !d.done.run && today && <TweakRunButton run={{ date: d.date, title: d.run.title, kind: d.run.kind, km: null }} today={today} label="Tweak run" />}
            {d.gym && <Link href="/strength" className="text-accent text-xs font-medium">Open in Strength ›</Link>}
          </div>
        </div>
      )}
      <p className="muted mt-1.5 text-[11px]">E easy · Q quality · L long</p>
    </section>
  );
}

const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.ok).catch(() => false);

/** Footer: no prompts, two links that open small forms. */
export function FooterLinks({ date }: { date: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<"niggle" | "weight" | null>(null);
  const [area, setArea] = useState<string>("Knee");
  const [sev, setSev] = useState(3);
  const [gait, setGait] = useState(false);
  const [kg, setKg] = useState("");
  const [msg, setMsg] = useState("");
  async function niggle() {
    const ok = await post("/api/session-notes", { date, sessionRef: null, note: { kind: "pain", area, severity: sev, changesGait: gait } });
    setMsg(ok ? "Noted. The coach will adjust your plan." : "Didn't save, try again"); if (ok) { setOpen(null); router.refresh(); }
  }
  async function weight() {
    const w = Number(kg.replace(",", "."));
    if (!(w >= 40 && w <= 150)) return setMsg("Enter your weight in kg");
    const ok = await post("/api/body", { date, source: "manual", weightKg: w });
    setMsg(ok ? "Saved." : "Didn't save, try again"); if (ok) { setOpen(null); setKg(""); router.refresh(); }
  }
  return (
    <section className="space-y-2 px-1">
      <div className="flex justify-center gap-6 text-sm">
        <button type="button" className="text-accent font-medium" onClick={() => { setOpen(open === "niggle" ? null : "niggle"); setMsg(""); }}>Report a niggle</button>
        <button type="button" className="text-accent font-medium" onClick={() => { setOpen(open === "weight" ? null : "weight"); setMsg(""); }}>Add weight</button>
      </div>
      {open === "niggle" && (
        <div className="card space-y-2.5 text-sm">
          <label className="flex items-center justify-between gap-2">Where
            <select value={area} onChange={(e) => setArea(e.target.value)} className="rounded-xl border line bg-transparent px-2 py-1.5">{PAIN_AREAS.map((a) => <option key={a}>{a}</option>)}</select>
          </label>
          <label className="block">How bad: <span className="font-semibold tabular-nums">{sev}/10</span>
            <input type="range" min={1} max={10} value={sev} onChange={(e) => setSev(Number(e.target.value))} className="w-full" />
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={gait} onChange={(e) => setGait(e.target.checked)} /> It changes how I run</label>
          <button type="button" onClick={niggle} className="w-full rounded-full bg-accent py-2 font-medium text-white">Save</button>
        </div>
      )}
      {open === "weight" && (
        <div className="card flex items-center gap-2 text-sm">
          <input inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="kg" aria-label="Weight in kg" className="w-24 rounded-xl border line bg-transparent p-2 tabular-nums" />
          <button type="button" onClick={weight} className="rounded-full bg-accent px-4 py-2 font-medium text-white">Save</button>
        </div>
      )}
      {msg && <p className="muted text-center text-xs">{msg}</p>}
    </section>
  );
}

const AREA = { training: "Heads-up · training", strength: "Heads-up · strength", fuel: "Heads-up · fuel & recovery", race: "Heads-up · race", travel: "Heads-up · travel" } as const;

/** v3 step 4: a heads-up that catches a mistake before it happens. One line, a Why?, and at most one button. */
export function HeadsUpCard({ h }: { h: import("@/lib/headsup/load").HeadsUpView }) {
  const router = useRouter();
  const p = h.proposal;
  const [status, setStatus] = useState(p?.status ?? "pending");
  const [busy, setBusy] = useState(false);
  async function accept() {
    if (!p) return;
    setBusy(true);
    const r = await fetch(`/api/proposals/${p.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "accept" }) }).catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (d?.proposal) { setStatus(d.proposal.status); router.refresh(); }
  }
  const done = p && status !== "pending";
  const [open, setOpen] = useState(false);
  return (
    <section className="card space-y-1.5" data-headsup={h.id}>
      <div className="eyebrow !text-accent !text-[11px]">{AREA[h.area]}</div>
      <p className="font-medium leading-snug">{h.title}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {h.action?.href && <Link href={h.action.href} className="text-accent text-xs font-medium">{h.action.label} ›</Link>}
        {p && !done && <button type="button" disabled={busy} onClick={accept} className="bg-accent rounded-full px-3 py-1 text-xs font-medium text-white disabled:opacity-60">{h.action!.label}</button>}
        {done && <span className="text-good text-xs font-medium">{status === "declined" ? "Kept as planned" : `Done: ${String(p.payload.to)}`}{p.type === "swap-run" && status !== "declined" ? ". Change it in Runna too." : ""}</span>}
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-accent text-xs font-medium">{open ? "Hide" : "Why?"}</button>
      </div>
      {open && <ul className="muted space-y-1 text-xs leading-relaxed">{h.why.map((l) => <li key={l}>{l}</li>)}</ul>}
    </section>
  );
}

/** The slim Today page: the coach's call, today's plan, the last session, and the week at a glance. */
import Link from "next/link";
import type { Game } from "@/lib/game";
import type { DayReview } from "@/lib/review";
import type { TodayData } from "@/lib/today";
import type { TodayCall } from "@/lib/today-call";
import { RunReview } from "./run-review";
import { shortReview } from "@/lib/review/short";
import { RingSvg } from "./game";
import { SupplementChecklist } from "./supplements";

const DOT = { go: "bg-good", easy: "bg-warn", rest: "bg-bad" } as const;
const Chevron = () => <span className="muted text-lg leading-none" aria-hidden>›</span>;

export function TodayCallCard({ c }: { c: TodayCall }) {
  const Row = ({ label, text }: { label: string; text: string }) => (
    <div className="flex gap-3 text-sm"><span className="muted w-9 shrink-0">{label}</span><span>{text}</span></div>
  );
  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${DOT[c.tone]}`} aria-hidden />
        <span className="eyebrow !text-[11px]">Today&apos;s call</span>
      </div>
      <p className="text-[19px] leading-snug" style={{ fontFamily: "var(--serif)" }}>{c.headline}</p>
      <div className="space-y-1.5">
        <Row label="Run" text={c.run} />
        <Row label="Gym" text={c.gym} />
        <Row label="Fuel" text={c.fuel} />
      </div>
    </section>
  );
}

export function PlanCard({ t, supplements }: { t: TodayData; supplements: string[] }) {
  const gymDone = t.todaysActivities.some((a) => (a.type ?? "").includes("strength"));
  const Item = ({ href, kind, title, sub, done }: { href: string; kind: string; title: string; sub?: string; done: boolean }) => (
    <Link href={href} className="flex items-center gap-3 border-t line pt-3">
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs ${done ? "border-good bg-good text-white" : "border-[var(--muted)]"}`} aria-hidden>{done ? "✓" : ""}</span>
      <span className="min-w-0 flex-1">
        <span className="muted block text-xs">{kind}</span>
        <span className="block truncate font-semibold">{title}</span>
        {sub && <span className="muted block truncate text-xs">{sub}</span>}
      </span>
      <Chevron />
    </Link>
  );
  return (
    <section className="card space-y-2.5">
      <h2>Today&apos;s plan</h2>
      {t.runs.length ? t.runs.map((r) => <Item key={r.title} href="/running?open=session#session" kind="Run" title={r.title} sub={r.summary} done={r.completed} />)
        : <p className="muted text-sm">Rest from running today.</p>}
      {t.strength.map((s) => <Item key={s.title} href="/strength" kind="Gym" title={s.title} sub="Tap for the full session" done={gymDone} />)}
      <div className="pt-1"><SupplementChecklist date={t.date} taken={supplements} /></div>
    </section>
  );
}

export function LastSessionCard({ days, bare = false }: { days: { today: DayReview; yesterday: DayReview }; bare?: boolean }) {
  const pick = [days.today, days.yesterday].flatMap((d) => [...d.workouts].reverse().map((w) => ({ d, w }))).find((x) => x.w.review);
  if (!pick) return null;
  const { d, w } = pick, r = w.review!;
  const when = d.date === days.today.date ? "Today" : "Yesterday";
  // "Kensington and Chelsea - W5 Thu Intervals - Broken Miles" reads as "Broken Miles".
  const name = w.title.split(" - ").pop()!.trim();
  const headline = r.headline.split(w.title).join(name);
  return (
    <section className={bare ? "space-y-2" : "card space-y-2"}>
      <div className="flex items-baseline justify-between gap-2">
        {!bare && <h2>Last session</h2>}
        <span className="muted shrink-0 text-xs">{when}{w.time ? ` · ${w.time}` : ""}</span>
      </div>
      <div className="font-semibold">{name}</div>
      <RunReview r={shortReview({ ...r, headline })} stats={w.stats} backpack={w.backpack} />
    </section>
  );
}

export function WeekCard({ g, races, bare = false }: { g: Game; races: { short: string; daysToGo: number }[]; bare?: boolean }) {
  return (
    <section className={bare ? "space-y-3" : "card space-y-3"}>
      {!bare && <h2>This week</h2>}
      <div className="grid grid-cols-3 gap-1 text-center">
        {g.rings.map((r) => (
          <div key={r.key} className="flex flex-col items-center gap-1">
            <RingSvg ring={r} size={60} />
            <div className="text-xs font-semibold">{r.label}</div>
            <div className="muted text-[11px] leading-tight tabular-nums">{r.value} / {r.max} {r.key === "sleep" ? "nights" : r.unit}</div>
          </div>
        ))}
      </div>
      {races.length > 0 && <p className="muted text-center text-xs">{races.map((r, i) => `${r.short} in ${r.daysToGo}${i === 0 ? " days" : ""}`).join(" · ")}</p>}
    </section>
  );
}

/** Option B: recovery in one line, opening to the full morning briefing. */
type Tone = "good" | "ok" | "bad";
const TONE: Record<Tone, string> = { good: "text-good", ok: "text-warn", bad: "text-bad" };
const DOT_T: Record<Tone, string> = { good: "bg-good", ok: "bg-warn", bad: "bg-bad" };

/** Recovery in one line, colour-coded, opening to the full morning briefing. */
export function BriefingRow({ t, text, open = false }: { t: TodayData; text: string; open?: boolean }) {
  // Every figure and colour from the metrics service: last night vs the sleep target, HRV and resting HR vs the 60-day baseline.
  const m = t.metrics;
  const items: { label: string; value: string; tone: Tone }[] = [];
  if (m.sleep.lastNightH != null) items.push({ label: "Sleep", value: `${m.sleep.lastNightH.toFixed(1)} h`, tone: m.sleep.lastNightH >= m.sleep.targetH ? "good" : m.sleep.lastNightH >= 6 ? "ok" : "bad" });
  if (m.hrv.today != null) {
    const { baseline: b, swc } = m.hrv;
    items.push({ label: "HRV", value: `${m.hrv.today}`, tone: b == null || swc == null ? "ok" : m.hrv.today >= b - swc ? "good" : m.hrv.daysOff >= 3 ? "bad" : "ok" });
  }
  if (m.rhr.today != null) {
    const b = m.rhr.baseline;
    items.push({ label: "RHR", value: `${m.rhr.today}`, tone: b == null ? "ok" : m.rhr.today < b + 3 ? "good" : m.rhr.today < b + 5 ? "ok" : "bad" });
  }
  return (
    <details className="card group !py-3" open={open}>
      <summary className="flex cursor-pointer list-none items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="muted block text-xs">Morning briefing</span>
          {items.length ? (
            <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium tabular-nums">
              {items.map((i) => (
                <span key={i.label} className="inline-flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${DOT_T[i.tone]}`} aria-hidden />
                  <span className="muted font-normal">{i.label}</span> <span className={TONE[i.tone]}>{i.value}</span>
                </span>
              ))}
            </span>
          ) : <span className="block text-sm font-medium">No recovery data yet</span>}
        </span>
        <span className="muted text-lg leading-none transition-transform group-open:rotate-90" aria-hidden>›</span>
      </summary>
      <p className="mt-3 whitespace-pre-line text-sm leading-relaxed">{text}</p>
      <p className="muted mt-2 text-xs">Green: at or better than your normal. Amber: a little off. Red: well off, so go easier.</p>
    </details>
  );
}

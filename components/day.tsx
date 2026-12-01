/** A day at a glance: finished workouts with the coach's commentary, notable things, and the supplement ticks. */
import type { DayReview } from "@/lib/review";
import type { CoachReview } from "@/lib/session-review";
import type { Reply } from "@/lib/replies";
import { NoteItem } from "./notes";
import { SupplementChecklist } from "./supplements";

export function DayCard({ title, review, replies, emptyText }: { title: string; review: DayReview; replies: Record<string, Reply[]>; emptyText: string }) {
  const rep = (code: string) => (replies[`${review.date}|${code}`] ?? []).map((r) => ({ reply: r.reply, response: r.response, resolved: r.resolved }));
  return (
    <section className="card space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">{title}</h2>
        <span className="muted text-xs">{new Date(`${review.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</span>
      </div>

      {review.workouts.length === 0 && review.missed.length === 0 && <p className="muted text-sm">{emptyText}</p>}

      {review.workouts.map((w) => (
        <div key={w.id} className="space-y-2 rounded-xl bg-[var(--bg)] p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 truncate font-semibold">{w.title}</span>
            {w.time && <span className="muted shrink-0 text-xs">{w.time}</span>}
          </div>
          {w.stats && <p className="muted text-xs tabular-nums">{w.stats}</p>}
          {w.review ? (
            <>
              <CoachReviewBlock r={w.review} />
              <details className="group">
                <summary className="muted cursor-pointer list-none text-xs">Quick checks and replies <span className="inline-block transition-transform group-open:rotate-90">›</span></summary>
                <ul className="mt-2 space-y-2">{w.notes.map((n) => <NoteItem key={n.code} note={n} date={review.date} replies={rep(n.code)} />)}</ul>
              </details>
            </>
          ) : <ul className="space-y-2">{w.notes.map((n) => <NoteItem key={n.code} note={n} date={review.date} replies={rep(n.code)} />)}</ul>}
        </div>
      ))}

      {review.missed.map((m) => (
        <p key={m.title} className="text-warn text-sm">Not recorded: {m.title}. If you did it without the watch, or skipped it on purpose, that's fine: don't make it up later.</p>
      ))}

      {review.notes.length > 0 && (
        <ul className="space-y-2">{review.notes.map((n) => <NoteItem key={n.code} note={n} date={review.date} replies={rep(n.code)} />)}</ul>
      )}

      <div className="space-y-1.5">
        <div className="muted text-xs uppercase tracking-wide">Supplements</div>
        <SupplementChecklist date={review.date} taken={review.supplements} />
      </div>
    </section>
  );
}

export function CoachReviewBlock({ r }: { r: CoachReview }) {
  const Part = ({ title, items, dot }: { title: string; items: string[]; dot: string }) => items.length ? (
    <div className="space-y-1">
      <div className="eyebrow !text-[11px]">{title}</div>
      <ul className="space-y-1.5 text-sm leading-relaxed">{items.map((t) => <li key={t} className="flex gap-2"><span className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />{t}</li>)}</ul>
    </div>
  ) : null;
  return (
    <div className="space-y-3">
      <p className="text-[17px] leading-snug" style={{ fontFamily: "var(--serif)" }}>{r.headline}</p>
      <Part title="What went well" items={r.went} dot="bg-good" />
      <Part title="Where you stand" items={r.stand ?? []} dot="bg-[var(--muted)]" />
      <Part title="What to improve" items={r.work} dot="bg-warn" />
      <Part title="What's next" items={r.next} dot="bg-accent" />
    </div>
  );
}

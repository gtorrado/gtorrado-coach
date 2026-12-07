"use client";
/** Learn (Phase 4): today's 60-second lesson, the next-morning recall question, and the lesson list. */
import Link from "next/link";
import { useState } from "react";
import type { RenderedLesson } from "@/lib/learn/lessons";

const post = (body: unknown) => fetch("/api/learn", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
  .then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ correct?: boolean } | null>;

export function LessonCard({ l }: { l: RenderedLesson }) {
  return (
    <section className="card space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="eyebrow !text-[11px]">Learn · 60 seconds · {l.topic}</span>
        <Link href="/learn" className="text-accent shrink-0 text-xs font-medium">All lessons</Link>
      </div>
      <h2 className="text-[19px] leading-snug" style={{ fontFamily: "var(--serif)" }}>{l.title}</h2>
      <div className="space-y-2 text-sm leading-relaxed">{l.body.map((p) => <p key={p}>{p}</p>)}</div>
      <p className="muted text-xs">Tomorrow morning: one quick question on this.</p>
    </section>
  );
}

export function RecallCard({ l }: { l: RenderedLesson }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  async function answer(i: number) {
    setBusy(true); setPicked(i);
    const r = await post({ action: "recall", id: l.id, answer: i });
    setBusy(false);
    if (!r) setPicked(null);
  }
  const right = picked !== null && picked === l.recall.answer;
  return (
    <section className="card space-y-2.5">
      <div className="eyebrow !text-[11px]">Quick question · {l.title}</div>
      <p className="font-medium">{l.recall.q}</p>
      <div className="flex flex-col gap-1.5">
        {l.recall.options.map((o, i) => (
          <button key={o} type="button" disabled={busy || picked !== null} onClick={() => answer(i)}
            className={`rounded-xl border px-3 py-2 text-left text-sm ${picked === null ? "line" : i === l.recall.answer ? "border-good bg-good/10" : i === picked ? "border-warn bg-warn/10" : "line opacity-60"}`}>{o}</button>
        ))}
      </div>
      {picked !== null && <p className="text-sm">{right ? "Right. Marked as learned." : `Not quite: it's "${l.recall.options[l.recall.answer]}". This lesson comes back on a later day.`}</p>}
    </section>
  );
}

type ListLesson = RenderedLesson & { state?: "new" | "learned" | "review" | "recall"; where?: string | null };

/** v3: the lesson list. No quizzes and no progress labels: tap to read. "Used in …" says where a lesson applies. */
export function LessonList({ groups }: { groups: { name: string; weeks: string; lessons: ListLesson[] }[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <section key={g.name} className="card space-y-1">
          <div className="flex items-baseline justify-between gap-2"><h2 className="text-[19px] leading-snug">{g.name}</h2><span className="muted shrink-0 whitespace-nowrap text-xs tabular-nums">{g.weeks}</span></div>
          <ul className="divide-y divide-[var(--line)]">
            {g.lessons.map((l) => (
              <li key={l.id} className="py-2.5">
                <button type="button" className="flex w-full items-start justify-between gap-3 text-left text-sm" aria-expanded={open === l.id}
                  onClick={() => { const next = open === l.id ? null : l.id; setOpen(next); if (next && l.state === "new") void post({ action: "read", id: l.id }); }}>
                  <span>
                    <span className="block font-medium">{l.title}</span>
                    {l.where && <span className="text-accent block text-xs">{l.where}</span>}
                  </span>
                  <span className="muted shrink-0 transition-transform" style={{ transform: open === l.id ? "rotate(90deg)" : undefined }} aria-hidden>›</span>
                </button>
                {open === l.id && <div className="mt-2 space-y-2 text-sm leading-relaxed">{l.body.map((p) => <p key={p}>{p}</p>)}</div>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** v3 step 6: Learn browsed by "This week" (lessons for the current block, linked to sessions) or by topic. */
export function LearnLibrary({ week, topics }: { week: { name: string; weeks: string; lessons: ListLesson[] } | null; topics: { name: string; weeks: string; lessons: ListLesson[] }[] }) {
  const [tab, setTab] = useState<"week" | "topic">(week ? "week" : "topic");
  return (
    <div className="space-y-3">
      <div className="seg grid grid-cols-2 gap-1 rounded-full p-1">
        {([["week", "This week"], ["topic", "By topic"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-full py-1.5 text-sm font-medium ${tab === k ? "seg-on" : "muted"}`}>{l}</button>
        ))}
      </div>
      {tab === "week" && week ? <LessonList groups={[week]} /> : <LessonList groups={topics} />}
    </div>
  );
}

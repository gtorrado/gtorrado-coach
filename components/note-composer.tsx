"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NOTE_KINDS, PAIN_AREAS, type NoteKind, type PainArea } from "@/lib/coach/note-kinds";
import type { NoteView } from "@/lib/session-notes";
import { ProposalCard } from "./proposal-card";

const KIND_LABEL = Object.fromEntries(NOTE_KINDS.map((k) => [k.kind, k.label])) as Record<NoteKind, string>;

/**
 * A note for the coach (C2): first say what it is, then type. The engine answers what was actually said:
 * a swap is judged against the substitution table, pain runs the pain check, a question waits for the weekly check-in.
 */
export function NoteComposer({ date, sessionRef, planned, done, suggestedSwap, initial }: {
  date: string; sessionRef: string | null;
  /** Exercises in the plan for this session, and what was logged (for the swap pickers). */
  planned: string[]; done: string[];
  /** A swap spotted from the log (a plan lift missing, a substitute logged): pre-fills the swap chip. */
  suggestedSwap?: { planned: string; done: string } | null;
  initial: NoteView[];
}) {
  const router = useRouter();
  const [kind, setKind] = useState<NoteKind | null>(null);
  const [text, setText] = useState("");
  const [nudge, setNudge] = useState(false);
  const [from, setFrom] = useState(suggestedSwap?.planned ?? planned[0] ?? "");
  const [to, setTo] = useState(suggestedSwap?.done ?? done[0] ?? "");
  const [area, setArea] = useState<PainArea | null>(null);
  const [severity, setSeverity] = useState<number | null>(null);
  const [gait, setGait] = useState<boolean | null>(null);
  const [notes, setNotes] = useState<NoteView[]>(initial);
  const [busy, setBusy] = useState(false);

  const ready = kind === "swap" ? Boolean(from && to && from !== to)
    : kind === "pain" ? area !== null && severity !== null && gait !== null
      : kind ? text.trim().length > 0 : false;

  async function save() {
    if (!kind || !ready || busy) return;
    const note = kind === "swap" ? { kind, planned: from, done: to, text: text.trim() || undefined }
      : kind === "pain" ? { kind, area, severity, changesGait: gait, text: text.trim() || undefined }
        : { kind, text: text.trim() };
    setBusy(true);
    const r = await fetch("/api/session-notes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date, sessionRef, note }) }).catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (d?.note) { setNotes([d.note, ...notes]); setKind(null); setText(""); setArea(null); setSeverity(null); setGait(null); router.refresh(); }
  }

  const options = (xs: string[]) => [...new Set(xs)].map((x) => <option key={x} value={x}>{x}</option>);

  return (
    <div className="space-y-3">
      <div className="text-sm font-medium">Note for Claudio</div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What is the note about?">
        {NOTE_KINDS.map((k) => (
          <button key={k.kind} type="button" role="radio" aria-checked={kind === k.kind} onClick={() => setKind(kind === k.kind ? null : k.kind)}
            className={`chip text-sm ${kind === k.kind ? "!border-[var(--color-accent)] text-accent font-medium" : ""}`}>{k.label}</button>
        ))}
      </div>

      {kind === "swap" && (
        <div className="grid grid-cols-2 gap-2 text-sm">
          <label className="space-y-1"><span className="muted text-xs">Planned</span>
            <select value={from} onChange={(e) => setFrom(e.target.value)} className="w-full rounded-xl border line p-2.5">{options([...planned, from].filter(Boolean))}</select></label>
          <label className="space-y-1"><span className="muted text-xs">Did instead</span>
            <select value={to} onChange={(e) => setTo(e.target.value)} className="w-full rounded-xl border line p-2.5">{options([...done, to].filter(Boolean))}</select></label>
        </div>
      )}
      {kind === "pain" && (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Where?">
            {PAIN_AREAS.map((a) => <button key={a} type="button" role="radio" aria-checked={area === a} onClick={() => setArea(a)} className={`chip !px-3 !py-1.5 text-sm ${area === a ? "!border-[var(--color-accent)] text-accent font-medium" : ""}`}>{a}</button>)}
          </div>
          <div>
            <div className="mb-1.5 font-medium">How bad, out of 10?</div>
            <div className="seg grid grid-cols-11 gap-0.5 rounded-full p-1">
              {Array.from({ length: 11 }, (_, n) => <button key={n} type="button" aria-pressed={severity === n} onClick={() => setSeverity(n)} className={`rounded-full py-1.5 text-xs font-medium tabular-nums ${severity === n ? "seg-on" : "muted"}`}>{n}</button>)}
            </div>
          </div>
          <div>
            <div className="mb-1.5 font-medium">Does it change how you run or move?</div>
            <div className="seg grid grid-cols-2 gap-1 rounded-full p-1">
              {([[false, "No"], [true, "Yes"]] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={gait === v} onClick={() => setGait(v)} className={`rounded-full py-1.5 text-sm font-medium ${gait === v ? "seg-on" : "muted"}`}>{l}</button>)}
            </div>
          </div>
        </div>
      )}
      {kind && (
        <>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} aria-label="Your note"
            placeholder={kind === "question" ? "Your question for the weekly check-in" : kind === "context" ? "e.g. full backpack, gym was packed, short on sleep" : "Anything else (optional)"}
            className="w-full rounded-xl border line p-2.5 text-sm" />
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => (ready ? save() : setNudge(true))} disabled={busy} aria-disabled={!ready}
              className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-white">{busy ? "Saving…" : "Save note"}</button>
            {nudge && !ready && <span className="text-warn text-xs">{kind === "swap" ? "Pick both exercises first." : "Write a few words first."}</span>}
          </div>
        </>
      )}

      {notes.length > 0 && (
        <ul className="space-y-3 border-t line pt-3">
          {notes.map((n) => (
            <li key={n.id} className="space-y-2 text-sm">
              <p><span className="muted text-xs">{KIND_LABEL[n.kind as NoteKind] ?? "Note"}: </span>
                {n.kind === "swap" ? `${String(n.data.planned)} → ${String(n.data.done)}` : n.kind === "pain" ? `${String(n.data.area)}, ${String(n.data.severity)}/10${n.data.changesGait ? ", changes how I move" : ""}` : ""}
                {n.text ? `${n.kind === "swap" || n.kind === "pain" ? ". " : ""}${n.text}` : ""}</p>
              {n.reply && <p><span className="muted text-xs">Coach: </span>{n.reply}</p>}
              {n.proposal && <ProposalCard p={n.proposal} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

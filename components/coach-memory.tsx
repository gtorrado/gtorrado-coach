"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { MemoryItem } from "@/lib/coach-memory";
import { Fold } from "./fold";

const SOURCE: Record<MemoryItem["source"], string> = { seed: "From your plan", auto: "Learned from Hevy", you: "You added" };

async function send(body: object) {
  const r = await fetch("/api/coach-memory", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.ok;
}

function Item({ m, onSave }: { m: MemoryItem; onSave: (b: object) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(m.text);
  return (
    <li className="rounded-2xl bg-[var(--bg)] px-4 py-3">
      {editing ? (
        <div className="space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-label={`Edit: ${m.label}`}
            className="w-full rounded-xl border line bg-[var(--card)] px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <button type="button" disabled={text.trim().length < 2} onClick={() => { onSave({ action: "edit", id: m.id, text: text.trim() }); setEditing(false); }}
              className="bg-accent rounded-full px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Save</button>
            <button type="button" onClick={() => { setText(m.text); setEditing(false); }} className="rounded-full border line px-4 py-2 text-sm">Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm">{m.text}</p>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="muted text-xs">{SOURCE[m.source]}{m.edited ? " · edited by you" : ""}</span>
            <span className="flex shrink-0 gap-1">
              <button type="button" onClick={() => setEditing(true)} className="text-accent rounded-full px-3 py-1.5 text-sm font-medium">Edit</button>
              <button type="button" onClick={() => onSave({ action: "delete", id: m.id })} className="muted rounded-full px-3 py-1.5 text-sm">Delete</button>
            </span>
          </div>
        </>
      )}
    </li>
  );
}

/** v3 step 7: "What the coach knows", the memory every recommendation cites. Edit, delete or add. */
export function CoachMemory({ items, deleted }: { items: MemoryItem[]; deleted: MemoryItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState("");
  const [failed, setFailed] = useState(false);
  const save = (b: object) => start(async () => { const ok = await send(b); setFailed(!ok); if (ok) router.refresh(); });
  const groups: [string, MemoryItem[]][] = [
    ["Your body", items.filter((m) => m.kind === "body")],
    ["Rules the plan follows", items.filter((m) => m.kind === "rule")],
    ["Your preferences", items.filter((m) => m.kind === "preference" || m.kind === "yours")],
    ["What your log taught it", items.filter((m) => m.kind === "history")],
  ];
  return (
    <Fold id="coach-memory" title="What the coach knows" right={`${items.length} things`} preview="What every recommendation is built on. Edit anything that's wrong.">
      <p className="muted text-sm">Each workout reason cites what it used. Change or delete anything that's wrong, and the next plan follows it.</p>
      {groups.filter(([, xs]) => xs.length).map(([t, xs]) => (
        <div key={t} className="space-y-2">
          <div className="eyebrow">{t}</div>
          <ul className="space-y-2">{xs.map((m) => <Item key={m.id + m.text} m={m} onSave={save} />)}</ul>
        </div>
      ))}
      <div className="space-y-2">
        <div className="eyebrow">Add something</div>
        <textarea value={adding} onChange={(e) => setAdding(e.target.value)} rows={2} placeholder="e.g. Shoulder feels tight on overhead pressing."
          aria-label="Add something the coach should know" className="w-full rounded-2xl border line bg-[var(--bg)] px-4 py-3 text-sm" />
        <button type="button" disabled={adding.trim().length < 2 || pending} onClick={() => { save({ action: "add", text: adding.trim() }); setAdding(""); }}
          className="bg-accent rounded-full px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Add</button>
      </div>
      {deleted.length > 0 && (
        <details>
          <summary className="muted cursor-pointer text-sm">Deleted ({deleted.length})</summary>
          <ul className="mt-2 space-y-2">
            {deleted.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg)] px-4 py-3">
                <span className="muted text-sm line-through">{m.text}</span>
                <button type="button" onClick={() => save({ action: "restore", id: m.id })} className="text-accent shrink-0 rounded-full px-3 py-1.5 text-sm font-medium">Restore</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {pending && <p className="muted text-xs" aria-live="polite">Saving…</p>}
      {failed && <p className="text-warn text-xs" aria-live="polite">Couldn't save. Try again.</p>}
    </Fold>
  );
}

"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ProposalView } from "@/lib/proposals";

/** A change the coach proposes, as a structured card: Accept / Edit / Decline. Nothing changes until GT taps. */
export function ProposalCard({ p, bare = false }: { p: ProposalView; bare?: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState(p.status);
  const [editing, setEditing] = useState(false);
  const target = typeof p.payload.target === "string" ? p.payload.target : "";
  const [value, setValue] = useState(target);
  const [busy, setBusy] = useState(false);

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    const r = await fetch(`/api/proposals/${p.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (d?.proposal) { setStatus(d.proposal.status); setEditing(false); router.refresh(); }
  }

  const decided = status !== "pending";
  const [runnaDone, setRunnaDone] = useState(Boolean(p.runnaDone));
  const editLabel = p.type === "carbs" ? null : p.type.startsWith("swap-") ? "Change to" : "Sets × reps";
  const runnaLine = p.type === "swap-run" && typeof p.payload.from === "string"
    ? `In Runna: change "${p.payload.from}" to ${typeof p.payload.target === "string" ? p.payload.target : p.payload.to} (or run it easy and leave Runna as is).` : null;
  return (
    <div className={bare ? "" : "rounded-2xl border line bg-[var(--fill)] p-3.5"} aria-live="polite">
      <div className="eyebrow !text-[11px]">Coach proposes</div>
      <p className="mt-1 font-medium leading-snug">{p.title}</p>
      {p.body && <p className="muted mt-1 text-sm leading-snug">{p.body}</p>}
      {editing ? (
        <div className="mt-3 space-y-2">
          <label className="text-sm font-medium" htmlFor={`edit-${p.id}`}>{editLabel}</label>
          <input id={`edit-${p.id}`} value={value} onChange={(e) => setValue(e.target.value)} className="w-full rounded-xl border line p-2.5 text-sm tabular-nums" />
          <div className="flex gap-2">
            <button type="button" disabled={busy || !value.trim()} onClick={() => send({ action: "edit", edit: { target: value.trim() } })} className="bg-accent rounded-full px-4 py-2 text-sm font-medium text-white disabled:opacity-60">Save and accept</button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-full px-3 py-2 text-sm font-medium">Cancel</button>
          </div>
        </div>
      ) : decided ? (
        <div className="mt-2 space-y-2 text-sm">
          <p className="font-medium">{status === "declined" ? "Declined: the plan stays as it is." : p.type === "carbs" ? "Accepted: your easy and rest-day targets are updated." : "Accepted: it's in your plan."}</p>
          {status !== "declined" && runnaLine && (
            <>
              <p>{runnaLine}</p>
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={runnaDone} onChange={(e) => { setRunnaDone(e.target.checked); fetch(`/api/proposals/${p.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "runna-done", done: e.target.checked }) }).catch(() => null); }} className="h-4 w-4 accent-[var(--color-accent)]" />
                Done in Runna
              </label>
            </>
          )}
        </div>
      ) : (
        <div className={`mt-3 grid gap-2 ${editLabel ? "grid-cols-3" : "grid-cols-2"}`}>
          <button type="button" disabled={busy} onClick={() => send({ action: "accept" })} className="bg-accent rounded-full py-2 text-sm font-medium text-white">Accept</button>
          {editLabel && <button type="button" disabled={busy} onClick={() => setEditing(true)} className="rounded-full border line py-2 text-sm font-medium">Tweak</button>}
          <button type="button" disabled={busy} onClick={() => send({ action: "decline" })} className="rounded-full border line py-2 text-sm font-medium">Decline</button>
        </div>
      )}
    </div>
  );
}

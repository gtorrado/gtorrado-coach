"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BackpackTag } from "@/lib/loops/backpack";
import type { ShortReview } from "@/lib/review/short";
import type { ShoeTag } from "@/lib/shoes/load";
import { ShoeChip } from "./shoes";

export type ShoeTags = { tags: Record<number, ShoeTag>; options: { id: string; short: string }[] };

const PARTS = [
  { key: "went", label: "Went well", dot: "bg-good" },
  { key: "improve", label: "Improve", dot: "bg-warn" },
  { key: "next", label: "Next", dot: "bg-accent" },
] as const;

/** v3 step 6: verdict (serif), stat row (distance, pace, HR, watch RPE/feel), one tip, and "Why?" for the rest. */
export function RunReview({ r, stats, backpack, shoe }: { r: ShortReview; stats?: string | null; backpack?: BackpackTag | null; shoe?: { tag: ShoeTag; options: ShoeTags["options"] } | null }) {
  const router = useRouter();
  const [bag, setBag] = useState(backpack?.on ?? false);
  const [open, setOpen] = useState(false);
  async function flip() {
    if (!backpack) return;
    const on = !bag;
    setBag(on);
    const ok = await fetch("/api/backpack", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ activityId: backpack.id, date: backpack.date, on }) }).then((x) => x.ok).catch(() => false);
    if (!ok) setBag(!on); else router.refresh();
  }
  const cells = (stats ?? "").split(" · ").filter(Boolean);
  // "Why?" shows everything except the line already shown as the tip.
  const parts = PARTS.map((p) => ({ ...p, items: r[p.key].filter((t) => t !== r.tip) })).filter((p) => p.items.length);
  return (
    <div className="space-y-2.5">
      <p className="text-[17px] leading-snug" style={{ fontFamily: "var(--serif)" }}>{r.verdict}</p>
      {cells.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium tabular-nums">{cells.map((c) => <span key={c}>{c}</span>)}</div>
      )}
      {r.tip && <p className="rounded-2xl bg-[var(--fill)] px-3.5 py-2.5 text-sm leading-snug"><span className="eyebrow mr-1.5 !text-[11px]">Tip</span>{r.tip}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {parts.length > 0 && <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-accent text-xs font-medium">{open ? "Hide" : "Why?"}</button>}
        {shoe && <ShoeChip tag={shoe.tag} options={shoe.options} />}
        {backpack && (
          <button type="button" onClick={flip} aria-pressed={bag} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${bag ? "bg-accent/10 text-accent" : "muted border line"}`}>
            {bag ? "Backpack commute · not right? Tap" : "Ran with a backpack? Tap"}
          </button>
        )}
      </div>
      {open && (
        <div className="space-y-2">
          {parts.map((p) => (
            <div key={p.key}>
              <div className="flex items-center gap-1.5 text-xs font-medium"><span className={`h-1.5 w-1.5 rounded-full ${p.dot}`} aria-hidden />{p.label}</div>
              <ul className="muted mt-0.5 space-y-1 text-sm leading-relaxed">{p.items.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

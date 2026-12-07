"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BackpackTag } from "@/lib/loops/backpack";
import type { ShortReview } from "@/lib/review/short";

const CHIPS = [
  { key: "went", label: "Went well", dot: "bg-good" },
  { key: "improve", label: "Improve", dot: "bg-warn" },
  { key: "next", label: "Next", dot: "bg-accent" },
] as const;

/** U1: verdict (serif), stat row, and three folded chips. */
export function RunReview({ r, stats, backpack }: { r: ShortReview; stats?: string | null; backpack?: BackpackTag | null }) {
  const router = useRouter();
  const [bag, setBag] = useState(backpack?.on ?? false);
  async function flip() {
    if (!backpack) return;
    const on = !bag;
    setBag(on);
    const ok = await fetch("/api/backpack", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ activityId: backpack.id, date: backpack.date, on }) }).then((x) => x.ok).catch(() => false);
    if (!ok) setBag(!on); else router.refresh();
  }
  const [open, setOpen] = useState<(typeof CHIPS)[number]["key"] | null>(null);
  const cells = (stats ?? "").split(" · ").filter(Boolean);
  const chips = CHIPS.filter((c) => r[c.key].length);
  return (
    <div className="space-y-2.5">
      <p className="text-[17px] leading-snug" style={{ fontFamily: "var(--serif)" }}>{r.verdict}</p>
      {cells.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium tabular-nums">{cells.map((c) => <span key={c}>{c}</span>)}</div>
      )}
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {chips.map((c) => (
            <button key={c.key} type="button" role="tab" aria-selected={open === c.key} onClick={() => setOpen(open === c.key ? null : c.key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${open === c.key ? "border-accent bg-accent/10 text-accent" : "line"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} aria-hidden />{c.label}
            </button>
          ))}
        </div>
      )}
      {backpack && (
        <button type="button" onClick={flip} aria-pressed={bag} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${bag ? "bg-accent/10 text-accent" : "muted border line"}`}>
          {bag ? "Backpack commute · not right? Tap" : "Ran with a backpack? Tap"}
        </button>
      )}
      {open && <ul className="space-y-1.5 text-sm leading-relaxed" role="tabpanel">{r[open].map((t) => <li key={t}>{t}</li>)}</ul>}
    </div>
  );
}

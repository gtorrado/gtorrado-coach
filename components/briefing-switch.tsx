"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Settings: the wake-time briefing push on or off. */
export function BriefingSwitch({ initial, wake }: { initial: boolean; wake: string | null }) {
  const [on, setOn] = useState(initial);
  const router = useRouter();
  async function flip() {
    const next = !on;
    setOn(next);
    const ok = await fetch("/api/notify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ briefingPush: next }) }).then((r) => r.ok).catch(() => false);
    if (!ok) setOn(!next); else router.refresh();
  }
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <div className="min-w-0">
        <div className="text-sm font-medium">Briefing push when you wake</div>
        <div className="muted text-xs">{wake ? `Usually around ${wake}, 10 min after your watch sees you wake.` : "10 min after your watch sees you wake."} Today shows it either way.</div>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label="Briefing push when you wake" onClick={flip}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-[var(--line)]"}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}

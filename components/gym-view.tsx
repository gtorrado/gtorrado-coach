"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { copyText, type GymRow } from "@/lib/hevy/format";
import { ShortOnTime, SwapExercise } from "./tweaks";
import { guideFor } from "@/lib/exercise-guide";

const first = (s: string) => s.split(/(?<=[.!?])\s+(?=[A-Z])/)[0];

const GROUP = { superset: "Superset", core: "Superset · core", plyos: "Plyos" } as const;

/** H1: the session in large type for the gym floor, in Hevy's names and order, plus "Copy as text". */
export function GymView({ title, date, rows, onClose, iso, minutes }: { title: string; date: string; rows: GymRow[]; onClose: () => void;
  /** v3: the session's date, for Swap and Short on time (left out = no tweaks, e.g. a past session). */
  iso?: string; minutes?: number | null }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    // Keep the screen awake while the gym view is open, where the browser allows it.
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then((l) => { lock = l; }).catch(() => {});
    return () => { document.removeEventListener("keydown", k); lock?.release().catch(() => {}); };
  }, [onClose]);
  async function copy() {
    const text = copyText(title, date, rows);
    const ok = await navigator.clipboard?.writeText(text).then(() => true).catch(() => false);
    setCopied(Boolean(ok));
    if (ok) setTimeout(() => setCopied(false), 2000);
  }
  // Own portal (the sheet animates with a transform), and clicks stop here so they don't close the sheet behind.
  return createPortal(
    <div onClick={(e) => e.stopPropagation()} className="gym-view fixed inset-0 z-[60] overflow-y-auto bg-[var(--bg)]" role="dialog" aria-modal="true" aria-label={`${title}, gym view`}
      style={{ paddingTop: "max(16px, env(safe-area-inset-top))", paddingBottom: "max(24px, env(safe-area-inset-bottom))" }}>
      <div className="mx-auto max-w-xl px-4">
        <div className="sticky top-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-[var(--bg)] px-4 py-2">
          <div className="min-w-0 flex-1 basis-full">
            <div className="eyebrow !text-[11px]">{date}{minutes ? ` · trimmed to ${minutes} min` : ""}</div>
            <h2 className="text-2xl font-semibold">{title}</h2>
          </div>
          <div className="flex shrink-0 gap-2">
            {iso && !minutes && <ShortOnTime date={iso} title={title} />}
            <button type="button" onClick={copy} className="rounded-full border line px-3.5 py-2 text-sm font-medium" aria-live="polite">{copied ? "Copied ✓" : "Copy as text"}</button>
            <button type="button" onClick={onClose} aria-label="Close gym view" className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--card)] muted">✕</button>
          </div>
        </div>
        <ol className="mt-2 divide-y divide-[var(--line)]">
          {rows.map((r, i) => (
            <li key={i} className="py-4">
              {r.group && r.lines.length > 1 && <div className="eyebrow mb-1 !text-[12px]">{GROUP[r.group]}</div>}
              <div className={r.group && r.lines.length > 1 ? "space-y-3 border-l-2 border-accent pl-3" : "space-y-3"}>
                {r.lines.map((l) => (
                  <div key={l.hevy + l.plan}>
                    <div className="text-[22px] font-semibold leading-tight">{l.hevy}</div>
                    <div className="text-accent mt-0.5 text-[26px] font-semibold leading-tight tabular-nums">{l.sets}</div>
                    {(() => { const g = guideFor(l.plan)[0]; return g ? (
                      <div className="mt-1.5 space-y-0.5 text-base leading-snug">
                        <p><span className="font-medium">Cue: </span>{first(g.tip)}</p>
                        <p className="muted"><span className="font-medium">Why: </span>{first(g.why)}</p>
                      </div>) : null; })()}
                    {iso && <SwapExercise date={iso} exercise={l.plan} />}
                  </div>
                ))}
              </div>
              {r.inRests && <div className="muted mt-1 text-base">In the rests of {r.inRests.toLowerCase()}</div>}
            </li>
          ))}
        </ol>
      </div>
    </div>,
    document.body,
  );
}

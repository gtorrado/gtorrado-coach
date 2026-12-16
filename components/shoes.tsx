"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Fold } from "./fold";
import type { ShoeBook, ShoeTag } from "@/lib/shoes/load";
import { ORDER_LEAD_DAYS } from "@/lib/shoes/rotation";

async function post(body: Record<string, unknown>) {
  return fetch("/api/shoes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.ok).catch(() => false);
}
const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dayFmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** In a run review: the shoe it was assigned (or that GT set), one tap to change it. */
export function ShoeChip({ tag, options }: { tag: ShoeTag; options: { id: string; short: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(tag);
  async function choose(id: string) {
    setOpen(false);
    if (id === cur.pair && !cur.assumed) return;
    const prev = cur;
    setCur({ ...cur, pair: id, short: options.find((o) => o.id === id)?.short ?? id, assumed: false });
    if (await post({ action: "tag", activityId: tag.activityId, date: tag.date, pair: id })) router.refresh(); else setCur(prev);
  }
  return (
    <div className="space-y-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} title={cur.why}
        className="muted inline-flex items-center gap-1.5 rounded-full border line px-3 py-1 text-xs font-medium">
        <span aria-hidden>👟</span>{cur.short}{cur.assumed ? " · assumed" : ""} · {open ? "close" : "change"}
      </button>
      {open && (
        <div className="flex flex-wrap gap-1.5">
          {options.map((o) => (
            <button key={o.id} type="button" onClick={() => choose(o.id)} aria-pressed={o.id === cur.pair}
              className={`rounded-full px-3 py-1 text-xs font-medium ${o.id === cur.pair ? "bg-accent/10 text-accent" : "border line"}`}>{o.short}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Running → Shoes: km per pair against its limits, and order / new pair / retire. */
export function ShoesCard({ b, open = false }: { b: ShoeBook; open?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  async function act(key: string, body: Record<string, unknown>) {
    setBusy(key);
    const ok = await post(body);
    setBusy(null);
    if (ok) router.refresh();
  }
  const live = b.status.filter((x) => x.state !== "retired");
  const flagged = live.filter((x) => x.state === "warn" || x.state === "retire" || (x.warnOn && !x.pair.ordered && !b.pairs.some((p) => p.replaces === x.pair.id) && x.warnOn <= addDays(b.today, ORDER_LEAD_DAYS)));
  const preview = flagged.length ? flagged.map((x) => `${x.pair.short} ${x.km} km`).join(" · ") + " · order soon" : live.filter((x) => x.km > 0).map((x) => `${x.pair.short} ${x.km}`).join(" · ");
  return (
    <Fold title="Shoes" id="shoes" open={open} preview={preview}>
      <ul className="divide-y divide-[var(--line)]">
        {live.map((x) => {
          const p = x.pair;
          const lim = p.retireKm ?? Math.max(400, x.km);
          const pct = Math.min(100, (x.km / lim) * 100);
          const warnPct = p.warnKm != null ? (p.warnKm / lim) * 100 : null;
          const tone = x.state === "retire" ? "bg-bad" : x.state === "warn" ? "bg-warn" : "bg-accent";
          const replaced = b.pairs.some((q) => q.replaces === p.id);
          const line = x.state === "retire" ? `Past ${p.retireKm} km: no more runs assigned`
            : x.state === "new" ? "Not worn yet: first run easy"
            : p.ordered ? `Replacement ordered ${fmt(p.ordered)}${x.retireOn ? ` · retires ~${fmt(x.retireOn)}` : ""}`
            : replaced ? `New pair in the rotation${x.retireOn ? ` · retires ~${fmt(x.retireOn)}` : ""}`
            : x.warnOn && x.warnOn <= addDays(b.today, ORDER_LEAD_DAYS) ? `Order by ${dayFmt(x.orderBy ?? b.today)}${x.retireOn ? ` · ${p.retireKm} km ~${fmt(x.retireOn)}` : ""}`
            : p.warnKm != null ? `${p.warnKm - x.km} km to ${p.warnKm}${x.warnOn ? ` (~${fmt(x.warnOn)})` : ""}` : "No limits set";
          const isOpen = sel === p.id;
          return (
            <li key={p.id} className="py-2.5">
              <button type="button" onClick={() => setSel(isOpen ? null : p.id)} aria-expanded={isOpen} className="w-full space-y-1.5 text-left">
                <span className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium">{p.short} <span className="muted text-xs font-normal">{p.roleLabel}</span></span>
                  <span className={`shrink-0 tabular-nums font-semibold ${x.state === "retire" ? "text-bad" : x.state === "warn" ? "text-warn" : ""}`}>{x.km} km</span>
                </span>
                <span className="relative block h-1.5 overflow-hidden rounded-full bg-[var(--fill)]">
                  <span className={`absolute inset-y-0 left-0 rounded-full ${tone}`} style={{ width: `${pct}%` }} />
                  {warnPct != null && <span className="absolute inset-y-0 w-px bg-[var(--muted)]" style={{ left: `${warnPct}%` }} aria-hidden />}
                </span>
                <span className={`block text-xs ${x.state === "warn" || x.state === "retire" || line.startsWith("Order") ? "text-warn" : "muted"}`}>{line}</span>
              </button>
              {isOpen && (
                <div className="mt-2 space-y-2 rounded-2xl bg-[var(--fill)] px-4 py-3 text-sm">
                  <p className="muted text-xs leading-relaxed">{p.name} · bought {fmt(p.bought)} · warn {p.warnKm ?? "–"} km, retire {p.retireKm ?? "–"} km{x.lastRun ? ` · last run ${fmt(x.lastRun)}` : ""}</p>
                  <div className="flex flex-wrap gap-2">
                    {p.warnKm != null && !replaced && (
                      <button type="button" disabled={busy !== null} onClick={() => act(`o${p.id}`, { action: "ordered", pair: p.id, on: !p.ordered })}
                        className={`rounded-2xl px-4 py-2 text-xs font-medium ${p.ordered ? "bg-accent/10 text-accent" : "border line"}`}>{p.ordered ? "✓ Ordered" : "Mark ordered"}</button>
                    )}
                    {!replaced && x.km > 0 && (
                      <button type="button" disabled={busy !== null} onClick={() => act(`n${p.id}`, { action: "new", pair: p.id })} className="rounded-2xl border line px-4 py-2 text-xs font-medium">New pair arrived</button>
                    )}
                    <button type="button" disabled={busy !== null} onClick={() => act(`r${p.id}`, { action: "retire", pair: p.id, on: true })} className="muted rounded-2xl border line px-4 py-2 text-xs font-medium">Retire</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>


    </Fold>
  );
}

function addDays(d: string, n: number) { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }

"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { GUT_PRODUCTS } from "@/lib/food/gut-plan";
import type { GelEntry, GelSummary } from "@/lib/fuel/plan";

const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const name = (p: string) => GUT_PRODUCTS.find((x) => x.key === p)?.name ?? p;
const tone = (g: number) => (g >= 8 ? "text-good" : g < 6 ? "text-warn" : "");

/** v3 step 8: the gel log. Added when GT wants, never prompted. Feeds the "pack gels" heads-up and the race plans. */
export function GelLog({ today, entries, summary }: { today: string; entries: GelEntry[]; summary: GelSummary[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [product, setProduct] = useState(GUT_PRODUCTS[0].key);
  const [other, setOther] = useState("");
  const [gph, setGph] = useState("");
  const [gut, setGut] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const post = (b: object, done?: () => void) => start(async () => {
    const r = await fetch("/api/gels", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).catch(() => null);
    setFailed(!r?.ok);
    if (r?.ok) { done?.(); router.refresh(); }
  });
  const prod = product === "other" ? other.trim() : product;
  const ready = Boolean(prod) && gut != null;
  return (
    <section id="gels" className="card scroll-mt-4 space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2>Gel log</h2>
        {!open && <button type="button" onClick={() => setOpen(true)} className="text-accent text-sm font-medium">Log a gel</button>}
      </div>
      {summary.length > 0 ? (
        <ul className="space-y-2">
          {summary.map((s) => (
            <li key={s.product} className="flex items-baseline justify-between gap-3 rounded-2xl bg-[var(--bg)] px-4 py-3 text-sm">
              <span className="min-w-0"><span className="font-medium">{s.name}</span><span className="muted block text-xs">{s.runs} run{s.runs === 1 ? "" : "s"}{s.maxGph ? ` · up to ${s.maxGph} g/h` : ""} · last {day(s.last)}</span></span>
              <span className={`shrink-0 tabular-nums ${tone(s.avgGut)}`}>gut {s.avgGut}/10</span>
            </li>
          ))}
        </ul>
      ) : <p className="muted text-sm">Nothing logged yet. Add a gel after a long run when you want; the best one goes on your race plan.</p>}
      {open && (
        <div className="space-y-3 rounded-2xl bg-[var(--bg)] px-4 py-3">
          <label className="block space-y-1 text-sm"><span className="muted text-xs">Product</span>
            <select value={product} onChange={(e) => setProduct(e.target.value)} className="w-full rounded-xl border line bg-[var(--card)] px-3 py-2">
              {GUT_PRODUCTS.filter((p) => p.key !== "drink").map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
            </select>
          </label>
          {product === "other" && <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Which one? (check the label for nuts)" aria-label="Product name" className="w-full rounded-xl border line bg-[var(--card)] px-3 py-2 text-sm" />}
          <div className="flex gap-3">
            <label className="block flex-1 space-y-1 text-sm"><span className="muted text-xs">Carbs an hour (g)</span>
              <input inputMode="numeric" value={gph} onChange={(e) => setGph(e.target.value.replace(/\D/g, ""))} placeholder="60" className="w-full rounded-xl border line bg-[var(--card)] px-3 py-2" /></label>
            <label className="block flex-1 space-y-1 text-sm"><span className="muted text-xs">Run date</span>
              <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="w-full rounded-xl border line bg-[var(--card)] px-3 py-2" /></label>
          </div>
          <div className="space-y-1">
            <span className="muted text-xs">Gut, 0 (awful) to 10 (didn&apos;t notice)</span>
            <div className="grid grid-cols-6 gap-1.5">
              {Array.from({ length: 11 }, (_, i) => (
                <button key={i} type="button" onClick={() => setGut(i)} aria-pressed={gut === i}
                  className={`rounded-2xl py-2 text-sm tabular-nums ${gut === i ? "bg-accent text-white" : "bg-[var(--card)]"}`}>{i}</button>
              ))}
            </div>
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Note" className="w-full rounded-xl border line bg-[var(--card)] px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <button type="button" disabled={!ready || pending} onClick={() => post({ action: "add", date, product: prod, gph: gph ? Number(gph) : null, gut, note: note.trim() || null }, () => { setOpen(false); setGut(null); setGph(""); setNote(""); })}
              className="bg-accent rounded-full px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Save</button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full border line px-4 py-2 text-sm">Cancel</button>
          </div>
        </div>
      )}
      {entries.length > 0 && (
        <details>
          <summary className="muted cursor-pointer text-sm">Every entry ({entries.length})</summary>
          <ul className="mt-2 divide-y divide-[var(--line)] text-sm">
            {entries.slice(0, 20).map((e, i) => (
              <li key={`${e.id ?? "c"}-${i}`} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">{day(e.date)} · {name(e.product)}{e.gph ? ` · ${e.gph} g/h` : ""}<span className={`ml-1 ${tone(e.gut)}`}>· gut {e.gut}</span>{e.note && <span className="muted block truncate text-xs">{e.note}</span>}</span>
                {e.id != null && <button type="button" onClick={() => post({ action: "delete", id: e.id })} className="muted shrink-0 px-2 py-1 text-xs">Delete</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {failed && <p className="text-warn text-xs" aria-live="polite">Couldn&apos;t save. Try again.</p>}
    </section>
  );
}

"use client";
/** Settings for Phase 3: timing overrides, meal checks, recovery weeks, shoes, and InBody scans. */
import { useState } from "react";
import type { LoopSettings } from "@/lib/loops/load";

const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.ok).catch(() => false);
const clock = (m: number | null | undefined) => (m == null ? "" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
const toMin = (v: string) => { if (!v) return null; const [h, m] = v.split(":").map(Number); return h * 60 + m; };
const weekLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function LoopSettingsForm({ s, derived, mondays, runnaRecovery, shoeKm, showMealChecks = true }: {
  s: LoopSettings;
  /** v3: the meal-check mode only shows while meal checks are switched back on. */
  showMealChecks?: boolean;
  derived: { weekdayWake: number | null; weekendWake: number | null; bedtime: number | null };
  /** The next Mondays, for tagging recovery weeks. */
  mondays: string[]; runnaRecovery: string[];
  shoeKm: { name: string; km: number; note: string | null }[];
}) {
  const [v, setV] = useState(s);
  const [msg, setMsg] = useState("");
  const save = async (p: Partial<LoopSettings>) => {
    const next = { ...v, ...p };
    setV(next);
    setMsg("Saving…");
    setMsg((await post("/api/loops", p)) ? "Saved ✓" : "Didn't save, try again");
  };
  const timeRow = (label: string, key: "weekdayWake" | "weekendWake" | "bedtime") => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>{label}<span className="muted block text-xs">From your data: {clock(derived[key]) || "not enough nights yet"}</span></span>
      <input type="time" value={clock(v.timing[key])} onChange={(e) => save({ timing: { ...v.timing, [key]: toMin(e.target.value) } })}
        aria-label={`${label} override`} className="rounded-xl border line bg-transparent px-2 py-1.5 text-sm tabular-nums" />
    </label>
  );
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Timing</h3>
        <p className="muted text-xs">Worked out from your Garmin sleep (median of 14 days). Set a time only to override it; clear it to go back.</p>
        {timeRow("Weekday wake", "weekdayWake")}
        {timeRow("Weekend wake", "weekendWake")}
        {timeRow("Bedtime", "bedtime")}
      </div>
      {showMealChecks && <div className="space-y-2">
        <h3 className="text-sm font-semibold">Meal checks</h3>
        <div className="seg grid grid-cols-3 gap-1 rounded-full p-1">
          {([["each-meal", "After each meal"], ["recap", "Evening recap"], ["off", "Off"]] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={v.mealChecks === k} onClick={() => save({ mealChecks: k })} className={`rounded-full py-1.5 text-xs font-medium ${v.mealChecks === k ? "seg-on" : "muted"}`}>{l}</button>
          ))}
        </div>
      </div>}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Recovery weeks</h3>
        <p className="muted text-xs">No prescribed strength, food on recovery targets, Today about sleep and recovery.</p>
        <div className="flex flex-wrap gap-1.5">
          {mondays.map((m) => {
            const fixed = runnaRecovery.includes(m), on = fixed || v.recoveryWeeks.includes(m);
            return (
              <button key={m} type="button" disabled={fixed} aria-pressed={on}
                onClick={() => save({ recoveryWeeks: on ? v.recoveryWeeks.filter((x) => x !== m) : [...v.recoveryWeeks, m] })}
                className={`rounded-full px-3 py-1.5 text-xs font-medium tabular-nums ${on ? "bg-accent text-white" : "border line"}`}>
                w/c {weekLabel(m)}{fixed ? " · Runna" : ""}
              </button>
            );
          })}
        </div>
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Shoes</h3>
        <p className="muted text-xs">Km counted from your run check-ins. Add the km each pair had before.</p>
        {shoeKm.map((x) => (
          <div key={x.name} className="space-y-0.5">
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>{x.name} <span className="muted tabular-nums">· {x.km} km</span></span>
              <input inputMode="numeric" defaultValue={v.shoeStartKm[x.name] ?? ""} placeholder="km before" aria-label={`${x.name} km before`}
                onBlur={(e) => { const n = Number(e.target.value); if (e.target.value === "" || (n >= 0 && n <= 3000)) save({ shoeStartKm: { ...v.shoeStartKm, [x.name]: e.target.value === "" ? 0 : n } }); }}
                className="w-24 rounded-xl border line bg-transparent px-2 py-1.5 text-right text-sm tabular-nums" />
            </label>
            {x.note && <p className="text-warn text-xs">{x.note}</p>}
          </div>
        ))}
      </div>
      <InBodyForm />
      {msg && <p className="muted text-xs" aria-live="polite">{msg}</p>}
    </div>
  );
}

function InBodyForm() {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const [f, setF] = useState({ date: today, weightKg: "", muscleKg: "", fatPct: "", waistCm: "" });
  const [msg, setMsg] = useState("");
  const n = (x: string) => (x.trim() ? Number(x.replace(",", ".")) : null);
  const save = async () => {
    const body = { date: f.date, source: "inbody", weightKg: n(f.weightKg), muscleKg: n(f.muscleKg), fatPct: n(f.fatPct), waistCm: n(f.waistCm) };
    if (body.weightKg == null && body.muscleKg == null) { setMsg("Add at least weight or muscle mass."); return; }
    setMsg((await post("/api/body", body)) ? "Saved ✓" : "Didn't save: check the numbers");
  };
  const field = (k: keyof typeof f, label: string) => (
    <label className="text-xs"><span className="muted">{label}</span>
      <input inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="mt-0.5 w-full rounded-xl border line bg-transparent px-2 py-1.5 text-sm tabular-nums" />
    </label>
  );
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">InBody scan</h3>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs"><span className="muted">Date</span><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className="mt-0.5 w-full rounded-xl border line bg-transparent px-2 py-1.5 text-sm" /></label>
        {field("weightKg", "Weight (kg)")}
        {field("muscleKg", "Skeletal muscle (kg)")}
        {field("fatPct", "Body fat (%)")}
        {field("waistCm", "Waist (cm, optional)")}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={save} className="bg-accent rounded-full px-4 py-2 text-sm font-medium text-white">Save scan</button>
        {msg && <span className="muted text-xs" aria-live="polite">{msg}</span>}
      </div>
    </div>
  );
}

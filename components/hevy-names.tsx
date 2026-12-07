"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { HevyName } from "@/lib/hevy/names";

const SOURCE: Record<HevyName["source"], string> = { yours: "yours", logged: "as you logged it", library: "Hevy library", plan: "no match" };

/** H1: the plan exercise → Hevy exercise table. Change a name to match Hevy exactly; clear it to go back to the default. */
export function HevyNames({ rows, templates }: { rows: { plan: string; hevy: HevyName }[]; templates: { id: string; title: string }[] }) {
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(rows.map((r) => [r.plan, r.hevy.name])));
  const [state, setState] = useState<Record<string, string>>({});
  const router = useRouter();
  async function save(plan: string) {
    const hevy = vals[plan]?.trim() ?? "";
    const row = rows.find((r) => r.plan === plan)!;
    if (hevy === row.hevy.name) return;
    setState((s) => ({ ...s, [plan]: "Saving…" }));
    const templateId = templates.find((t) => t.title === hevy)?.id ?? null;
    const r = await fetch("/api/hevy/map", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan, hevy, templateId }) }).catch(() => null);
    setState((s) => ({ ...s, [plan]: r?.ok ? (hevy ? "Saved ✓" : "Back to default ✓") : "Didn't save, try again" }));
    if (r?.ok) router.refresh();
  }
  return (
    <div className="space-y-2">
      {templates.length > 0 && <datalist id="hevy-templates">{templates.map((t) => <option key={t.id} value={t.title} />)}</datalist>}
      <ul className="divide-y divide-[var(--line)]">
        {rows.map((r) => (
          <li key={r.plan} className="space-y-1 py-2.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{r.plan}</span>
              <span className="muted shrink-0 text-xs">{state[r.plan] ?? SOURCE[r.hevy.source]}</span>
            </div>
            <input value={vals[r.plan] ?? ""} onChange={(e) => setVals({ ...vals, [r.plan]: e.target.value })} onBlur={() => save(r.plan)}
              list={templates.length ? "hevy-templates" : undefined} aria-label={`Hevy name for ${r.plan}`}
              className="w-full rounded-xl border line bg-transparent p-2.5 text-sm" />
          </li>
        ))}
      </ul>
    </div>
  );
}

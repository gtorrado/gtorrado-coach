"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Features } from "@/lib/features";

type Item = { key: keyof Features; label: string; where: string };

/** Settings → Hidden features: each v2 feature v3 switched off, with a switch to bring it back. */
export function HiddenFeatures({ items, initial }: { items: Item[]; initial: Features }) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  async function flip(key: keyof Features) {
    const on = !f[key];
    setF({ ...f, [key]: on });
    const r = await fetch("/api/features", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key, on }) }).catch(() => null);
    if (!r?.ok) setF((x) => ({ ...x, [key]: !on }));
    else router.refresh();
  }
  return (
    <ul className="divide-y divide-[var(--line)]">
      {items.map((i) => (
        <li key={i.key} className="flex items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <div className="text-sm font-medium">{i.label}</div>
            <div className="muted text-xs">{i.where}</div>
          </div>
          <button type="button" role="switch" aria-checked={f[i.key]} aria-label={i.label} onClick={() => flip(i.key)}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${f[i.key] ? "bg-accent" : "bg-[var(--line)]"}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${f[i.key] ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </li>
      ))}
    </ul>
  );
}

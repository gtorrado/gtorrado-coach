/** v3: the effort and feel GT rates on the watch after an activity. Pure, safe for client components. */
export type WatchEffort = { rpe: number | null; feel: number | null };

export function effortOf(extra: Record<string, unknown> | null | undefined): WatchEffort {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const rpe = num(extra?.perceived_effort_rpe_1_10), feel = num(extra?.feel_0_100);
  return { rpe: rpe !== null ? Math.round(rpe) : null, feel };
}
/** Garmin's five feel steps: 0 very weak, 25 weak, 50 normal, 75 strong, 100 very strong. */
export const feelLabel = (f: number | null) => f === null ? null : ["Very weak", "Weak", "Normal", "Strong", "Very strong"][Math.max(0, Math.min(4, Math.round(f / 25)))];

/** Run review stat cells for the watch's effort and feel; nothing when GT didn't rate the run. */
export function effortCells(rpe: number | null | undefined, feel: number | null | undefined): string[] {
  const f = feelLabel(feel ?? null);
  return [rpe != null ? `RPE ${Math.round(rpe)}/10` : null, f ? `Felt ${f.toLowerCase()}` : null].filter((x): x is string => !!x);
}

/**
 * v3 step 5: gym tweaks (week moves, Short on time, exercise swaps). Pure helpers.
 * Runs are not tweaked here: Runna holds the pen on the running plan (GT, 7 Dec 2026).
 */

export const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });

/** Undo is offered for 24 hours. */
export const UNDO_MS = 24 * 3600_000;
export const canUndo = (createdAt: Date | string, now = Date.now()) => now - new Date(createdAt).getTime() < UNDO_MS;

/** Pure: a short line for each strength session that moved or changed. */
export function strengthDiff(before: { date: string; title: string | null }[], after: { date: string; title: string | null }[]): string[] {
  const b = before.filter((d) => d.title), a = after.filter((d) => d.title);
  const out: string[] = [];
  for (const x of b) {
    const same = a.find((y) => y.date === x.date);
    if (same?.title === x.title) continue;
    const moved = a.find((y) => y.title === x.title && !b.some((z) => z.date === y.date && z.title === y.title));
    if (moved) out.push(`${x.title} moves from ${dayName(x.date)} to ${dayName(moved.date)}.`);
    else if (same) out.push(`${dayName(x.date)} becomes ${same.title} (was ${x.title}).`);
    else out.push(`${x.title} on ${dayName(x.date)} comes out of the plan.`);
  }
  for (const y of a) if (!b.some((x) => x.date === y.date) && !b.some((x) => x.title === y.title)) out.push(`${y.title} added on ${dayName(y.date)}.`);
  return out;
}

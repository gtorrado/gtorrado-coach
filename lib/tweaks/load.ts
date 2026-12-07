/**
 * v3 step 5: gym tweaks in the database. "Short on time" and exercise swaps change the strength plan; strength week
 * moves are recorded so they can be undone. Every tweak re-syncs the "2027 London Strength Plan" calendar straight away.
 * Undo for 24 h; the history stays. Runs are never tweaked here: Runna holds the pen on the running plan.
 */
import { cache } from "react";
import { and, asc, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { canUndo, strengthDiff, UNDO_MS } from "./rules";
import type { SavedWeek, SeasonData } from "@/lib/strength-plan";

export type TweakRow = typeof schema.tweaks.$inferSelect;
export type TweakView = Pick<TweakRow, "id" | "date" | "kind" | "title" | "lines" | "status"> & { createdAt: string; undo: boolean };

const view = (r: TweakRow): TweakView => ({ id: r.id, date: r.date, kind: r.kind, title: r.title, lines: r.lines, status: r.status,
  createdAt: r.createdAt.toISOString(), undo: r.status === "active" && canUndo(r.createdAt) });

/** Active gym-time and gym-swap tweaks from a date on. */
export const activeGymTweaks = cache(async (from: string): Promise<{ time: Record<string, 20 | 30>; swaps: Record<string, { from: string; to: string }[]> }> => {
  const rows = await db().select().from(schema.tweaks).where(and(eq(schema.tweaks.status, "active"), gte(schema.tweaks.date, from))).orderBy(schema.tweaks.id).catch(() => []);
  const time: Record<string, 20 | 30> = {}, swaps: Record<string, { from: string; to: string }[]> = {};
  for (const r of rows) {
    if (r.kind === "gym-time") time[r.date] = Number(r.payload.minutes) === 20 ? 20 : 30;
    if (r.kind === "gym-swap") (swaps[r.date] ??= []).push({ from: String(r.payload.from), to: String(r.payload.to) });
  }
  return { time, swaps };
});

export async function createGymTweak(kind: "gym-time" | "gym-swap" | "gym-week", date: string, title: string, lines: string[], payload: Record<string, unknown>): Promise<TweakView> {
  const [row] = await db().insert(schema.tweaks).values({ date, kind, title, lines, payload }).returning();
  return view(row);
}

/**
 * One "What changed" entry per week, however many taps it took: the change from the week as it was before the first
 * tap (within the undo window) to the week now. Earlier entries for that week are marked "merged"; if the taps cancel
 * out, nothing shows. Undo puts the week back to before the first tap.
 */
export async function recordWeekChange(week: string, today: string, data: SeasonData, prev: SavedWeek | null, next: SavedWeek | null): Promise<void> {
  const { buildWeek } = await import("@/lib/strength-plan");
  const since = new Date(Date.now() - UNDO_MS);
  const open = await db().select().from(schema.tweaks)
    .where(and(eq(schema.tweaks.kind, "gym-week"), eq(schema.tweaks.date, week), eq(schema.tweaks.status, "active"), gte(schema.tweaks.createdAt, since)))
    .orderBy(asc(schema.tweaks.id));
  const first = open[0];
  const before = first ? ((first.payload.before as SavedWeek | null) ?? null) : prev;
  const shape = (s: SavedWeek | null) => {
    const saved = { ...data.saved };
    if (s) saved[week] = s; else delete saved[week];
    return buildWeek(week, today, { ...data, saved }).days.filter((x) => x.date >= today && !x.done).map((x) => ({ date: x.date, title: x.title }));
  };
  const lines = strengthDiff(shape(before), shape(next));
  if (open.length) await db().update(schema.tweaks).set({ status: "merged", undoneAt: new Date() }).where(inArray(schema.tweaks.id, open.map((r) => r.id)));
  if (lines.length) {
    const label = new Date(`${week}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    await db().insert(schema.tweaks).values({ date: week, kind: "gym-week", title: `Strength week of ${label} changed`, lines, payload: { week, before, after: next } });
  }
}

/** Weeks with more than one open entry (from before entries were merged): merge them into one, once. */
async function mergeOpenWeeks(): Promise<void> {
  const since = new Date(Date.now() - UNDO_MS);
  const rows = await db().select({ id: schema.tweaks.id, date: schema.tweaks.date }).from(schema.tweaks)
    .where(and(eq(schema.tweaks.kind, "gym-week"), eq(schema.tweaks.status, "active"), gte(schema.tweaks.createdAt, since)));
  const weeks = [...new Set(rows.map((r) => r.date))].filter((w) => rows.filter((r) => r.date === w).length > 1);
  if (!weeks.length) return;
  const { loadSeasonData } = await import("@/lib/strength-plan");
  const { addDays, londonDate } = await import("@/lib/dates");
  const today = londonDate();
  for (const w of weeks) {
    const data = await loadSeasonData(w, addDays(w, 6), today);
    await recordWeekChange(w, today, data, null, data.saved[w] ?? null);
  }
}

/** Undo within 24 h. A gym-week tweak puts the week back as it was. */
export async function undoTweak(id: number): Promise<TweakView | null> {
  const [r] = await db().select().from(schema.tweaks).where(eq(schema.tweaks.id, id));
  if (!r || r.status !== "active" || !canUndo(r.createdAt)) return r ? view(r) : null;
  if (r.kind === "gym-week") {
    const { saveWeek } = await import("@/lib/strength-plan");
    await saveWeek(String(r.payload.week), (r.payload.before as never) ?? null);
  }
  const [row] = await db().update(schema.tweaks).set({ status: "undone", undoneAt: new Date() }).where(eq(schema.tweaks.id, id)).returning();
  return view(row);
}

/** Tweaks from the last 24 h (Today's "What changed" card) and the history (Settings), newest first. */
export async function recentTweaks(hours = 24): Promise<TweakView[]> {
  await mergeOpenWeeks().catch((e) => console.error("merge week tweaks", e));
  const rows = await db().select().from(schema.tweaks).where(and(gte(schema.tweaks.createdAt, new Date(Date.now() - hours * 3600_000)), ne(schema.tweaks.status, "merged"))).orderBy(desc(schema.tweaks.id)).catch(() => []);
  return rows.map(view);
}
export async function tweakHistory(limit = 30): Promise<TweakView[]> {
  const rows = await db().select().from(schema.tweaks).where(ne(schema.tweaks.status, "merged")).orderBy(desc(schema.tweaks.id)).limit(limit).catch(() => []);
  return rows.map(view);
}

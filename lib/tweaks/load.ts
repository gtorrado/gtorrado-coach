/**
 * v3 step 5: gym tweaks in the database. "Short on time" and exercise swaps change the strength plan; strength week
 * moves are recorded so they can be undone. Every tweak re-syncs the "2027 London Strength Plan" calendar straight away.
 * Undo for 24 h; the history stays. Runs are never tweaked here: Runna holds the pen on the running plan.
 */
import { cache } from "react";
import { and, desc, eq, gte } from "drizzle-orm";
import { db, schema } from "@/db";
import { canUndo } from "./rules";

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
  const rows = await db().select().from(schema.tweaks).where(gte(schema.tweaks.createdAt, new Date(Date.now() - hours * 3600_000))).orderBy(desc(schema.tweaks.id)).catch(() => []);
  return rows.map(view);
}
export async function tweakHistory(limit = 30): Promise<TweakView[]> {
  const rows = await db().select().from(schema.tweaks).orderBy(desc(schema.tweaks.id)).limit(limit).catch(() => []);
  return rows.map(view);
}

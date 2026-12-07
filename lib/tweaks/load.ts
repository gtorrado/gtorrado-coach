/**
 * v3 step 5: tweaks in the database. Run tweaks overlay Runna's plan wherever the app reads it (Today, the week strip,
 * the strength planner, heads-ups, Running), gym tweaks change the strength plan, and every tweak re-syncs the
 * "2027 London Strength Plan" calendar straight away. Undo for 24 h; the history stays.
 */
import { cache } from "react";
import { and, desc, eq, gte, like } from "drizzle-orm";
import { db, schema } from "@/db";
import type { RunnaSegment } from "@/db/schema";
import { addDays, londonDate } from "@/lib/dates";
import { mondayOf } from "@/lib/weeks";
import { applyRunTweaks, canUndo, checkRunTweak, strengthDiff, type Check, type PlanRun, type RunTweak } from "./rules";

export type TweakRow = typeof schema.tweaks.$inferSelect;
export type TweakView = Pick<TweakRow, "id" | "date" | "kind" | "title" | "lines" | "warnings" | "runna" | "status" | "runnaDone"> & { createdAt: string; undo: boolean };

const view = (r: TweakRow): TweakView => ({ id: r.id, date: r.date, kind: r.kind, title: r.title, lines: r.lines, warnings: r.warnings, runna: r.runna, status: r.status, runnaDone: r.runnaDone,
  createdAt: r.createdAt.toISOString(), undo: r.status === "active" && canUndo(r.createdAt) });

/** Active run tweaks, oldest first (one read per request). */
export const activeRunTweaks = cache(async (): Promise<RunTweak[]> => {
  const rows = await db().select().from(schema.tweaks).where(and(eq(schema.tweaks.status, "active"), like(schema.tweaks.kind, "run-%"), gte(schema.tweaks.date, addDays(londonDate(), -21))))
    .orderBy(schema.tweaks.id).catch(() => []);
  return rows.map((r) => ({ kind: r.kind, ...r.payload }) as RunTweak);
});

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

/** Full Runna rows (Today, heads-ups, Running): distance, and an easy run's single line. */
export async function overlayRunna<T extends { date: string; title: string; kind: string; distanceKm: number | null; segments: RunnaSegment[] }>(rows: T[]): Promise<(T & { tweak?: string })[]> {
  const tw = await activeRunTweaks().catch(() => []);
  if (!tw.length) return rows;
  return applyRunTweaks(rows, tw, {
    km: (r) => r.distanceKm,
    setKm: (r, km) => ({ ...r, distanceKm: km, segments: r.kind === "easy" ? [{ label: `${km} km easy`, km, effort: "easy" }] : r.segments }),
    easy: (r) => ({ ...r, segments: [{ label: `${r.distanceKm ?? ""} km easy`.trim(), km: r.distanceKm ?? undefined, effort: "easy" }] }),
  });
}

/** Light rows with `km` (the strength planner, travel). */
export async function overlayRuns<T extends { date: string; title: string; kind: string; km: number | null }>(rows: T[], extra: RunTweak[] = []): Promise<(T & { tweak?: string })[]> {
  const tw = [...(await activeRunTweaks().catch(() => [])), ...extra];
  if (!tw.length) return rows;
  return applyRunTweaks(rows, tw, { km: (r) => r.km, setKm: (r, km) => ({ ...r, km }) });
}

/** The rule check, the consequence preview and how strength re-plans, before GT confirms. */
export async function previewRunTweak(t: RunTweak): Promise<Check> {
  const today = londonDate();
  const target = t.kind === "run-move" ? t.to : t.run.date;
  const from = addDays(mondayOf(t.run.date < target ? t.run.date : target), -3), to = addDays(mondayOf(t.run.date > target ? t.run.date : target), 9);
  const rows = await db().select({ date: schema.runnaSessions.date, title: schema.runnaSessions.title, kind: schema.runnaSessions.kind, km: schema.runnaSessions.distanceKm })
    .from(schema.runnaSessions).where(and(gte(schema.runnaSessions.date, from))).catch(() => []);
  const runs = await overlayRuns(rows.filter((r) => r.date <= to) as PlanRun[]);
  const check = checkRunTweak(runs, t, today);
  // Strength around it: the weeks it touches, planned with and without this tweak.
  const sp = await import("@/lib/strength-plan");
  const weeks = [...new Set([mondayOf(t.run.date), mondayOf(target)])].filter((w) => w >= mondayOf(today));
  for (const w of weeks) {
    const [a, b] = await Promise.all([sp.loadSeasonData(w, addDays(w, 6), today), sp.loadSeasonData(w, addDays(w, 6), today, [t])]);
    const days = (d: Awaited<typeof a>) => sp.buildWeek(w, today, d).days.filter((x) => x.date >= today && !x.done).map((x) => ({ date: x.date, title: x.title }));
    check.lines.push(...strengthDiff(days(a), days(b)));
  }
  return check;
}

async function insert(r: Omit<typeof schema.tweaks.$inferInsert, "id">): Promise<TweakView> {
  const [row] = await db().insert(schema.tweaks).values(r).returning();
  return view(row);
}

export async function createRunTweak(t: RunTweak): Promise<TweakView> {
  const c = await previewRunTweak(t);
  const { kind, ...payload } = t;
  return insert({ date: t.run.date, kind, title: c.title, lines: c.lines, warnings: c.warnings, runna: c.runna, payload });
}

export async function createGymTweak(kind: "gym-time" | "gym-swap" | "gym-week", date: string, title: string, lines: string[], payload: Record<string, unknown>): Promise<TweakView> {
  return insert({ date, kind, title, lines, warnings: [], runna: null, payload });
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

export async function setRunnaDone(id: number, done: boolean) {
  await db().update(schema.tweaks).set({ runnaDone: done }).where(eq(schema.tweaks.id, id));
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

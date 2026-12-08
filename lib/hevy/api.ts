/**
 * H1: read-only Hevy API client (https://api.hevyapp.com/docs). Needs HEVY_API_KEY in the environment; without it
 * every function returns nothing and the app keeps reading Hevy's sets from the Garmin description (hevy2garmin).
 * Never writes to Hevy.
 */
import { after } from "next/server";
import { desc, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { londonDate } from "../dates";
import { getSetting, setSetting } from "../settings";

// HEVY_API_BASE lets local dev point at a fake Hevy (scripts/dev-slow.mjs); unset in production.
const BASE = process.env.HEVY_API_BASE?.trim() || "https://api.hevyapp.com/v1";
export const hevyKey = () => process.env.HEVY_API_KEY?.trim() || null;

export type HevySet = { index: number; type: string; weight_kg: number | null; reps: number | null; duration_seconds: number | null; distance_meters: number | null; rpe: number | null };
export type HevyExercise = { index: number; title: string; exercise_template_id: string; superset_id: number | null; notes?: string | null; sets: HevySet[] };
export type HevyWorkout = { id: string; title: string; start_time: string; end_time: string; exercises: HevyExercise[] };
export type HevyTemplate = { id: string; title: string; type?: string; is_custom?: boolean };

async function get<T>(path: string): Promise<T | null> {
  const key = hevyKey();
  if (!key) return null;
  const r = await fetch(`${BASE}${path}`, { headers: { "api-key": key, accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8000) }).catch(() => null);
  return r?.ok ? ((await r.json().catch(() => null)) as T | null) : null;
}

/** "60 kg × 10", "10 reps", "45s"; warm-up sets marked W. Same shape as the Garmin-description sets. */
export function setText(s: HevySet): string {
  const w = s.type === "warmup" ? "W " : "";
  if (s.weight_kg && s.reps != null) return `${w}${+s.weight_kg.toFixed(2)} kg × ${s.reps}`;
  if (s.reps != null) return `${w}${s.reps}`;
  if (s.duration_seconds) return `${w}${s.duration_seconds}s`;
  if (s.distance_meters) return `${w}${s.distance_meters} m`;
  return `${w}1 set`;
}

/** A Hevy workout as the app's logged exercises, in Hevy's order. */
export const loggedFrom = (w: HevyWorkout) =>
  [...w.exercises].sort((a, b) => a.index - b.index).map((e) => ({ name: e.title, sets: e.sets.map(setText), superset: e.superset_id }));

/** Pull the latest workouts into hevy_workouts. Cheap: the API pages 10 at a time, 2 pages covers two weeks. */
export async function syncHevy(pages = 2): Promise<{ synced: number } | null> {
  if (!hevyKey()) return null;
  let synced = 0;
  for (let page = 1; page <= pages; page++) {
    const r = await get<{ workouts: HevyWorkout[]; page_count: number }>(`/workouts?page=${page}&pageSize=10`);
    if (!r?.workouts?.length) break;
    for (const w of r.workouts) {
      const row = { id: w.id, date: londonDate(new Date(w.start_time)), title: w.title, startTime: new Date(w.start_time), data: w as unknown as Record<string, unknown> };
      await db().insert(schema.hevyWorkouts).values(row).onConflictDoUpdate({ target: schema.hevyWorkouts.id, set: { ...row, syncedAt: sql`now()` } });
      synced++;
    }
    if (page >= r.page_count) break;
  }
  await setSetting("hevy_last_sync", new Date().toISOString());
  return { synced };
}

/** Stale-while-revalidate for page loads: sync if the last one is older than `minutes`, never waiting more than ~3 s. */
export async function syncHevyIfStale(minutes = 30): Promise<void> {
  if (!hevyKey()) return;
  const last = await getSetting("hevy_last_sync").catch(() => null);
  if (last && Date.now() - Date.parse(last) < minutes * 6e4) return;
  await Promise.race([syncHevy(1).catch(() => null), new Promise((r) => setTimeout(r, 3000))]);
}

let inFlight: Promise<void> | null = null;

/** For page loads: run syncHevyIfStale after the response is sent, so a tab never waits on Hevy (the next visit
 *  shows new workouts). One sync per instance at a time, however many loaders ask. Outside a request (scripts,
 *  tests) `after` throws, so it falls back to the blocking version. */
export async function syncHevySoon(minutes = 30): Promise<void> {
  if (!hevyKey() || inFlight) return;
  const run = () => (inFlight ??= syncHevyIfStale(minutes).catch(() => {}).finally(() => { inFlight = null; }));
  try {
    after(run);
  } catch {
    await run();
  }
}

/** The Hevy workouts on these dates, newest first per date. */
export async function hevyWorkoutsOn(dates: string[]): Promise<Record<string, HevyWorkout & { rowId: string }>> {
  if (!hevyKey() || !dates.length) return {};
  const rows = await db().select().from(schema.hevyWorkouts).where(inArray(schema.hevyWorkouts.date, dates)).orderBy(desc(schema.hevyWorkouts.startTime)).catch(() => []);
  const out: Record<string, HevyWorkout & { rowId: string }> = {};
  for (const r of rows) if (!out[r.date]) out[r.date] = { ...(r.data as unknown as HevyWorkout), rowId: r.id };
  return out;
}

/** Hevy's exercise library plus GT's custom exercises, cached for a week (for the mapping pickers). */
export async function hevyTemplates(): Promise<HevyTemplate[]> {
  if (!hevyKey()) return [];
  const cached = await getSetting("hevy_templates").catch(() => null);
  if (cached) {
    const c = JSON.parse(cached) as { at: string; list: HevyTemplate[] };
    if (Date.now() - Date.parse(c.at) < 7 * 864e5) return c.list;
  }
  const list: HevyTemplate[] = [];
  for (let page = 1; page <= 10; page++) {
    const r = await get<{ exercise_templates: HevyTemplate[]; page_count: number }>(`/exercise_templates?page=${page}&pageSize=100`);
    if (!r?.exercise_templates?.length) break;
    list.push(...r.exercise_templates.map((t) => ({ id: t.id, title: t.title, type: t.type, is_custom: t.is_custom })));
    if (page >= r.page_count) break;
  }
  if (list.length) await setSetting("hevy_templates", JSON.stringify({ at: new Date().toISOString(), list }));
  return list;
}

/** GT's mapping overrides, keyed by lower-case plan wording. */
export async function hevyOverrides(): Promise<Record<string, string>> {
  const rows = await db().select().from(schema.hevyExerciseMap).catch(() => []);
  return Object.fromEntries(rows.map((r) => [r.planName, r.hevyTitle]));
}

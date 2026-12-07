/** Read-only access to the garmin-claude worker's tables (schema "garmin"). */
import { decoupling } from "./run-coach";
import { sql } from "@/db";
import { effortOf, type WatchEffort } from "./effort";
export { effortOf, feelLabel, type WatchEffort } from "./effort";

export type DaySummary = {
  date: string;
  daily?: Record<string, number | null>;
  sleep?: Record<string, number | string | null>;
  hrv?: Record<string, number | string | null>;
  training_readiness?: Record<string, number | string | null>;
  training?: Record<string, number | string | null>;
  body?: Record<string, number | null>;
  _synced_at_utc?: string;
};

export type ActivitySummary = {
  id: number;
  name?: string;
  type?: string;
  start_local?: string;
  duration_min?: number;
  distance_km?: number;
  avg_pace?: string;
  avg_hr?: number;
  max_hr?: number;
  avg_cadence?: number;
  training_load?: number;
  aerobic_te?: number;
  te_label?: string;
  description?: string;
  sets?: number;
  /** Heart-rate drift against pace, first half to second, in % (steady runs only). */
  decoupling?: number | null;
  /** The effort GT rated on the watch after the run, 1-10. */
  rpe?: number | null;
  /** The watch's post-activity feel, 0 (very weak) to 100 (very strong). */
  feel?: number | null;
  /** The watch's workout steps (warm-up, each rep, rest, cool-down), when the run followed a structured workout. */
  steps?: WorkoutStep[] | null;
  [k: string]: unknown;
};

export type WorkoutStep = { km: number; pace: string; intensity: string };

type RawLap = { wktStepIndex?: number | null; intensityType?: string; distance?: number; duration?: number; movingDuration?: number };

/** Pure: Garmin's laps grouped into the workout steps the watch ran. Each lap carries the step it belongs to
 *  (wktStepIndex) and its type (WARMUP, ACTIVE, REST, RECOVERY, COOLDOWN), so a 2 km warm-up split into two
 *  1 km autolaps comes back as one warm-up step. Null when the run wasn't a structured workout. */
export function workoutSteps(lapDTOs: RawLap[] | null | undefined): WorkoutStep[] | null {
  if (!Array.isArray(lapDTOs) || !lapDTOs.some((l) => typeof l.wktStepIndex === "number")) return null;
  const out: (WorkoutStep & { m: number; s: number; idx: number })[] = [];
  for (const l of lapDTOs) {
    if (typeof l.wktStepIndex !== "number" || !l.distance || !l.duration) continue; // stray after-workout laps
    const last = out[out.length - 1];
    if (last && last.idx === l.wktStepIndex) { last.m += l.distance; last.s += l.duration; }
    else out.push({ idx: l.wktStepIndex, intensity: (l.intensityType ?? "").toLowerCase(), m: l.distance, s: l.duration, km: 0, pace: "" });
  }
  return out.map(({ m, s, intensity }) => {
    const per = Math.round(s / (m / 1000));
    return { km: Math.round(m / 10) / 100, pace: `${Math.floor(per / 60)}:${String(per % 60).padStart(2, "0")}`, intensity };
  });
}

/** Adds the watch's workout steps to runs, read from the stored Garmin laps in one query. */
export async function withSteps(acts: ActivitySummary[]): Promise<ActivitySummary[]> {
  const ids = acts.filter((a) => /running/.test(a.type ?? "")).map((a) => a.id);
  if (!ids.length) return acts;
  const s = sql();
  const rows = await s<{ id: number; laps: RawLap[] | null; splits: Parameters<typeof decoupling>[0]; extra: Record<string, unknown> | null }[]>`
    SELECT id, details->'_raw'->'splits'->'lapDTOs' AS laps, details->'laps' AS splits, details->'extra_metrics' AS extra
    FROM ${s(SCHEMA)}.activities WHERE id IN ${s(ids)}`.catch(() => []);
  // Also the run's heart-rate drift (from the 1 km laps) and the effort GT rated on the watch, for the coach's review.
  const by = new Map(rows.map((r) => [Number(r.id), { steps: workoutSteps(r.laps), decoupling: decoupling(r.splits), rpe: effortOf(r.extra).rpe, feel: effortOf(r.extra).feel }]));
  return acts.map((a) => { const x = by.get(a.id); return x ? { ...a, ...(x.steps ? { steps: x.steps } : {}), decoupling: x.decoupling, rpe: x.rpe, feel: x.feel } : a; });
}

const SCHEMA = process.env.GARMIN_SCHEMA ?? "garmin";

/** v3: the effort (RPE 1-10) and feel (0-100) GT rated on the watch after an activity, when rated. Never asked in the app. */
export async function watchEffort(ids: number[]): Promise<Map<number, WatchEffort>> {
  if (!ids.length) return new Map();
  const s = sql();
  const rows = await s<{ id: number; extra: Record<string, unknown> | null }[]>`
    SELECT id, details->'extra_metrics' AS extra FROM ${s(SCHEMA)}.activities WHERE id IN ${s(ids)}`.catch(() => []);
  return new Map(rows.map((r) => [Number(r.id), effortOf(r.extra)]));
}


export async function daySummaries(start: string, end: string): Promise<DaySummary[]> {
  const rows = await sql()<{ date: string; data: DaySummary; updated_at: string }[]>`
    SELECT date, data, updated_at FROM ${sql()(SCHEMA)}.daily_summary
    WHERE date BETWEEN ${start} AND ${end} ORDER BY date`;
  return rows.map((r) => ({ ...r.data, date: r.date, _synced_at_utc: r.updated_at }));
}

export async function activities(start: string, end: string, type?: string, limit = 100): Promise<ActivitySummary[]> {
  const s = sql();
  const rows = await s<{ summary: ActivitySummary }[]>`
    SELECT summary FROM ${s(SCHEMA)}.activities
    WHERE substr(start_local, 1, 10) BETWEEN ${start} AND ${end}
    ${type ? s`AND type ILIKE ${"%" + type + "%"}` : s``}
    ORDER BY start_local DESC LIMIT ${limit}`;
  return dedupeStrength(rows.map((r) => r.summary));
}

export async function activityDetails(id: number): Promise<{ summary: ActivitySummary; details: unknown } | null> {
  const s = sql();
  const rows = await s<{ summary: ActivitySummary; details: unknown }[]>`
    SELECT summary, details FROM ${s(SCHEMA)}.activities WHERE id = ${id}`;
  return rows[0] ?? null;
}

export async function lastSync(): Promise<{ lastSyncUtc: string | null; lastError: string | null }> {
  const s = sql();
  const rows = await s<{ key: string; value: string }[]>`
    SELECT key, value FROM ${s(SCHEMA)}.meta WHERE key IN ('last_sync_utc', 'last_sync_error')`;
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { lastSyncUtc: m.last_sync_utc ?? null, lastError: m.last_sync_error ?? null };
}

/**
 * The watch's own strength recording and the hevy2garmin upload can both exist for one session
 * (seen on 17 Nov 2026, 2 minutes apart). Keep the one with the Hevy description (it has the sets),
 * and copy the watch's HR onto it if it lacks any.
 */
export function dedupeStrength(list: ActivitySummary[]): ActivitySummary[] {
  const isStrength = (a: ActivitySummary) => (a.type ?? "").includes("strength");
  const t = (a: ActivitySummary) => Date.parse((a.start_local ?? "").replace(" ", "T"));
  const out: ActivitySummary[] = [];
  const dropped = new Set<ActivitySummary>();
  for (const a of list) {
    if (dropped.has(a) || !isStrength(a)) { if (!dropped.has(a)) out.push(a); continue; }
    const twin = list.find((b) => b !== a && !dropped.has(b) && isStrength(b) && Math.abs(t(a) - t(b)) <= 10 * 60_000);
    if (!twin) { out.push(a); continue; }
    const [keep, drop] = a.description?.includes("hevy2garmin") || (a.description && !twin.description) ? [a, twin] : [twin, a];
    dropped.add(drop);
    if (keep === a) out.push({ ...a, avg_hr: a.avg_hr ?? drop.avg_hr, max_hr: a.max_hr ?? drop.max_hr, merged_from: drop.id });
    // if keep is the twin, it will be pushed when the loop reaches it
    else { const i = list.indexOf(twin); list[i] = { ...twin, avg_hr: twin.avg_hr ?? a.avg_hr, max_hr: twin.max_hr ?? a.max_hr, merged_from: a.id }; }
  }
  return out;
}

/** Wake-up time (minutes after local midnight) per night, from Garmin's raw sleep record. Keyed by the date the night ended. */
export async function wakeTimes(start: string, end: string): Promise<{ date: string; wakeMin: number }[]> {
  const s = sql();
  const rows = await s<{ date: string; end_local: string | number | null }[]>`
    SELECT date, data->'dailySleepDTO'->>'sleepEndTimestampLocal' AS end_local
    FROM ${s(SCHEMA)}.daily_raw WHERE kind = 'sleep' AND date BETWEEN ${start} AND ${end} ORDER BY date`;
  return rows.flatMap((r) => {
    const ms = Number(r.end_local);
    if (!Number.isFinite(ms) || ms <= 0) return [];
    // A "local" timestamp: the wall-clock time encoded as if it were UTC.
    const d = new Date(ms);
    return [{ date: String(r.date).slice(0, 10), wakeMin: d.getUTCHours() * 60 + d.getUTCMinutes() }];
  });
}

/**
 * Shoe log, server side: GT's pairs and race-shoe picks (setting "shoes_v1"), the Garmin runs with the shoe each was
 * assigned (stated or inferred), Runna's plan for projections, and the super-shoe test rows.
 */
import { and, gte, inArray, lte } from "drizzle-orm";
import { cache } from "react";
import { db, schema, sql } from "@/db";
import { addDays } from "../dates";
import { getSetting, setSetting } from "../settings";
import { getRaces } from "../races";
import { EMPTY_RUN_CHECKIN, type RunCheckIn } from "../loops/run-checkin";
import { km as distKm, type Pt } from "../loops/backpack";
import {
  DEFAULT_PAIRS, LOG_DATE, TEST_SEED, assignShoes, pairStatus, runKind, shoeAlerts, testVerdict,
  type Assigned, type Pair, type PairStatus, type RunKind, type ShoeAlert, type SRun, type TestRow,
} from "./rotation";

const KEY = "shoes_v1";
const GARMIN = process.env.GARMIN_SCHEMA ?? "garmin";
const LONDON: Pt = { lat: 51.5074, lon: -0.1278 };
/** Runs are read from here: early enough for the New York trip and the first-easy-run-of-the-week rule. */
const FROM = "2026-11-01";

export type ShoeSettings = { pairs: Pair[]; raceShoes: Record<string, string> };

export async function shoeSettings(): Promise<ShoeSettings> {
  const raw = await getSetting(KEY).catch(() => null);
  const s = raw ? (JSON.parse(raw) as Partial<ShoeSettings>) : {};
  return { pairs: s.pairs?.length ? s.pairs : DEFAULT_PAIRS, raceShoes: s.raceShoes ?? {} };
}
export async function saveShoeSettings(p: Partial<ShoeSettings>) {
  const next = { ...(await shoeSettings()), ...p };
  await setSetting(KEY, JSON.stringify(next));
  return next;
}

/** A shoe name (Garmin gear, or an old check-in answer like "Endorphin Speed 5") to a pair id. */
export function matchPair(names: (string | null | undefined)[], pairs: Pair[]): string | null {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const n of names) {
    if (!n) continue;
    const id = pairs.find((p) => p.id === n);
    if (id) return id.id;
    const hit = [...pairs].sort((a, b) => a.bought.localeCompare(b.bought)).find((p) => [p.name, p.short].some((x) => norm(n).includes(norm(x)) || norm(x).includes(norm(n))));
    if (hit) return hit.id;
  }
  return null;
}

type GRow = { id: number; start_local: string; km: number | null; name: string | null; gear: string[] | null; slat: number | null; slon: number | null };

export type ShoeTag = { activityId: number; date: string; pair: string; short: string; assumed: boolean; why: string };
export type ShoeBook = {
  today: string;
  pairs: Pair[]; status: PairStatus[]; raceShoes: Record<string, string>;
  races: { name: string; short: string; date: string; distanceKm: number }[];
  /** The shoe on each Garmin run, by activity id. */
  tags: Record<number, ShoeTag>;
  /** Pairs GT can pick in a review (not retired). */
  options: { id: string; short: string }[];
  alerts: ShoeAlert[];
  test: TestRow[]; verdict: string[];
};

export const shoeBook = cache(async (today: string): Promise<ShoeBook> => {
  const s = sql();
  const c = (k: string) => s.unsafe(`COALESCE((raw->>'${k}')::float, (details->'_raw'->'activity'->'summaryDTO'->>'${k}')::float)`);
  const [set, garmin, checks, runna, races] = await Promise.all([
    shoeSettings(),
    s<GRow[]>`SELECT id, start_local, (summary->>'distance_km')::float AS km, summary->>'name' AS name, details->'extra_metrics'->'gear' AS gear,
        ${c("startLatitude")} AS slat, ${c("startLongitude")} AS slon
      FROM ${s(GARMIN)}.activities WHERE type ILIKE '%running%' AND substr(start_local, 1, 10) BETWEEN ${FROM} AND ${today}`.catch(() => [] as GRow[]),
    db().select().from(schema.runCheckins).where(gte(schema.runCheckins.date, FROM)).catch(() => []),
    db().select({ date: schema.runnaSessions.date, kind: schema.runnaSessions.kind, title: schema.runnaSessions.title, distanceKm: schema.runnaSessions.distanceKm,
      segments: schema.runnaSessions.segments, completed: schema.runnaSessions.completed, garminActivityId: schema.runnaSessions.garminActivityId })
      .from(schema.runnaSessions).where(and(gte(schema.runnaSessions.date, FROM), lte(schema.runnaSessions.date, addDays(today, 200)))).catch(() => []),
    getRaces(addDays(today, -1)).catch(() => []),
  ]);
  const { pairs, raceShoes } = set;
  const plan = runna.filter((r) => !["stretch", "strength"].includes(r.kind));
  const pace = (r: (typeof plan)[number]) => ["tempo", "threshold", "race"].includes(r.kind) || r.segments.some((x) => x.effort === "steady" && Boolean(x.pace));
  const longOn = new Set(plan.filter((r) => r.kind === "long").map((r) => r.date));
  const raceOn = new Map(races.map((r) => [r.date, r.name]));
  const stated = new Map(checks.map((r) => [r.activityId, (r.data as Partial<RunCheckIn>).shoe ?? null]));
  const done: SRun[] = garmin.filter((g) => (g.km ?? 0) > 0.5).map((g) => {
    const date = g.start_local.slice(0, 10);
    const p = plan.find((x) => x.garminActivityId === Number(g.id)) ?? plan.find((x) => x.date === date);
    const kind = runKind(p?.kind, p?.title ?? g.name);
    const start = g.slat != null && g.slon != null && (g.slat !== 0 || g.slon !== 0) ? { lat: g.slat, lon: g.slon } : null;
    return { id: Number(g.id), date, km: g.km!, kind, travel: start ? distKm(start, LONDON) > 50 : false, pace: p ? pace(p) : kind === "tempo" || kind === "race",
      stated: matchPair([stated.get(Number(g.id)) ?? null, ...(Array.isArray(g.gear) ? g.gear : [])], pairs), longTomorrow: longOn.has(addDays(date, 1)),
      race: kind === "race" ? raceOn.get(date) ?? null : null };
  });
  const planned: SRun[] = plan.filter((r) => r.date > today && r.distanceKm).map((r, i) => {
    const kind = runKind(r.kind, r.title);
    return { id: -1 - i, date: r.date, km: r.distanceKm!, kind, travel: false, pace: pace(r), stated: null, longTomorrow: longOn.has(addDays(r.date, 1)), race: kind === "race" ? raceOn.get(r.date) ?? null : null };
  });
  const assigned = assignShoes(done, pairs, raceShoes);
  const status = pairStatus(pairs, done, planned, raceShoes, today);
  const short = new Map(pairs.map((p) => [p.id, p.short]));
  const tags: Record<number, ShoeTag> = {};
  for (const r of done) { const a = assigned.get(r.id); if (a) tags[r.id] = { activityId: r.id, date: r.date, pair: a.pair, short: short.get(a.pair) ?? a.pair, assumed: a.assumed, why: a.why }; }
  const tr = plan.find((r) => r.date === today && !r.completed);
  const test = await testRows(done, assigned, pairs).catch(() => TEST_SEED);
  return {
    today, pairs, status, raceShoes, races: races.map((r) => ({ name: r.name, short: r.short, date: r.date, distanceKm: r.distanceKm })), tags,
    options: status.filter((x) => x.state !== "retired").map((x) => ({ id: x.pair.id, short: x.pair.short })),
    alerts: shoeAlerts({ today, status, raceShoes, races, todayRun: tr ? { kind: runKind(tr.kind, tr.title), pace: pace(tr) } : null }),
    test, verdict: testVerdict(test, pairs),
  };
});

/**
 * The super-shoe test: GT's logged reference sessions, plus every tempo after the log date run in a super shoe
 * (final active kilometre's pace, heart rate and power; the run's ground contact time and watch effort).
 */
async function testRows(done: SRun[], a: Map<number, Assigned>, pairs: Pair[]): Promise<TestRow[]> {
  const sup = new Set(pairs.filter((p) => p.role === "super").map((p) => p.id));
  const ids = done.filter((r) => r.date > LOG_DATE && r.kind === "tempo" && sup.has(a.get(r.id)?.pair ?? "")).map((r) => r.id);
  if (!ids.length) return TEST_SEED;
  const s = sql();
  type Lap = { pace?: string; avg_hr?: number; avg_power_w?: number; intensity?: string; distance_km?: number };
  const rows = await s<{ id: number; start_local: string; laps: Lap[] | null; extra: Record<string, number> | null }[]>`
    SELECT id, start_local, details->'laps' AS laps, details->'extra_metrics' AS extra FROM ${s(GARMIN)}.activities WHERE id IN ${s(ids)}`;
  const auto = rows.flatMap((r) => {
    const last = (r.laps ?? []).filter((l) => l.intensity === "ACTIVE" && (l.distance_km ?? 0) >= 0.9).at(-1);
    if (!last?.pace) return [];
    const x = r.extra ?? {};
    return [{ date: r.start_local.slice(0, 10), pair: a.get(Number(r.id))!.pair, pace: last.pace.replace("/km", ""), hr: last.avg_hr ?? null, power: last.avg_power_w ?? null,
      gct: x.ground_contact_ms != null ? Math.round(x.ground_contact_ms) : null, effort: x.perceived_effort_rpe_1_10 ?? null }];
  });
  return [...TEST_SEED, ...auto].sort((x, y) => x.date.localeCompare(y.date));
}

/** GT's one-tap correction in a run review. Kept on the run's check-in row, like the backpack tag. */
export async function tagShoe(activityId: number, date: string, pair: string) {
  const [existing] = await db().select().from(schema.runCheckins).where(inArray(schema.runCheckins.activityId, [activityId])).catch(() => []);
  const c = { ...EMPTY_RUN_CHECKIN, ...((existing?.data as Partial<RunCheckIn> | undefined) ?? {}), shoe: pair };
  const v = { activityId, date: existing?.date ?? date, kind: existing?.kind ?? null, minutes: existing?.minutes ?? null, km: existing?.km ?? null, data: c as unknown as Record<string, unknown>, updatedAt: new Date() };
  await db().insert(schema.runCheckins).values(v).onConflictDoUpdate({ target: schema.runCheckins.activityId, set: v });
}

/** A new pair arrived: same model and limits as the one it replaces, km from zero. The old pair keeps going until it retires. */
export function newPair(old: Pair, bought: string, pairs: Pair[]): Pair {
  const n = pairs.filter((p) => p.id.startsWith(old.id.replace(/-\d+$/, ""))).length + 1;
  return { ...old, id: `${old.id.replace(/-\d+$/, "")}-${n}`, short: `${old.short.replace(/ #\d+$/, "")} #${n}`, bought, baseKm: 0, baseAsOf: addDays(bought, -1), ordered: null, retired: null, replaces: old.id };
}

export type { RunKind };

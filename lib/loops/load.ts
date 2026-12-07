/**
 * Phase 3, server side: GT's loop settings, run check-ins, body entries and the cards Today shows
 * (travel, meal checks, proposals from the readiness and weight rules). Nothing changes the plan without a tap:
 * every change is a proposal card.
 */
import { and, asc, desc, gte, inArray, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays } from "../dates";
import { getSetting, setSetting } from "../settings";
import { createProposal, proposalsByKeys, type ProposalView } from "../proposals";
import { RACES } from "../dates";
import type { Finding } from "../coach/engine";
import { EMPTY_RUN_CHECKIN, SHOES, shoeStatus, suggestShoe, type RunCheckIn, type ShoeStatus } from "./run-checkin";
import { tripsFrom, travelPlans, type CalEvent, type PlannedRun, type TravelPlan } from "./travel";
import { recoveryState, type RecoveryState } from "./recovery-week";
import type { TimingOverrides } from "./timing";
import { bodyTrend, carbProposal, weeklyPct, type BodyEntry } from "./body";
import { getDayPlan } from "../day-plan";
import { activities } from "../garmin";
import { sql } from "@/db";
import { homeFrom, isBackpackCommute, looksEasy, type Pt } from "./backpack";
import { adherence, dueChecks, mealWindows, plannedFrom, CHECK_SLOTS, type Answer, type CheckSlot } from "./meal-checks";


export type LoopSettings = {
  /** Mondays GT tagged as recovery weeks. */
  recoveryWeeks: string[];
  timing: TimingOverrides;
  mealChecks: "each-meal" | "recap" | "off";
  /** Shoe km already on each pair before the app started counting. */
  shoeStartKm: Record<string, number>;
};
const DEFAULTS: LoopSettings = { recoveryWeeks: [], timing: {}, mealChecks: "each-meal", shoeStartKm: {} };
const KEY = "loops";

export async function loopSettings(): Promise<LoopSettings> {
  const raw = await getSetting(KEY).catch(() => null);
  if (!raw) return DEFAULTS;
  try { return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<LoopSettings>) }; } catch { return DEFAULTS; }
}
export async function saveLoopSettings(p: Partial<LoopSettings>): Promise<LoopSettings> {
  const next = { ...(await loopSettings()), ...p };
  await setSetting(KEY, JSON.stringify(next));
  return next;
}

// ---------- C6 run check-ins ----------

export type RunCheckInRow = { activityId: number; date: string; kind: string | null; minutes: number | null; km: number | null; c: RunCheckIn };

export async function runCheckIns(from: string, to: string): Promise<RunCheckInRow[]> {
  const rows = await db().select().from(schema.runCheckins).where(and(gte(schema.runCheckins.date, from), lte(schema.runCheckins.date, to))).orderBy(asc(schema.runCheckins.date)).catch(() => []);
  return rows.map((r) => ({ activityId: r.activityId, date: r.date, kind: r.kind, minutes: r.minutes, km: r.km, c: { ...EMPTY_RUN_CHECKIN, ...(r.data as Partial<RunCheckIn>) } }));
}

export async function saveRunCheckIn(row: RunCheckInRow) {
  const v = { activityId: row.activityId, date: row.date, kind: row.kind, minutes: row.minutes, km: row.km, data: row.c as unknown as Record<string, unknown>, updatedAt: new Date() };
  await db().insert(schema.runCheckins).values(v).onConflictDoUpdate({ target: schema.runCheckins.activityId, set: v });
}

/**
 * Shoe mileage. v3: the shoe comes from the gear GT set on the run in Garmin Connect (matched to the rotation by
 * name, so "Novablast 6" or "ASICS Novablast 6" both count); an old check-in answer fills in runs without gear.
 */
export async function shoes(today: string): Promise<ShoeStatus[]> {
  const [rows, s, geared] = await Promise.all([
    db().select().from(schema.runCheckins).catch(() => []),
    loopSettings(),
    runGear(addDays(today, -400), today).catch(() => []),
  ]);
  const london = RACES.find((r) => r.name.includes("London"))?.date ?? "2027-04-25";
  const fromGear = new Set(geared.map((g) => g.id));
  const runs = [
    ...geared.flatMap((g) => { const shoe = matchShoe(g.gear); return shoe ? [{ shoe, km: g.km, date: g.date, racePace: g.racePace }] : []; }),
    ...rows.filter((r) => !fromGear.has(r.activityId)).flatMap((r) => {
      const c = r.data as Partial<RunCheckIn>;
      return c.shoe && r.km ? [{ shoe: c.shoe, km: r.km, date: r.date, racePace: ["tempo", "threshold", "race", "intervals"].includes(r.kind ?? "") }] : [];
    }),
  ];
  return shoeStatus(SHOES.map((x) => ({ ...x, startKm: s.shoeStartKm[x.name] ?? 0 })), runs, today, london);
}

/** The rotation shoe a Garmin gear name refers to. */
export function matchShoe(gear: string[]): string | null {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const g of gear) {
    const hit = SHOES.find((s) => norm(g).includes(norm(s.name)) || norm(s.name).includes(norm(g)));
    if (hit) return hit.name;
  }
  return null;
}

/** Runs with gear set in Garmin Connect (stored by the coach server since 7 Dec 2026). */
async function runGear(from: string, to: string): Promise<{ id: number; date: string; km: number; gear: string[]; racePace: boolean }[]> {
  const s = sql();
  const rows = await s<{ id: number; start_local: string; km: number | null; gear: string[] | null; name: string | null }[]>`
    SELECT id, start_local, (summary->>'distance_km')::float AS km, details->'extra_metrics'->'gear' AS gear, summary->>'name' AS name
    FROM ${s(GARMIN)}.activities
    WHERE type ILIKE '%running%' AND substr(start_local, 1, 10) BETWEEN ${from} AND ${to} AND details->'extra_metrics' ? 'gear'`;
  return rows.flatMap((r) => (Array.isArray(r.gear) && r.km ? [{ id: Number(r.id), date: r.start_local.slice(0, 10), km: r.km, gear: r.gear, racePace: /interval|tempo|threshold|race|repeat|over|pace/i.test(r.name ?? "") }] : []));
}

// ---------- N2 body entries ----------

export async function bodyEntries(today: string): Promise<BodyEntry[]> {
  const rows = await db().select().from(schema.bodyEntries).where(gte(schema.bodyEntries.date, addDays(today, -180))).orderBy(asc(schema.bodyEntries.date)).catch(() => []);
  return rows.map((r) => ({ date: r.date, weightKg: r.weightKg, muscleKg: r.muscleKg, fatPct: r.fatPct, source: r.source }));
}

export async function addBodyEntry(e: { date: string; source: "gym" | "inbody" | "manual"; weightKg: number | null; muscleKg?: number | null; fatPct?: number | null; waistCm?: number | null }) {
  await db().insert(schema.bodyEntries).values({ date: e.date, source: e.source, weightKg: e.weightKg, muscleKg: e.muscleKg ?? null, fatPct: e.fatPct ?? null, waistCm: e.waistCm ?? null });
}

// ---------- Today's loop cards ----------

export type LoopCards = {
  recovery: RecoveryState;
  travel: (TravelPlan & { proposal: ProposalView | null })[];
  proposals: ProposalView[];
  shoeNotes: string[];
};

const LONDON_DATE = "2027-04-25";
const mondayOf = (d: string) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return addDays(d, -((w + 6) % 7)); };

/**
 * Everything Phase 3 adds to Today. `found`: the coach engine's findings for today, whose swaps become proposal cards.
 */
export async function loopCards(today: string, found: Finding[], settings: LoopSettings, fuelFlags = 0): Promise<LoopCards> {
  const end = addDays(today, 14);
  const [events, runs, body, shoeList, askedTimes] = await Promise.all([
    db().select().from(schema.calendarEvents).where(and(lte(schema.calendarEvents.startDate, end), gte(schema.calendarEvents.endDate, today), inArray(schema.calendarEvents.calendar, ["travel", "primary"]))).catch(() => []),
    db().select({ date: schema.runnaSessions.date, title: schema.runnaSessions.title, kind: schema.runnaSessions.kind, km: schema.runnaSessions.distanceKm }).from(schema.runnaSessions)
      .where(and(gte(schema.runnaSessions.date, addDays(today, -9)), lte(schema.runnaSessions.date, addDays(end, 10))))
      .then((rs) => import("@/lib/tweaks/load").then((m) => m.overlayRuns(rs))).then((rs) => rs.filter((r) => r.date >= addDays(today, -2) && r.date <= addDays(end, 3))).catch(() => []),
    bodyEntries(today),
    shoes(today).catch(() => [] as ShoeStatus[]),
    getSetting("trip_times").then((r) => (r ? (JSON.parse(r) as Record<string, number>) : {})).catch(() => ({} as Record<string, number>)),
  ]);
  const cal: CalEvent[] = events.map((e) => ({ id: e.id, calendar: e.calendar, title: e.title, description: e.description, location: e.location, startDate: e.startDate, endDate: e.endDate, startAt: e.startAt?.toISOString() ?? null, allDay: e.allDay }));
  const trips = tripsFrom(cal).filter((t) => t.date >= today).map((t) => (t.departMin == null && askedTimes[t.key] != null ? { ...t, departMin: askedTimes[t.key] } : t));
  const plans = travelPlans(trips, runs as PlannedRun[]);

  // Clashes, readiness swaps and the weight rule become proposal cards (created once, then read back).
  const wanted: Parameters<typeof createProposal>[0][] = [];
  for (const p of plans) if (p.kind === "clash") {
    wanted.push({ type: "runna-change", date: p.trip.date, dedupeKey: `travel:${p.trip.key}:${p.trip.departMin}`, title: `${p.run.title} clashes with the ${p.trip.title} departure`,
      body: "Pick one. Accepting shows exactly what to change in Runna.", payload: { options: p.options, run: p.run.title } });
  }
  for (const f of found) if (f.action.kind === "swap-run" || f.action.kind === "swap-strength") {
    wanted.push({ type: f.action.kind, date: today, dedupeKey: `${today}:${f.id}`, title: `${f.action.from} → ${f.action.to}`,
      body: f.action.kind === "swap-run" ? "Recovery is off today. Accept to run it easy; then change it in Runna." : "Recovery is off. Accept to lighten the next strength session.",
      payload: { from: f.action.from, to: f.action.to, target: f.action.to, finding: f.id } });
  }
  const trend = bodyTrend(body, today);
  const cp = today < LONDON_DATE ? carbProposal(trend, weeklyPct(trend), fuelFlags) : null;
  if (cp) wanted.push({ type: "carbs", date: today, dedupeKey: `carbs:${cp.key}:${mondayOf(today)}`, title: cp.title, body: cp.body, payload: { delta: cp.delta, dayTypes: cp.dayTypes } });

  const made = await Promise.all(wanted.map((w) => createProposal(w).catch(() => null)));
  const proposals = made.filter((p): p is ProposalView => p !== null);
  const travelProposals = await proposalsByKeys(plans.filter((p) => p.kind === "clash").map((p) => `travel:${p.trip.key}:${p.trip.departMin}`));

  return {
    recovery: recoveryState(today, settings.recoveryWeeks, [...RACES.map((r) => ({ name: r.name, date: r.date })), ...runs.filter((r) => r.kind === "race").map((r) => ({ name: r.title, date: r.date }))]),
    travel: plans.filter((p) => p.trip.date <= addDays(today, 7)).map((p) => ({ ...p, proposal: p.kind === "clash" ? travelProposals.find((x) => x.dedupeKey === `travel:${p.trip.key}:${p.trip.departMin}`) ?? null : null })),
    proposals: proposals.filter((p) => p.type !== "runna-change" && (p.status === "pending" || p.date === today)),
    shoeNotes: shoeList.map((s) => s.note).filter((n): n is string => Boolean(n)),
  };
}

/** The latest run check-in from yesterday or today, for the readiness rules. */
export async function lastRunForRules(today: string) {
  const rows = await db().select().from(schema.runCheckins).where(gte(schema.runCheckins.date, addDays(today, -1))).orderBy(desc(schema.runCheckins.date)).limit(1).catch(() => []);
  const r = rows[0];
  if (!r) return null;
  const c = { ...EMPTY_RUN_CHECKIN, ...(r.data as Partial<RunCheckIn>) };
  return { title: (r.data as { title?: string }).title ?? "your last run", kind: r.kind ?? "easy", legs: c.legs, niggle: c.niggle, where: c.niggleWhere, changesGait: c.changesGait };
}

export async function setTripTime(key: string, min: number) {
  const cur = await getSetting("trip_times").then((r) => (r ? (JSON.parse(r) as Record<string, number>) : {})).catch(() => ({} as Record<string, number>));
  await setSetting("trip_times", JSON.stringify({ ...cur, [key]: min }));
}


// ---------- N1: today's meal checks ----------


const minOf = (d: Date) => { const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d); return Number(p[0].value) % 24 * 60 + Number(p[2].value); };

export async function mealCheckData(today: string, nowMin: number, mode: LoopSettings["mealChecks"]) {
  if (mode === "off") return { checks: [], recap: false, adherence: null };
  const [plan, logs] = await Promise.all([
    getDayPlan(today).catch(() => null),
    db().select().from(schema.mealLogs).where(gte(schema.mealLogs.date, addDays(today, -14))).catch(() => []),
  ]);
  if (!plan) return { checks: [], recap: false, adherence: null };
  const planned = plannedFrom(plan.rows);
  const todays = logs.filter((l) => l.date === today);
  const answered = [...new Set(todays.map((l) => l.slot).filter((s): s is CheckSlot => (CHECK_SLOTS as string[]).includes(s)))];
  const windows = mealWindows(logs.filter((l) => l.planStatus && (CHECK_SLOTS as string[]).includes(l.slot) && l.date !== today).map((l) => ({ slot: l.slot as CheckSlot, atMin: minOf(l.createdAt) })));
  const due = dueChecks({ nowMin, mode, windows, planned, answered });
  const a = adherence(todays.map((l) => ({ slot: l.slot, status: (l.planStatus as Answer | null) ?? (l.title ? "swapped" : null), proteinG: l.proteinG })));
  return {
    checks: due.checks.map((c) => ({ ...c, alternatives: planned.find((p) => p.slot === c.slot)?.alternatives ?? [] })),
    recap: due.recap,
    adherence: a.answered ? `${a.asPlanned}/${a.answered} as planned · protein ${a.proteinHits}/${a.proteinServings}` : null,
  };
}

// ---------- C6: the run waiting for a check-in ----------

export async function runToCheckIn(today: string, runnaKinds: Record<string, string>) {
  const runs = await activities(addDays(today, -1), today, "running").catch(() => []);
  const last = [...runs].sort((a, b) => (b.start_local ?? "").localeCompare(a.start_local ?? ""))[0];
  if (!last) return null;
  const date = (last.start_local ?? today).slice(0, 10);
  const [existing] = await db().select().from(schema.runCheckins).where(inArray(schema.runCheckins.activityId, [last.id])).catch(() => []);
  const c = existing ? { ...EMPTY_RUN_CHECKIN, ...(existing.data as Partial<RunCheckIn>) } : null;
  // Done and complete: nothing to ask. A check-in from yesterday only shows until it's answered.
  const prevShoe = await db().select().from(schema.runCheckins).where(lte(schema.runCheckins.date, addDays(date, -1))).orderBy(desc(schema.runCheckins.date)).limit(1)
    .then((r) => ((r[0]?.data as Partial<RunCheckIn> | undefined)?.shoe ?? null)).catch(() => null);
  const kind = runnaKinds[date] ?? null;
  return {
    run: { activityId: last.id, date, title: last.name ?? "Run", kind, minutes: last.duration_min ?? null, km: last.distance_km ?? null,
      suggestedShoe: suggestShoe(kind ?? "easy", prevShoe) },
    checkIn: c,
  };
}

/**
 * C7: what the run check-ins add to the run reviews (effort, backpack, fuel and gut), by Garmin activity id.
 * v3: nothing is asked, so effort comes from the watch (in the review itself) and the backpack is detected
 * from the route; an old check-in answer, or GT's one-tap tag in the review, still wins.
 */
export async function reviewCheckIns(from: string, to: string): Promise<Record<number, { rpe: number | null; backpack: boolean | null; fuelG: number | null; gut: number | null; backpackDetected?: boolean }>> {
  const [rows, detected] = await Promise.all([runCheckIns(from, to), detectBackpacks(from, to).catch(() => new Map<number, boolean>())]);
  const out: Record<number, { rpe: number | null; backpack: boolean | null; fuelG: number | null; gut: number | null; backpackDetected?: boolean }> = {};
  for (const [id, on] of detected) out[id] = { rpe: null, backpack: on || null, fuelG: null, gut: null, backpackDetected: on };
  for (const r of rows) out[r.activityId] = { rpe: r.c.rpe, backpack: r.c.backpack ?? out[r.activityId]?.backpack ?? null, fuelG: r.c.fuelG, gut: r.c.gut, backpackDetected: out[r.activityId]?.backpackDetected };
  return out;
}

const GARMIN = process.env.GARMIN_SCHEMA ?? "garmin";

/** v3: which runs from `from` to `to` look like backpack commutes (home is learned from the last 90 days of starts). */
export async function detectBackpacks(from: string, to: string): Promise<Map<number, boolean>> {
  const s = sql();
  // Coordinates sit at the top of the list-view record; the full record has them under summaryDTO.
  const c = (k: string) => s.unsafe(`COALESCE((raw->>'${k}')::float, (details->'_raw'->'activity'->'summaryDTO'->>'${k}')::float)`);
  const rows = await s<{ id: number; start_local: string | null; name: string | null; te: string | null; slat: number | null; slon: number | null; elat: number | null; elon: number | null }[]>`
    SELECT id, start_local, summary->>'name' AS name, summary->>'te_label' AS te,
      ${c("startLatitude")} AS slat, ${c("startLongitude")} AS slon, ${c("endLatitude")} AS elat, ${c("endLongitude")} AS elon
    FROM ${s(GARMIN)}.activities
    WHERE type ILIKE '%running%' AND substr(start_local, 1, 10) BETWEEN ${addDays(to, -90)} AND ${to}`;
  const pt = (lat: number | null, lon: number | null): Pt | null => (lat != null && lon != null && (lat !== 0 || lon !== 0) ? { lat, lon } : null);
  const home = homeFrom(rows.map((r) => pt(r.slat, r.slon)).filter((p): p is Pt => !!p));
  const out = new Map<number, boolean>();
  for (const r of rows) {
    const date = (r.start_local ?? "").slice(0, 10);
    if (date < from || date > to) continue;
    out.set(Number(r.id), isBackpackCommute({ id: Number(r.id), date, easy: looksEasy(r.name, r.te), start: pt(r.slat, r.slon), end: pt(r.elat, r.elon) }, home));
  }
  return out;
}

/** v3: GT's one-tap correction in a run review ("Backpack" / "No backpack"). Kept on the run's check-in row. */
export async function tagBackpack(activityId: number, date: string, on: boolean) {
  const [existing] = await db().select().from(schema.runCheckins).where(inArray(schema.runCheckins.activityId, [activityId])).catch(() => []);
  const c = { ...EMPTY_RUN_CHECKIN, ...((existing?.data as Partial<RunCheckIn> | undefined) ?? {}), backpack: on };
  await saveRunCheckIn({ activityId, date: existing?.date ?? date, kind: existing?.kind ?? null, minutes: existing?.minutes ?? null, km: existing?.km ?? null, c });
}

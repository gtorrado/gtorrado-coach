/**
 * Puts GT's strength week on their "2027 London Strength Plan" Google calendar:
 * - a planned session is an all-day event on its day, with the exercises and targets;
 * - once the session is logged (Hevy or the watch), the same event moves to the real start and end time.
 * The app remembers which event it made for each day, so re-planning the week moves, renames or removes them.
 */
import { addDays, londonDate } from "./dates";
import { syncCalendarsIfDue } from "./calendar-sync";
import { CALENDARS, env, TZ } from "./env";
import { activities, type ActivitySummary } from "./garmin";
import { canWriteCalendar, signInExpiredAt, deleteEvent, insertEvent, listCalendars, listEvents, patchEvent, type GEvent, type NewEvent } from "./google";
import { getSetting, releaseLease, setSetting, takeLease } from "./settings";
import { getSeason, getStrengthPlan, SNAPSHOT_KEY, type PlanDay, type TodayWorkout } from "./strength-plan";

// The events go on GT's "2027 London Strength Plan" calendar (GT's choice, 1 Dec 2026), replacing the plan's own
// sessions from 30 Nov 2026 on. Earlier events the app put on the main calendar are moved there.
export const OUT_NAME = process.env.CAL_STRENGTH_OUT ?? CALENDARS.strength;
const TAKEOVER_KEY = "strength_plan_takeover";
export const TAKEOVER_FROM = "2026-11-30";
export const NO_CALENDAR = `Create a calendar called "${OUT_NAME}" in Google Calendar`;
const MAP_KEY = "strength_gcal";
const STATUS_KEY = "strength_gcal_status";
const LOCK_KEY = "strength_gcal_lock";
const AGAIN_KEY = "strength_gcal_again";
const TAG = "strength";
const DONE_COLOUR = "2"; // Google's "Sage": a quiet green for sessions done

// cal: calendar id, "primary" when missing. done: the workout the event shows (doneKey), once it is a done event.
type Stored = Record<string, { id: string; sig: string; cal?: string; done?: string }>;
export type CalStatus = { at: string; ok: boolean; message?: string };

const day = (a: ActivitySummary) => (a.start_local ?? "").slice(0, 10);

/** "2026-12-01 18:05:12" plus minutes, as a London wall-clock time "2026-12-01T18:57:12". */
export function localPlus(startLocal: string, minutes: number): string {
  const t = Date.parse(`${startLocal.replace(" ", "T").slice(0, 19)}Z`) + Math.round(minutes * 60_000);
  return new Date(t).toISOString().slice(0, 19);
}

const hhmm = (local: string) => local.replace(" ", "T").slice(11, 16);

/** The sets lines from the Hevy description ("• Squat: 60kg × 8, ..."). */
function setLines(description: string | undefined): string[] {
  return (description ?? "").split("\n").map((l) => l.trim()).filter((l) => l.startsWith("•") && !/^•\s*warm ?up/i.test(l));
}

/** Pure: the workout a day's done event is built from (the first one that day), or none. */
function doneAct(done: ActivitySummary[], date: string): ActivitySummary | undefined {
  return done.find((a) => day(a) === date && a.start_local);
}

/**
 * Pure: what a done event depends on: the workout and how many sets it has. Hevy's sets often reach Garmin after
 * the watch's own recording, so a change here means the event needs rewriting.
 */
export function doneKey(done: ActivitySummary[], date: string): string | null {
  const a = doneAct(done, date);
  return a ? `${a.id}:${setLines(a.description).length}` : null;
}

/** Pure: the days, from the last two, whose workout the calendar doesn't show yet (or shows without its sets). */
export function behindDays(done: ActivitySummary[], stored: Stored, today: string): string[] {
  const from = addDays(today, -2);
  const days = [...new Set(done.map(day))].filter((d) => d >= from && d <= today).sort();
  return days.filter((d) => stored[d]?.done !== doneKey(done, d));
}

/** Pure: the event each day of the plan should have, or none. */
export function desiredEvents(days: PlanDay[], workouts: Record<string, TodayWorkout>, done: ActivitySummary[], appUrl: string): Record<string, NewEvent> {
  const link = `${appUrl}/strength`;
  const out: Record<string, NewEvent> = {};
  for (const d of days) {
    const act = doneAct(done, d.date);
    if (act) {
      const mins = Math.max(10, Math.round(act.duration_min ?? 45));
      const start = act.start_local!.replace(" ", "T").slice(0, 19);
      const sets = setLines(act.description);
      const stats = [`${mins} min`, act.avg_hr ? `average HR ${Math.round(act.avg_hr)}` : null].filter(Boolean).join(" · ");
      out[d.date] = {
        // Same icon as when planned (GT's choice): the green colour and real time show it's done.
        summary: `${d.mode === "home" || /^home/i.test(d.done ?? act.name ?? "") ? "🏠" : "🏋️"} ${d.done ?? act.name ?? "Strength"}`,
        description: [
          `Done: ${hhmm(act.start_local!)} to ${hhmm(localPlus(act.start_local!, mins))} · ${stats}`,
          ...(sets.length ? ["", ...sets] : []),
          "",
          `How did it go? Add your check-in in Claudio PT: ${link}`,
        ].join("\n"),
        colorId: DONE_COLOUR,
        start: { dateTime: start, timeZone: TZ },
        end: { dateTime: localPlus(act.start_local!, mins), timeZone: TZ },
        extendedProperties: { private: { claudio: TAG, state: "done" } },
      };
      continue;
    }
    if (!d.session || d.done || d.mode === "off") continue;
    const w = workouts[d.date];
    const where = d.mode === "home" ? "Home" : "Gym";
    const icon = d.mode === "home" ? "🏠" : "🏋️";
    const lines = [
      `Planned by Claudio PT · ${where}${w?.minutes ? ` · about ${w.minutes} min` : ""}`,
      ...(d.why ? ["", d.why] : []),
      ...d.flags.map((f) => `${f}.`),
    ];
    if (w?.exercises.length) lines.push("", ...w.exercises.map((e) => `• ${e.name}: ${e.target}`));
    lines.push("", `Open in Claudio PT: ${link}`, "Once you log it in Hevy, this event moves to the time you trained.");
    out[d.date] = {
      summary: `${icon} ${d.title ?? "Strength"}`,
      description: lines.join("\n"),
      start: { date: d.date },
      end: { date: addDays(d.date, 1) },
      extendedProperties: { private: { claudio: TAG, state: "planned" } },
    };
  }
  return out;
}

/** A short fingerprint, so an event is only rewritten when something in it changed. */
export function signature(e: NewEvent): string {
  const s = JSON.stringify([e.summary, e.description, e.start, e.end, e.colorId ?? ""]);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const eventDay = (e: GEvent) => e.start.date ?? londonDate(new Date(e.start.dateTime!));

/**
 * Pure: one app event per day. Keeps the event the app remembers for that day (or the first one found),
 * and lists every other app event on that day for deletion. Only ever sees events tagged by the app.
 */
export function dedupe(events: GEvent[], stored: Stored, cal: string): { stored: Stored; extra: string[] } {
  const byDay = new Map<string, GEvent[]>();
  for (const e of events) if (e.status !== "cancelled") byDay.set(eventDay(e), [...(byDay.get(eventDay(e)) ?? []), e]);
  const out: Stored = { ...stored };
  const extra: string[] = [];
  for (const [d, evs] of byDay) {
    const mine = stored[d] && (stored[d].cal ?? "primary") === cal ? evs.find((e) => e.id === stored[d].id) : undefined;
    const keep = mine ?? evs[0];
    // Adopted events get an empty signature, so the sync rewrites them to what the plan says now.
    if (!mine) out[d] = { id: keep.id, sig: "", cal };
    extra.push(...evs.filter((e) => e !== keep).map((e) => e.id));
  }
  return { stored: out, extra };
}

type SyncResult = { created: number; updated: number; removed: number } | { skipped: string };

/**
 * Bring the calendar in line with the season, up to two weeks after London. Past days that were never done are left alone.
 * Only one sync runs at a time (page loads, the daily job and a week change can all start one): a sync asked for
 * while another runs makes that one go round again, so the latest change still lands.
 */
export async function syncStrengthCalendar(today = londonDate(), opts: { queue?: boolean } = {}): Promise<SyncResult> {
  if (!(await canWriteCalendar())) return { skipped: "Google Calendar not allowed yet: sign in again" };
  if (!(await takeLease(LOCK_KEY, 5 * 60_000))) {
    if (opts.queue !== false) await setSetting(AGAIN_KEY, "1");
    return { skipped: "Already updating your calendar: give it a minute" };
  }
  try {
    let r: SyncResult;
    let rounds = 0;
    do {
      await setSetting(AGAIN_KEY, "");
      r = await syncOnce(today);
      rounds++;
    } while (rounds < 3 && (await getSetting(AGAIN_KEY)) === "1");
    return r;
  } finally {
    await releaseLease(LOCK_KEY).catch(() => {});
  }
}

async function syncOnce(today: string): Promise<SyncResult> {
  let stored: Stored = {};
  const next: Stored = {}, gone = new Set<string>();
  try {
    const cal = (await listCalendars()).find((c) => c.summary.trim().toLowerCase() === OUT_NAME.toLowerCase())?.id;
    if (!cal) { await setStatus({ at: new Date().toISOString(), ok: false, message: NO_CALENDAR }); return { skipped: NO_CALENDAR }; }
    await takeOverPlanCalendar(cal);
    const recentFrom = addDays(today, -2);
    const [plan, season, found, raw] = await Promise.all([
      getStrengthPlan(today),
      getSeason(today),
      activities(addDays(today, -7), today, "strength", 30),
      getSetting(MAP_KEY),
    ]);
    stored = raw ? JSON.parse(raw) : {};
    const acts = found.slice().sort((a, b) => (a.start_local ?? "").localeCompare(b.start_local ?? ""));
    // On a Monday or Tuesday, a session from the weekend that reached Garmin late still gets its done event.
    const lastWeek = season.weeks[0]?.days[0]?.date > recentFrom
      ? (await getSeason(addDays(season.weeks[0].days[0].date, -1))).weeks[0]?.days
          .filter((d) => d.date >= recentFrom && d.date < season.weeks[0].days[0].date && doneKey(acts, d.date)) ?? []
      : [];
    const days = [...lastWeek, ...season.weeks.flatMap((w) => w.days)];
    let removed = 0;
    if (days.length) {
      const from = `${days[0].date}T00:00:00Z`, to = `${addDays(days[days.length - 1].date, 2)}T00:00:00Z`;
      // Duplicates (two syncs at once used to each add their own): keep one app event per day, delete the rest.
      const d = dedupe(await listEvents(cal, from, to, { tag: TAG }), stored, cal);
      for (const id of d.extra) { await deleteEvent(cal, id); removed++; }
      stored = d.stored;
      // The app no longer writes to the main calendar: clear any app events left there.
      if (cal !== "primary") {
        for (const e of await listEvents("primary", `${addDays(days[0].date, -30)}T00:00:00Z`, to, { tag: TAG })) { await deleteEvent("primary", e.id); removed++; }
        for (const k of Object.keys(stored)) if ((stored[k].cal ?? "primary") === "primary") delete stored[k];
      }
    }
    const want = desiredEvents(days, plan.workouts, acts, env("APP_URL"));
    let created = 0, updated = 0;
    // One day Google refuses must not stop every other day (a 400 on Monday kept the whole week stale on 7 Dec).
    let firstError: unknown = null;
    for (const d of days) try {
      let have: Stored[string] | undefined = stored[d.date];
      const e = want[d.date];
      // Made on another calendar (the main one, before the strength calendar existed): remove it there, recreate here.
      if (have && (have.cal ?? "primary") !== cal) {
        if (d.date >= today || e) { await deleteEvent(have.cal ?? "primary", have.id); have = undefined; if (!e) { gone.add(d.date); removed++; continue; } }
        else { next[d.date] = have; continue; }
      }
      if (e) {
        const sig = signature(e);
        const done = doneKey(acts, d.date) ?? undefined;
        if (have?.sig === sig) { next[d.date] = { ...have, done }; continue; }
        // Planned (all-day) to done (timed) is a patch of the same event; recreate it if GT deleted it in Google.
        const g = have ? await patchEvent(cal, have.id, e) : null;
        if (g) { updated++; next[d.date] = { id: g.id, sig, cal, done }; continue; }
        const n = await insertEvent(cal, e);
        created++;
        next[d.date] = { id: n.id, sig, cal, done };
      } else if (have) {
        if (d.date < today) { next[d.date] = have; continue; } // missed: keep it as a record
        await deleteEvent(cal, have.id);
        gone.add(d.date);
        removed++;
      }
    } catch (e) {
      firstError ??= e;
      if (stored[d.date] && !next[d.date] && !gone.has(d.date)) next[d.date] = stored[d.date];
    }
    if (firstError) throw firstError;
    // Last weeks' entries leave the store: their events stay in the calendar as they are.
    await setSetting(MAP_KEY, JSON.stringify(next));
    await setStatus({ at: new Date().toISOString(), ok: true });
    return { created, updated, removed };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    // Keep what was already written, so the next run updates those events instead of adding them twice.
    const keep: Stored = { ...stored, ...next };
    for (const d of gone) delete keep[d];
    await setSetting(MAP_KEY, JSON.stringify(keep)).catch(() => {});
    await setStatus({ at: new Date().toISOString(), ok: false, message: (/403|insufficient/i.test(m) ? "Sign in again to allow calendar events. " : "") + m.slice(0, 300) }).catch(() => {});
    throw e;
  }
}

async function setStatus(s: CalStatus) {
  await setSetting(STATUS_KEY, JSON.stringify(s));
}

export async function calendarStatus(): Promise<{ allowed: boolean; last: CalStatus | null }> {
  const [allowed, raw] = await Promise.all([canWriteCalendar().catch(() => false), getSetting(STATUS_KEY).catch(() => null)]);
  let last: CalStatus | null = null;
  try { last = raw ? JSON.parse(raw) : null; } catch { /* ignore */ }
  return { allowed, last };
}

/** Run at most every 10 minutes from page loads, so a session logged in Hevy shows up when GT opens the app. */
export async function syncStrengthCalendarIfDue(): Promise<void> {
  // Runna moves (stretch sessions included) reach the app through Google Calendar: re-read it every 30 minutes.
  await syncCalendarsIfDue().catch((e) => console.error("calendar sync", e));
  const { allowed, last } = await calendarStatus();
  if (!allowed || (last && Date.now() - Date.parse(last.at) < 10 * 60_000)) return;
  // A page load changes nothing in the plan: if a sync is already running, that one is enough.
  await syncStrengthCalendar(undefined, { queue: false }).catch((e) => console.error("strength calendar", e));
}

/**
 * Run by the server's 15-minute tick: as soon as a strength workout reaches Garmin (or its Hevy sets do),
 * its calendar event moves to the real time with the details. Costs one small query when nothing is new.
 */
export async function syncStrengthCalendarIfBehind(today = londonDate()): Promise<{ behind: string[]; result?: SyncResult | { error: string } }> {
  if (!(await canWriteCalendar())) return { behind: [] };
  const [acts, raw] = await Promise.all([activities(addDays(today, -2), today, "strength", 10), getSetting(MAP_KEY)]);
  let stored: Stored = {};
  try { stored = raw ? JSON.parse(raw) : {}; } catch { /* ignore */ }
  const behind = behindDays(acts.slice().sort((a, b) => (a.start_local ?? "").localeCompare(b.start_local ?? "")), stored, today);
  if (!behind.length) return { behind };
  const result = await syncStrengthCalendar(today).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
  return { behind, result };
}

/**
 * Pure: the workouts the calendar should show by now but doesn't: logged more than an hour ago (end of the session,
 * London wall-clock) and still behind. The safety net on Today, so a calendar failure can't go unnoticed.
 */
export function overdueDays(done: ActivitySummary[], stored: Stored, today: string, nowLocal: string): { date: string; name: string }[] {
  return behindDays(done, stored, today).flatMap((d) => {
    const a = doneAct(done, d)!;
    const end = localPlus(a.start_local!, (a.duration_min ?? 45) + 60);
    return end <= nowLocal ? [{ date: d, name: a.name ?? "Strength" }] : [];
  });
}

/** Today's heads-up when a done session still isn't on the calendar an hour later, with the reason. */
export async function calendarAlert(today = londonDate()): Promise<import("./headsup/rules").HeadsUp | null> {
  const [allowed, acts, raw, status, expired] = await Promise.all([
    canWriteCalendar(), activities(addDays(today, -2), today, "strength", 10), getSetting(MAP_KEY), calendarStatus(), signInExpiredAt(),
  ]);
  // Google ends the sign-in (every 7 days while the Google app is in Testing): nothing reaches or leaves the calendars.
  if (expired) return {
    id: "google-reconnect", area: "strength", priority: 0,
    title: "Reconnect Google: your calendars stopped updating",
    why: [
      "Google ended the app's sign-in, so your strength sessions can't move to the time you trained and Runna changes don't come in.",
      "Tap Reconnect Google, pick your account and allow everything. It takes 20 seconds; the calendar catches up straight after.",
    ],
    action: { label: "Reconnect Google", href: "/api/auth/login" },
  };
  if (!allowed) return null;
  let stored: Stored = {};
  try { stored = raw ? JSON.parse(raw) : {}; } catch { /* ignore */ }
  const nowLocal = new Date().toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T");
  const late = overdueDays(acts.slice().sort((a, b) => (a.start_local ?? "").localeCompare(b.start_local ?? "")), stored, today, nowLocal);
  if (!late.length) return null;
  const err = status.last && !status.last.ok ? status.last.message : null;
  const dow = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  return {
    id: "calendar-behind", area: "strength", priority: 0,
    title: `Your calendar doesn't show ${late.map((x) => `${x.name} (${dow(x.date)})`).join(" and ")} yet`,
    why: [
      err ? `Google Calendar said: ${err}` : "The app checks every 15 minutes and hasn't managed to update it.",
      "Tap Retry: it tries straight away. If it still fails, send Claude a screenshot of this card.",
    ],
    action: { label: "Retry", href: "/settings#strength-calendar" },
  };
}

/**
 * Once: the plan's own sessions from TAKEOVER_FROM on are replaced by the app's. Before deleting them, every plan
 * session (past ones too) is saved in the app, because their descriptions hold the session contents week by week.
 */
async function takeOverPlanCalendar(cal: string) {
  if (OUT_NAME !== CALENDARS.strength || (await getSetting(TAKEOVER_KEY))) return;
  const evs = await listEvents(cal, "2026-09-01T00:00:00Z", "2027-06-30T23:59:59Z");
  const originals = evs.filter((e) => e.status !== "cancelled" && !e.extendedProperties?.private?.claudio && (e.start.date || e.start.dateTime));
  const day = (t: { date?: string; dateTime?: string }) => t.date ?? londonDate(new Date(t.dateTime!));
  await setSetting(SNAPSHOT_KEY, JSON.stringify(originals.map((e) => ({ date: day(e.start), title: e.summary ?? "", description: e.description ?? null }))));
  for (const e of originals) if (day(e.start) >= TAKEOVER_FROM) await deleteEvent(cal, e.id);
  await setSetting(TAKEOVER_KEY, new Date().toISOString());
}

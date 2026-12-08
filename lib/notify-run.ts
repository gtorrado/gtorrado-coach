/**
 * v3 step 2: the 15-minute tick (called by the coach server) and the daily fallback. Sends at most the
 * briefing and one decision push a day (pain and race excepted), and logs every push in push_log.
 */
import { and, eq, gte, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, londonDate } from "./dates";
import { wakeTimes } from "./garmin";
import { getSetting, setSetting } from "./settings";
import { pushAll } from "./push";
import { briefingDue, briefingPush, decisionPush, decisionToPush, usualWake } from "./notify";

export const BRIEFING_PUSH_KEY = "briefing_push";
export const briefingPushOn = async () => (await getSetting(BRIEFING_PUSH_KEY).catch(() => null)) !== "off";

export function londonNowMin(d = new Date()): number {
  const [h, m] = d.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hour12: false }).split(":").map(Number);
  return (h % 24) * 60 + m;
}

async function logPush(row: { date: string; kind: "briefing" | "decision"; ref: string | null; title: string; body: string; url: string; urgent: boolean; sent: number }) {
  await db().insert(schema.pushLog).values(row);
}

export async function pushesOn(date: string) {
  return db().select().from(schema.pushLog).where(eq(schema.pushLog.date, date)).catch(() => [] as (typeof schema.pushLog.$inferSelect)[]);
}

/** One tick. `fallback`: the daily Vercel cron, which only sends the briefing when the server's ticks stopped. */
export async function tick(opts: { fallback?: boolean } = {}) {
  const date = londonDate(), nowMin = londonNowMin();
  if (opts.fallback) {
    const last = await getSetting("last_tick_at").catch(() => null);
    if (last && Date.now() - Date.parse(last) < 60 * 60e3) return { skipped: "server ticks are running" };
  } else {
    await setSetting("last_tick_at", new Date().toISOString());
  }
  const sentToday = await pushesOn(date);
  const out: Record<string, unknown> = { date, nowMin };

  // 1. The morning briefing.
  if (!sentToday.some((p) => p.kind === "briefing")) {
    const [wakes, loops, on] = await Promise.all([
      wakeTimes(addDays(date, -15), date).catch(() => []),
      getSetting("loops").then((r) => (r ? JSON.parse(r) as { timing?: { weekdayWake?: number | null; weekendWake?: number | null } } : {})).catch(() => ({} as { timing?: { weekdayWake?: number | null; weekendWake?: number | null } })),
      briefingPushOn(),
    ]);
    const woke = wakes.find((w) => w.date === date)?.wakeMin ?? null;
    const due = briefingDue({ nowMin, wokeMin: woke, usualMin: usualWake(date, wakes, loops.timing ?? {}), alreadySent: false, on });
    out.briefing = { due, woke, on };
    if (due) {
      // Fresh numbers at wake time: rebuild the briefing, then push its short form.
      const { makeBriefing } = await import("./briefing");
      await makeBriefing();
      const [b] = await db().select().from(schema.briefings).where(eq(schema.briefings.date, date));
      if (b) {
        const p = briefingPush(b.text);
        const sent = await pushAll({ ...p, url: "/" });
        await logPush({ date, kind: "briefing", ref: null, ...p, url: "/", urgent: false, sent });
        out.briefing = { ...(out.briefing as object), sent };
      }
    }
  }
  if (opts.fallback) return out;

  // 1b. A strength workout that just reached Garmin: move its calendar event to the real time, with the sets.
  out.calendar = await import("./strength-calendar").then((m) => m.syncStrengthCalendarIfBehind(date))
    .catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));

  // 2. Decision cards. The rules that make them run when Today loads; between 06:00 and 21:30 the tick runs them too,
  //    so a card can reach GT before the app is opened.
  if (nowMin >= 360 && nowMin < 1290) {
    const { getToday } = await import("./today");
    const { loopCards } = await import("./loops/load");
    const t = await getToday(date).catch(() => null);
    if (t) await loopCards(date, t.findings, t.loops).catch(() => null);
  }
  const pending = await db().select().from(schema.proposals)
    .where(and(eq(schema.proposals.status, "pending"), gte(schema.proposals.createdAt, new Date(Date.now() - 36 * 3600e3)))).catch(() => []);
  const pushedRefs = pending.length
    ? await db().select({ ref: schema.pushLog.ref }).from(schema.pushLog).where(and(eq(schema.pushLog.kind, "decision"), inArray(schema.pushLog.ref, pending.map((p) => String(p.id))))).catch(() => [])
    : [];
  const pick = decisionToPush({
    nowMin, alreadyPushed: new Set(pushedRefs.map((r) => r.ref ?? "")),
    nonUrgentSentToday: sentToday.filter((p) => p.kind === "decision" && !p.urgent).length,
    pending: pending.map((p) => ({ id: p.id, type: p.type, createdAt: p.createdAt.toISOString() })),
  });
  if (pick) {
    const p = pending.find((x) => x.id === pick.id)!;
    const msg = decisionPush(p);
    const sent = await pushAll(msg);
    await logPush({ date, kind: "decision", ref: String(p.id), ...msg, urgent: pick.urgent, sent });
    out.decision = { id: p.id, sent };
  }
  return out;
}

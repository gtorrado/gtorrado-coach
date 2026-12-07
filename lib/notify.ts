/**
 * v3 step 2: pushes only when needed. Pure rules here; lib/notify-run.ts does the sending.
 *
 * - The morning briefing: one push a day, at GT's wake time (today's sleep end from the watch, else the usual
 *   wake time + 90 min when the watch hasn't synced). Own on/off switch; Today shows the same either way.
 * - Decision pushes: only for a card GT has to choose on (a readiness swap, a calendar/travel clash, a niggle
 *   follow-up, race-week logistics). At most one a day, unless it's about pain or a race. Never at night.
 * - Nothing else pushes: no wind-down, meal, supplement, recall, weight or weekly check-in pushes.
 */

/** Proposal types that are worth a push, and whether they're urgent (outside the daily cap). */
const PUSHABLE: Record<string, { urgent: boolean; why: string }> = {
  "swap-run": { urgent: false, why: "readiness" },
  "swap-strength": { urgent: false, why: "readiness" },
  "runna-change": { urgent: false, why: "clash" },
  niggle: { urgent: true, why: "pain" },
  pain: { urgent: true, why: "pain" },
  "race-week": { urgent: true, why: "race" },
};

export const pushableType = (type: string) => PUSHABLE[type] ?? null;

export const isWeekend = (date: string) => { const d = new Date(`${date}T12:00:00Z`).getUTCDay(); return d === 0 || d === 6; };

/** GT's usual wake time for a date: the override if set, else the median of the last 14 nights of that kind. */
export function usualWake(date: string, wakes: { date: string; wakeMin: number }[], overrides: { weekdayWake?: number | null; weekendWake?: number | null } = {}): number | null {
  const weekend = isWeekend(date);
  const o = weekend ? overrides.weekendWake : overrides.weekdayWake;
  if (o != null) return o;
  const xs = wakes.filter((w) => w.date < date && w.date >= shift(date, -14) && w.wakeMin >= 240 && w.wakeMin <= 720 && isWeekend(w.date) === weekend).map((w) => w.wakeMin).sort((a, b) => a - b);
  if (!xs.length) return null;
  return xs[Math.floor(xs.length / 2)];
}

const shift = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/**
 * Is the briefing push due now? `wokeMin`: today's sleep end from the watch (null until it syncs).
 * Sent 10 min after waking; if the watch hasn't synced, 90 min after the usual wake; 07:30 if there's no history.
 * Never before 04:30, and not after noon (a briefing at lunch is noise: Today has it).
 */
export function briefingDue(x: { nowMin: number; wokeMin: number | null; usualMin: number | null; alreadySent: boolean; on: boolean }): boolean {
  if (!x.on || x.alreadySent || x.nowMin < 270 || x.nowMin >= 720) return false;
  if (x.wokeMin !== null && x.wokeMin >= 240 && x.nowMin >= x.wokeMin + 10) return true;
  return x.nowMin >= (x.usualMin ?? 360) + 90;
}

/** The briefing as a push: the day's call and the sessions line, at most two lines and ~170 characters. */
export function briefingPush(text: string): { title: string; body: string } {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const pick = [lines[0], lines.find((l) => /^(Today|Rest day)/.test(l))].filter((l): l is string => !!l);
  let body = pick.join("\n");
  if (body.length > 170) body = `${body.slice(0, 167).replace(/\s+\S*$/, "")}…`;
  return { title: "Claudio", body: body || "Your plan for today is ready." };
}

/**
 * Which pending decision to push now, if any. Quiet hours 21:30-07:00 except urgent; at most one non-urgent
 * decision push a day; urgent ones (pain, race) always go. Oldest first; each card pushes once.
 */
export function decisionToPush(x: {
  nowMin: number;
  pending: { id: number; type: string; createdAt: string }[];
  alreadyPushed: Set<string>;
  nonUrgentSentToday: number;
}): { id: number; urgent: boolean } | null {
  const cands = x.pending
    .filter((p) => !x.alreadyPushed.has(String(p.id)) && pushableType(p.type))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const p of cands) {
    const urgent = pushableType(p.type)!.urgent;
    if (urgent) return { id: p.id, urgent };
    if (x.nowMin < 420 || x.nowMin >= 1290) continue;
    if (x.nonUrgentSentToday >= 1) continue;
    return { id: p.id, urgent };
  }
  return null;
}

/** A decision push: the card's title, and its first sentence. Tapping opens the card on Today. */
export function decisionPush(p: { id: number; title: string; body: string | null }): { title: string; body: string; url: string } {
  const first = (p.body ?? "").split(/(?<=[.!?])\s/)[0] ?? "";
  return { title: p.title.slice(0, 80), body: (first || "A decision for you on Today.").slice(0, 170), url: `/?decision=${p.id}#decisions` };
}

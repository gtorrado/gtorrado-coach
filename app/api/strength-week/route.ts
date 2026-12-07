import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { addDays, londonDate } from "@/lib/dates";
import { buildWeek, loadSeasonData, saveWeek, type SavedWeek, type SessionKind } from "@/lib/strength-plan";
import { LONDON } from "@/lib/strength-defaults";
import { mondayOf } from "@/lib/weeks";
import { syncStrengthCalendar } from "@/lib/strength-calendar";
import { createGymTweak } from "@/lib/tweaks/load";
import { strengthDiff } from "@/lib/tweaks/rules";

const Date_ = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Kind = z.enum(["lower", "upper", "full", "a", "b", "one", "home-legs", "home-upper"]);
const Body = z.object({
  week: Date_,
  modes: z.record(Date_, z.enum(["gym", "home", "off"])).optional(),
  kinds: z.record(Date_, Kind).optional(), // sent by the season calendar: every session where GT sees it
  easy: z.boolean().nullable().optional(), // null = back to what the Runna plan says
  gymDays: z.number().int().min(0).max(4).optional(), // re-plan the week with this many gym days
  reset: z.boolean().optional(),
});

/** Save GT's choices for one week, from this week to two weeks after London. */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const { week, modes, kinds, easy, gymDays, reset } = p.data;
  const today = londonDate(), mon = mondayOf(today);
  if (mondayOf(week) !== week || week < mon || week > addDays(mondayOf(LONDON), 14)) return NextResponse.json({ error: "week out of range" }, { status: 400 });
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  if ([...Object.keys(modes ?? {}), ...Object.keys(kinds ?? {})].some((d) => !days.includes(d))) return NextResponse.json({ error: "date out of range" }, { status: 400 });

  const data = await loadSeasonData(week, addDays(week, 6), today);
  const prev = data.saved[week];
  let next: SavedWeek | null;
  if (reset) next = null;
  else if (gymDays !== undefined) next = { easy: prev?.easy, gymDays }; // the default places that many sessions
  else if (modes) {
    const full = Object.fromEntries(days.map((d) => [d, modes[d] ?? "off"])) as SavedWeek["modes"];
    // From My week (no kinds): keep the sessions already fixed on days that didn't change.
    let k = kinds as Record<string, SessionKind> | undefined;
    if (!k) {
      const cur = buildWeek(week, today, data).days;
      k = Object.fromEntries(cur.filter((d) => d.pinned && d.session && full![d.date] === d.mode).map((d) => [d.date, d.session!]));
    }
    next = { ...prev, modes: full, kinds: k };
  } else next = { ...prev, modes: prev?.modes, easy: easy === null ? undefined : easy };
  if (next && easy !== undefined) next.easy = easy === null ? undefined : easy;
  // v3: what moved, for the "What changed" card, with Undo for 24 h (puts the saved week back as it was).
  const shape = (d: { date: string; title: string | null; done: string | null }[]) => d.filter((x) => x.date >= today && !x.done).map((x) => ({ date: x.date, title: x.title }));
  const beforeDays = shape(buildWeek(week, today, data).days);
  await saveWeek(week, next);
  const saved = { ...data.saved };
  if (next) saved[week] = next; else delete saved[week];
  const afterDays = shape(buildWeek(week, today, { ...data, saved }).days);
  const lines = strengthDiff(beforeDays, afterDays);
  if (lines.length) await createGymTweak("gym-week", week, `Strength week of ${new Date(`${week}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} changed`, lines, { week, before: prev ?? null, after: next }).catch(() => null);
  // Move the Google Calendar events to match, after the reply so the week re-plans straight away.
  after(() => syncStrengthCalendar().catch((e) => console.error("strength calendar", e)));
  return NextResponse.json({ ok: true });
}

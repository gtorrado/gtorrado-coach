/**
 * v3 step 6: Learn without quizzes. Lessons for this week of the block, each linked to the session it applies to
 * ("Used in Wed's 800m Repeats"). Pure.
 */
import type { Lesson } from "./lessons";

export type WeekSession = { date: string; title: string; kind: string };

const KINDS: Record<string, string[]> = {
  "Easy running": ["easy"], "Long runs": ["long"], "Gut training": ["long"], "Marathon pace": ["long", "tempo"],
  "VO2 max and threshold": ["intervals", "threshold", "tempo"], "Even pacing": ["intervals", "threshold", "tempo"], Caffeine: ["intervals", "threshold", "tempo", "race"],
  "Race execution": ["race"], "Race pacing": ["race"], "Carb loading": ["race", "long"],
};
const dow = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
/** "W7 Wed Intervals - 800m Repeats" → "800m Repeats"; "W7 Tue Easy Run" → "Easy Run". */
const name = (t: string) => t.split(" - ").pop()!.trim().replace(/^W\d+\s+(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+/, "");

export const thisWeek = (lessons: Lesson[], week: number) => lessons.filter((l) => l.weeks[0] <= week && week <= l.weeks[1] && l.trigger !== "recovery_week");

/** The first session this week the lesson applies to, upcoming first, else the latest done. */
export function whereUsed(l: Lesson, sessions: WeekSession[], today: string): string | null {
  const kinds = KINDS[l.topic];
  if (!kinds) return null;
  const hits = sessions.filter((s) => kinds.includes(s.kind));
  const s = hits.find((x) => x.date >= today) ?? hits.at(-1);
  if (!s) return null;
  return `${s.date >= today ? "Used in" : "Used in last"} ${dow(s.date)}'s ${name(s.title)}`;
}

/**
 * Morning briefing, stored for Today. Written by the coach engine. With AI_ENABLED=true (Phase 5) Claude drafts it instead.
 * v3: the tick (lib/notify-run.ts) pushes it once a day at GT's wake time; Today shows the same text.
 */
import { db, schema } from "@/db";
import { aiEnabled } from "./ai/flag";
import { plainBriefing } from "./briefing-plain";
import { londonDate } from "./dates";
import { getToday } from "./today";

export async function makeBriefing(_force = false) {
  const date = londonDate();
  const today = await getToday(date);
  let text = plainBriefing(today), model = "rules";
  if (aiEnabled()) {
    // Loaded only when switched on, so the SDK isn't even imported otherwise.
    const { aiBriefing } = await import("./ai/briefing");
    ({ text, model } = await aiBriefing(today));
  }
  const row = { date, text, flags: today.flags.map((f) => f.text), model };
  await db().insert(schema.briefings).values(row).onConflictDoUpdate({ target: schema.briefings.date, set: row });
  return { date, model, flags: row.flags.length };
}

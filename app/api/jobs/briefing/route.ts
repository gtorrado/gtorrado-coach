import { NextRequest } from "next/server";
import { makeBriefing } from "@/lib/briefing";
import { syncCalendars } from "@/lib/calendar-sync";
import { runJob } from "@/lib/jobs";
import { tick } from "@/lib/notify-run";

export const maxDuration = 120;

/**
 * 06:30 daily (Vercel cron): refresh the calendars and draft the briefing so Today has it early.
 * The push itself comes from the server's tick at wake time; this only pushes if those ticks have stopped.
 */
export async function GET(req: NextRequest) {
  return runJob(req, "briefing", async () => {
    const calendars = await syncCalendars().catch((e) => ({ error: String(e) }));
    const briefing = await makeBriefing(req.nextUrl.searchParams.get("force") === "1");
    const push = await tick({ fallback: true }).catch((e) => ({ error: String(e) }));
    return { calendars, briefing, push };
  });
}

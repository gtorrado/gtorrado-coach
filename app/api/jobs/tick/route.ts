import { after, NextRequest } from "next/server";
import { db, schema } from "@/db";
import { runJob, tickAuthorised } from "@/lib/jobs";
import { tick } from "@/lib/notify-run";

export const dynamic = "force-dynamic";
// The calendar update below can take well over a minute (the whole season is checked); at 60 s it was cut off
// mid-way without a trace, so done sessions never moved (8 Dec 2026).
export const maxDuration = 300;

/** v3: called every 15 min by the coach server. Sends the wake-time briefing and decision pushes. */
export async function GET(req: NextRequest) {
  const res = await runJob(req, "tick", () => tick(), tickAuthorised);
  // A strength workout that just reached Garmin: move its calendar event to the real time, with the sets.
  // After the reply, so the server's 90 s request never waits on Google; logged as its own job when it does work.
  if (res.status === 200) after(async () => {
    const { syncStrengthCalendarIfBehind } = await import("@/lib/strength-calendar");
    const r = await syncStrengthCalendarIfBehind().catch((e) => ({ behind: [], result: { error: e instanceof Error ? e.message : String(e) } }));
    if (!r.behind.length) return;
    const ok = !(r.result && ("error" in r.result || "skipped" in r.result));
    await db().insert(schema.jobRuns).values({ job: "calendar", ok, detail: JSON.stringify(r).slice(0, 2000) }).catch(() => {});
  });
  return res;
}

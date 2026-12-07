import { NextRequest } from "next/server";
import { runJob, tickAuthorised } from "@/lib/jobs";
import { tick } from "@/lib/notify-run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** v3: called every 15 min by the coach server. Sends the wake-time briefing and decision pushes. */
export async function GET(req: NextRequest) {
  return runJob(req, "tick", () => tick(), tickAuthorised);
}

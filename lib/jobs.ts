import { NextRequest, NextResponse } from "next/server";
import { db, schema, sql } from "@/db";
import { safeEqual } from "./crypto";

/** Jobs are called by Vercel cron or the VPS scheduler with `Authorization: Bearer $CRON_SECRET`. */
export function authorised(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  return Boolean(secret) && safeEqual(got, secret!);
}

/**
 * v3: the coach server's 15-minute tick. It authenticates with CRON_SECRET or with the token the server keeps in
 * the shared database (garmin.meta "coach_tick_token"), so no secret has to be copied onto the server by hand.
 */
export async function tickAuthorised(req: NextRequest): Promise<boolean> {
  if (authorised(req)) return true;
  const got = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (got.length < 32) return false;
  const s = sql();
  const rows = await s<{ value: string }[]>`SELECT value FROM ${s(process.env.GARMIN_SCHEMA ?? "garmin")}.meta WHERE key = 'coach_tick_token'`.catch(() => []);
  return Boolean(rows[0]?.value) && safeEqual(got, rows[0].value);
}

export async function runJob(req: NextRequest, job: string, fn: () => Promise<unknown>, auth: (r: NextRequest) => boolean | Promise<boolean> = authorised) {
  if (!(await auth(req))) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  try {
    const result = await fn();
    await db().insert(schema.jobRuns).values({ job, ok: true, detail: JSON.stringify(result).slice(0, 2000) });
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db().insert(schema.jobRuns).values({ job, ok: false, detail: msg.slice(0, 2000) }).catch(() => {});
    console.error(job, e);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

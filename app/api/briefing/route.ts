import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { makeBriefing } from "@/lib/briefing";
import { londonDate } from "@/lib/dates";
import { briefingPush } from "@/lib/notify";
import { pushAll } from "@/lib/push";

export const maxDuration = 120;

/** "Send today's briefing now" from Settings: re-drafts it and pushes it to this phone (doesn't count as the day's briefing). */
export async function POST() {
  try {
    const result = await makeBriefing(true);
    const [b] = await db().select().from(schema.briefings).where(eq(schema.briefings.date, londonDate()));
    const sent = b ? await pushAll({ ...briefingPush(b.text), url: "/" }) : 0;
    return NextResponse.json({ ok: true, result: { ...result, sent } });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

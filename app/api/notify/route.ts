import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { setSetting } from "@/lib/settings";
import { BRIEFING_PUSH_KEY } from "@/lib/notify-run";

const Body = z.object({ briefingPush: z.boolean() });

/** Settings: the morning briefing push on or off (Today shows the briefing either way). */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  await setSetting(BRIEFING_PUSH_KEY, p.data.briefingPush ? "on" : "off");
  return NextResponse.json({ ok: true });
}

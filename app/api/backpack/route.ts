import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { tagBackpack } from "@/lib/loops/load";

const Body = z.object({ activityId: z.number().int().positive(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), on: z.boolean() });

/** v3: GT's one-tap correction of a detected backpack commute. */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  await tagBackpack(p.data.activityId, p.data.date, p.data.on);
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { saveRunObjective } from "@/lib/run-objective";

const Body = z.object({ goal: z.string().trim().min(3).max(600), details: z.string().trim().max(1500) });

export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  await saveRunObjective(p.data.goal, p.data.details);
  return NextResponse.json({ ok: true });
}

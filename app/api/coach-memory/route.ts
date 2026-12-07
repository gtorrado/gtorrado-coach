import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { applyChange, KEY, parseStored } from "@/lib/coach-memory";
import { londonDate } from "@/lib/dates";
import { getSetting, setSetting } from "@/lib/settings";

const Text = z.string().trim().min(2).max(400);
const Id = z.string().min(1).max(60);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("edit"), id: Id, text: Text }),
  z.object({ action: z.literal("delete"), id: Id }),
  z.object({ action: z.literal("restore"), id: Id }),
  z.object({ action: z.literal("add"), text: Text }),
]);

/** v3 step 7: edit, delete, restore or add an item in "What the coach knows". */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const b = p.data;
  const next = applyChange(parseStored(await getSetting(KEY)), b.action === "add" ? { ...b, today: londonDate() } : b);
  await setSetting(KEY, JSON.stringify(next));
  return NextResponse.json({ ok: true });
}

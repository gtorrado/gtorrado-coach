import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { addGel, deleteGel } from "@/lib/fuel/load";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), product: z.string().trim().min(1).max(80),
    gph: z.number().int().min(0).max(150).nullable(), gut: z.number().int().min(0).max(10), note: z.string().trim().max(300).nullable() }),
  z.object({ action: z.literal("delete"), id: z.number().int() }),
]);

/** v3 step 8: add or delete a gel log entry. */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const b = p.data;
  if (b.action === "add") await addGel({ date: b.date, product: b.product, gph: b.gph, gut: b.gut, note: b.note || null });
  else await deleteGel(b.id);
  return NextResponse.json({ ok: true });
}

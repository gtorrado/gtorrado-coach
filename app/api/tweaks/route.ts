import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { syncStrengthCalendar } from "@/lib/strength-calendar";
import { createGymTweak, tweakHistory, undoTweak } from "@/lib/tweaks/load";
import { dayName } from "@/lib/tweaks/rules";
import { swapOptions } from "@/lib/tweaks/swaps";

const D = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("gym-time"), date: D, minutes: z.union([z.literal(20), z.literal(30)]), title: z.string().max(100) }),
  z.object({ action: z.literal("gym-swap"), date: D, from: z.string().min(1).max(120), to: z.string().min(1).max(120) }),
  z.object({ action: z.literal("undo"), id: z.number().int() }),
]);

/** Re-sync the strength calendar straight after the reply (well within a minute). */
const resync = () => after(() => syncStrengthCalendar().catch((e) => console.error("strength calendar", e)));

export async function GET() {
  return NextResponse.json({ tweaks: await tweakHistory() });
}

export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const b = p.data;
  if (b.action === "gym-time") {
    const t = await createGymTweak("gym-time", b.date, `${b.title}: short on time, trimmed to ${b.minutes} min`,
      [`${dayName(b.date)}'s ${b.title} is re-trimmed to ${b.minutes} minutes: main lifts and the runner-specific work stay, accessories go first.`], { minutes: b.minutes });
    resync();
    return NextResponse.json({ tweak: t });
  }
  if (b.action === "gym-swap") {
    const opt = swapOptions(b.from).find((o) => o.name === b.to);
    const t = await createGymTweak("gym-swap", b.date, `Swapped: ${b.from} → ${b.to}`,
      [opt ? opt.line : `${b.to} in place of ${b.from} for this session.`, `${b.from} stays in the plan for next time.`], { from: b.from, to: b.to });
    resync();
    return NextResponse.json({ tweak: t });
  }
  const t = await undoTweak(b.id);
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  resync();
  return NextResponse.json({ tweak: t });
}

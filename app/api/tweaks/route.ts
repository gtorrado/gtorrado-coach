import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { syncStrengthCalendar } from "@/lib/strength-calendar";
import { createGymTweak, createRunTweak, previewRunTweak, setRunnaDone, tweakHistory, undoTweak } from "@/lib/tweaks/load";
import { dayName, type RunTweak } from "@/lib/tweaks/rules";
import { swapOptions } from "@/lib/tweaks/swaps";
import { londonDate } from "@/lib/dates";

const D = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Run = z.object({ date: D, title: z.string().min(1).max(200) });
const Tweak = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("run-move"), run: Run, to: D }),
  z.object({ kind: z.literal("run-shorten"), run: Run, km: z.number().min(1).max(50) }),
  z.object({ kind: z.literal("run-easy"), run: Run }),
  z.object({ kind: z.literal("run-skip"), run: Run }),
]);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), tweak: Tweak }),
  z.object({ action: z.literal("create"), tweak: Tweak }),
  z.object({ action: z.literal("gym-time"), date: D, minutes: z.union([z.literal(20), z.literal(30)]), title: z.string().max(100) }),
  z.object({ action: z.literal("gym-swap"), date: D, from: z.string().min(1).max(120), to: z.string().min(1).max(120) }),
  z.object({ action: z.literal("undo"), id: z.number().int() }),
  z.object({ action: z.literal("runna"), id: z.number().int(), done: z.boolean() }),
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
  if (b.action === "preview") return NextResponse.json({ check: await previewRunTweak(b.tweak as RunTweak) });
  if (b.action === "create") {
    if (b.tweak.kind === "run-move" && b.tweak.to < londonDate()) return NextResponse.json({ error: "that day has passed" }, { status: 400 });
    const t = await createRunTweak(b.tweak as RunTweak);
    resync();
    return NextResponse.json({ tweak: t });
  }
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
  if (b.action === "undo") {
    const t = await undoTweak(b.id);
    if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
    resync();
    return NextResponse.json({ tweak: t });
  }
  await setRunnaDone(b.id, b.done);
  return NextResponse.json({ ok: true });
}

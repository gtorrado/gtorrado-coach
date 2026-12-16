import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { londonDate } from "@/lib/dates";
import { newPair, saveShoeSettings, shoeSettings, tagShoe } from "@/lib/shoes/load";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Body = z.discriminatedUnion("action", [
  /** One-tap correction in a run review. */
  z.object({ action: z.literal("tag"), activityId: z.number().int().positive(), date: day, pair: z.string().min(1).max(40) }),
  /** The shoe for a race ("" = not decided). */
  z.object({ action: z.literal("race"), race: z.string().min(1).max(80), pair: z.string().max(40) }),
  /** Replacement ordered (or un-ordered). */
  z.object({ action: z.literal("ordered"), pair: z.string().min(1).max(40), on: z.boolean() }),
  /** A new pair arrived, replacing `pair`. */
  z.object({ action: z.literal("new"), pair: z.string().min(1).max(40) }),
  /** Retire a pair by hand (on = false brings it back). */
  z.object({ action: z.literal("retire"), pair: z.string().min(1).max(40), on: z.boolean() }),
]);

/** Shoe log: run tags, race shoes, ordered, new pair, retire. */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const b = p.data, today = londonDate();
  const s = await shoeSettings();
  const has = (id: string) => s.pairs.some((x) => x.id === id);
  if (b.action === "tag") {
    if (!has(b.pair)) return NextResponse.json({ error: "unknown shoe" }, { status: 400 });
    await tagShoe(b.activityId, b.date, b.pair);
  } else if (b.action === "race") {
    if (b.pair && !has(b.pair)) return NextResponse.json({ error: "unknown shoe" }, { status: 400 });
    const raceShoes = { ...s.raceShoes };
    if (b.pair) raceShoes[b.race] = b.pair; else delete raceShoes[b.race];
    await saveShoeSettings({ raceShoes });
  } else if (b.action === "new") {
    const old = s.pairs.find((x) => x.id === b.pair);
    if (!old) return NextResponse.json({ error: "unknown shoe" }, { status: 400 });
    await saveShoeSettings({ pairs: [...s.pairs, newPair(old, today, s.pairs)] });
  } else {
    if (!has(b.pair)) return NextResponse.json({ error: "unknown shoe" }, { status: 400 });
    const key = b.action === "ordered" ? "ordered" : "retired";
    await saveShoeSettings({ pairs: s.pairs.map((x) => (x.id === b.pair ? { ...x, [key]: b.on ? today : null } : x)) });
  }
  return NextResponse.json({ ok: true });
}

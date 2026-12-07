import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getFeatures, isFeatureKey, setFeature } from "@/lib/features";

const Body = z.object({ key: z.string().max(40), on: z.boolean() });

export async function GET() {
  return NextResponse.json({ features: await getFeatures() });
}

/** Settings → Hidden features: switch one v2 feature back on, or off again. */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success || !isFeatureKey(p.data.key)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  return NextResponse.json({ ok: true, features: await setFeature(p.data.key, p.data.on) });
}

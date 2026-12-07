import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pushAll } from "@/lib/push";

const Sub = z.object({ endpoint: z.url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) });

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = Sub.safeParse(body.subscription);
  if (!parsed.success) return NextResponse.json({ error: "bad subscription" }, { status: 400 });
  const row = { ...parsed.data, userAgent: req.headers.get("user-agent") };
  await db().insert(schema.pushSubscriptions).values(row).onConflictDoUpdate({ target: schema.pushSubscriptions.endpoint, set: row });
  if (body.test) await pushAll({ title: "Notifications are on", body: "Your morning briefing will arrive here when you wake.", url: "/" });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const { endpoint } = await req.json();
  if (endpoint) await db().delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.endpoint, endpoint));
  return NextResponse.json({ ok: true });
}

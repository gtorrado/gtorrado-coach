/** v3 step 8: the gel log, read and written. Old run check-ins with a product and gut score count as entries too. */
import { desc, eq, gte } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays } from "../dates";
import { runCheckIns } from "../loops/load";
import { bestGel, gelSummary, type GelEntry } from "./plan";

export async function gelEntries(today: string): Promise<GelEntry[]> {
  const from = addDays(today, -365);
  const [rows, checks] = await Promise.all([
    db().select().from(schema.gelLog).where(gte(schema.gelLog.date, from)).orderBy(desc(schema.gelLog.date), desc(schema.gelLog.id)),
    runCheckIns(addDays(today, -180), today).catch(() => []),
  ]);
  const logged: GelEntry[] = rows.map((r) => ({ id: r.id, date: r.date, product: r.product, gph: r.gph, gut: r.gut, note: r.note }));
  const old: GelEntry[] = checks.filter((c) => c.c.product && c.c.gut != null)
    .map((c) => ({ id: null, date: c.date, product: c.c.product!, gph: null, gut: c.c.gut!, note: "from a run check-in" }));
  return [...logged, ...old].sort((a, b) => b.date.localeCompare(a.date));
}

export async function addGel(e: { date: string; product: string; gph: number | null; gut: number; note: string | null }) {
  await db().insert(schema.gelLog).values(e);
}

export async function deleteGel(id: number) {
  await db().delete(schema.gelLog).where(eq(schema.gelLog.id, id));
}

/** For the "pack gels" heads-up: the product GT's gut likes best, if any. */
export async function packGel(today: string): Promise<string | null> {
  return bestGel(gelSummary(await gelEntries(today)))?.name ?? null;
}

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { env } from "@/lib/env";

type DB = ReturnType<typeof drizzle<typeof schema>>;

const g = globalThis as unknown as { __sql?: postgres.Sql; __db?: DB };

/** One pool per server instance. `prepare: false` keeps it compatible with Neon's pooled URL.
 *  A tab load runs ~130 queries, many in parallel: with too few connections they queue, and every round trip to the
 *  DB is paid again for each place in the queue. DB_POOL_MAX overrides the size. */
const POOL_MAX = Number(process.env.DB_POOL_MAX) || 10;

export function sql(): postgres.Sql {
  g.__sql ??= postgres(env("DATABASE_URL"), { max: POOL_MAX, prepare: false, idle_timeout: 20 });
  return g.__sql;
}

export function db(): DB {
  g.__db ??= drizzle(sql(), { schema });
  return g.__db;
}

export { schema };

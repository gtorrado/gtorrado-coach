import { bigint, boolean, date, doublePrecision, index, integer, jsonb, pgSchema, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";

/** Everything the coach app owns lives in schema "app". Schema "garmin" belongs to the garmin-claude worker. */
export const app = pgSchema("app");

const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** Small key/value store: encrypted Google token, sync cursors, settings. */
export const settings = app.table("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const calendarEvents = app.table("calendar_events", {
  id: text("id").primaryKey(), // `${calendarKey}:${googleEventId}`
  calendar: text("calendar").notNull(), // runna | strength | travel | primary
  googleId: text("google_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  location: text("location"),
  startDate: date("start_date").notNull(), // local London date of the start
  endDate: date("end_date").notNull(),
  startAt: timestamp("start_at", { withTimezone: true }),
  endAt: timestamp("end_at", { withTimezone: true }),
  allDay: boolean("all_day").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
}, (t) => [index("cal_events_date").on(t.startDate, t.calendar)]);

/** A Runna event parsed into a structured session. */
export const runnaSessions = app.table("runna_sessions", {
  eventId: text("event_id").primaryKey(),
  date: date("date").notNull(),
  kind: text("kind").notNull(), // easy | long | tempo | intervals | threshold | race | stretch | strength | other
  title: text("title").notNull(),
  distanceKm: doublePrecision("distance_km"),
  durationMin: integer("duration_min"),
  durationMaxMin: integer("duration_max_min"),
  easyPaceLimit: text("easy_pace_limit"), // "4:55" = no faster than
  segments: jsonb("segments").$type<RunnaSegment[]>().notNull(),
  completed: boolean("completed").notNull(),
  garminActivityId: bigint("garmin_activity_id", { mode: "number" }),
  actual: jsonb("actual").$type<{ distanceKm?: number; time?: string; avgPace?: string; laps?: { km: number; pace: string }[] } | null>(),
  parsedBy: text("parsed_by").notNull(), // rules | llm
}, (t) => [index("runna_date").on(t.date)]);

export type RunnaSegment = {
  label: string; // the line as written
  km?: number;
  minutes?: number;
  reps?: number;
  pace?: string; // target, "4:00"
  paceMin?: string; // fastest end of the range
  paceMax?: string;
  effort?: "easy" | "steady" | "hard";
  rest?: string; // "150s walking rest"
};

export const knowledgeDocs = app.table("knowledge_docs", {
  slug: text("slug").primaryKey(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  source: text("source").notNull(), // seed | upload | coach-edit
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const knowledgeVersions = app.table("knowledge_versions", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull(),
  content: text("content").notNull(),
  note: text("note"),
  createdAt: created(),
});

export const conversations = app.table("conversations", {
  id: serial("id").primaryKey(),
  title: text("title"),
  kind: text("kind").notNull().default("chat"), // chat | checkin
  createdAt: created(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Messages exactly as sent to / returned by the API (content blocks), so history replays unchanged. */
export const messages = app.table("messages", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // user | assistant
  content: jsonb("content").notNull(),
  display: text("display"), // what the UI shows (user's own words / assistant text)
  createdAt: created(),
}, (t) => [index("messages_conv").on(t.conversationId, t.id)]);

export const coachNotes = app.table("coach_notes", {
  id: serial("id").primaryKey(),
  note: text("note").notNull(),
  category: text("category"), // decision | observation | preference | injury
  createdAt: created(),
});

export const briefings = app.table("briefings", {
  date: date("date").primaryKey(),
  text: text("text").notNull(),
  flags: jsonb("flags").$type<string[]>().notNull(),
  model: text("model").notNull(),
  pushedAt: timestamp("pushed_at", { withTimezone: true }),
  createdAt: created(),
});

export const pushSubscriptions = app.table("push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  keys: jsonb("keys").$type<{ p256dh: string; auth: string }>().notNull(),
  userAgent: text("user_agent"),
  createdAt: created(),
});

export const llmCalls = app.table("llm_calls", {
  id: serial("id").primaryKey(),
  purpose: text("purpose").notNull(), // chat | briefing | runna-parse | ...
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull(),
  outputTokens: integer("output_tokens").notNull(),
  cacheReadTokens: integer("cache_read_tokens").notNull(),
  cacheWriteTokens: integer("cache_write_tokens").notNull(),
  costUsd: doublePrecision("cost_usd").notNull(),
  createdAt: created(),
}, (t) => [index("llm_calls_created").on(t.createdAt)]);

export const jobRuns = app.table("job_runs", {
  id: serial("id").primaryKey(),
  job: text("job").notNull(),
  ok: boolean("ok").notNull(),
  detail: text("detail"),
  createdAt: created(),
});

/** One row per supplement taken per day (multivitamin, vitamin D, creatine). Unticking deletes the row. */
export const supplementLogs = app.table("supplement_logs", {
  date: date("date").notNull(),
  item: text("item").notNull(),
  takenAt: created(),
}, (t) => [primaryKey({ columns: [t.date, t.item] })]);

/**
 * GT's reply to a coach note on a given day, and the coach's answer. The answer is rule-based today
 * (source "rules"); the chat can later re-read these and answer properly.
 */
export const noteReplies = app.table("note_replies", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  noteCode: text("note_code").notNull(),
  noteText: text("note_text").notNull(),
  reply: text("reply").notNull(),
  response: text("response"),
  responseSource: text("response_source"), // rules | ai
  resolved: boolean("resolved").notNull().default(false),
  createdAt: created(),
}, (t) => [index("note_replies_date").on(t.date, t.noteCode)]);

/** A meal GT logs on the Food tab: which meal, what it was, and optional notes and rough grams. */
export const mealLogs = app.table("meal_logs", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  slot: text("slot").notNull(), // breakfast | lunch | snack | dinner
  title: text("title").notNull(),
  details: text("details"),
  carbsG: integer("carbs_g"),
  proteinG: integer("protein_g"),
  fatG: integer("fat_g"),
  kcal: integer("kcal"),
  menuItemId: integer("menu_item_id"),
  /** N1: GT's answer to "as planned?" (as-planned | swapped | skipped); null for a meal logged by hand. */
  planStatus: text("plan_status"),
  createdAt: created(),
}, (t) => [index("meal_logs_date").on(t.date)]);

/** GT's usual meals, to pick from when logging. slot null = any meal. Nutrition per usual portion. */
export const menuItems = app.table("menu_items", {
  id: serial("id").primaryKey(),
  slot: text("slot"), // breakfast | lunch | snack | dinner | null (any)
  title: text("title").notNull(),
  details: text("details"),
  carbsG: integer("carbs_g"),
  proteinG: integer("protein_g"),
  fatG: integer("fat_g"),
  kcal: integer("kcal"),
  createdAt: created(),
});

// ---------- Claudio v2, Phase 1 ----------

/** Every derived number for a day, computed once by lib/metrics (C1). Rewritten while the day is current. */
export const metricSnapshots = app.table("metric_snapshots", {
  date: date("date").primaryKey(),
  version: integer("version").notNull(),
  data: jsonb("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A structured note on a session or a day (C2). kind: swap | question | pain | context.
 * data holds the structured part (swap: planned + done exercise; pain: area, severity, gait); text is GT's free text, always kept.
 * reply is the coach's answer (from rules today; Phase 5 may add an AI answer next to it).
 */
export const sessionNotes = app.table("session_notes", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  sessionRef: text("session_ref"), // "strength:2026-11-30", "run:<garmin id>", or null for the day
  kind: text("kind").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  text: text("text"),
  reply: text("reply"),
  replySource: text("reply_source"), // rules | ai
  status: text("status").notNull().default("open"), // open | answered | queued (questions for the weekly check-in) | done
  createdAt: created(),
}, (t) => [index("session_notes_date").on(t.date)]);

/** Every Accept / Edit / Decline card and what came of it. Nothing changes the plan without GT's tap. */
export const proposals = app.table("proposals", {
  id: serial("id").primaryKey(),
  type: text("type").notNull(), // swap-exercise | swap-session | change-load | meal | carbs | runna-change ...
  date: date("date"), // the day it applies to
  dedupeKey: text("dedupe_key").unique(), // one live card per finding
  title: text("title").notNull(),
  body: text("body"),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  status: text("status").notNull().default("pending"), // pending | accepted | edited | declined | expired
  runnaDone: boolean("runna_done"), // for Runna changes: GT ticked "Done in Runna"
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("proposals_status").on(t.status, t.date)]);

/** Weigh-ins and InBody scans (N2). Garmin weights are read live, not copied here. */
export const bodyEntries = app.table("body_entries", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  source: text("source").notNull(), // gym | inbody | manual
  weightKg: doublePrecision("weight_kg"),
  muscleKg: doublePrecision("muscle_kg"),
  fatPct: doublePrecision("fat_pct"),
  waistCm: doublePrecision("waist_cm"),
  createdAt: created(),
}, (t) => [index("body_entries_date").on(t.date)]);

/** H1: GT's own plan exercise → Hevy exercise mapping (Settings → Hevy names). Only rows GT changed live here. */
export const hevyExerciseMap = app.table("hevy_exercise_map", {
  planName: text("plan_name").primaryKey(), // lower-case plan wording, e.g. "back squat"
  hevyTitle: text("hevy_title").notNull(),
  templateId: text("template_id"), // Hevy exercise_template_id, when the API is on
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** H1: workouts read straight from the Hevy API (only with HEVY_API_KEY). The Garmin description stays the fallback. */
export const hevyWorkouts = app.table("hevy_workouts", {
  id: text("id").primaryKey(), // Hevy workout id
  date: date("date").notNull(), // London date of start_time
  title: text("title").notNull(),
  startTime: timestamp("start_time", { withTimezone: true }).notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("hevy_workouts_date").on(t.date)]);

// ---------- Claudio v2, Phase 3 ----------

/** C6: GT's check-in after a Garmin run (RPE, legs, fuel and gut, shoe, backpack, niggle). */
export const runCheckins = app.table("run_checkins", {
  activityId: bigint("activity_id", { mode: "number" }).primaryKey(),
  date: date("date").notNull(),
  kind: text("kind"), // Runna kind of the run: easy | long | tempo ...
  minutes: integer("minutes"),
  km: doublePrecision("km"),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("run_checkins_date").on(t.date)]);

// ---------- Claudio v2, Phase 4 ----------

/** Learn: which lessons GT has seen, and the next-morning recall answer. A wrong recall brings the lesson back. */
export const lessonProgress = app.table("lesson_progress", {
  lessonId: text("lesson_id").primaryKey(),
  shownOn: date("shown_on").notNull(),
  answeredOn: date("answered_on"),
  answer: integer("answer"),
  correct: boolean("correct"),
  times: integer("times").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** N8: one-tap coffee and alcohol logging. */
export const drinkLogs = app.table("drink_logs", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  kind: text("kind").notNull(), // coffee | alcohol
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("drink_logs_date").on(t.date)]);

/** N4: the monthly under-fuelling (REDs) check: six chip answers and the flags that fired. */
export const redsChecks = app.table("reds_checks", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  answers: jsonb("answers").$type<Record<string, number>>().notNull(),
  flags: jsonb("flags").$type<string[]>().notNull().default([]),
  createdAt: created(),
});

/** N5: sweat-rate tests. rate = (before − after + fluid) / hours. */
export const sweatTests = app.table("sweat_tests", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  activityId: bigint("activity_id", { mode: "number" }),
  beforeKg: doublePrecision("before_kg").notNull(),
  afterKg: doublePrecision("after_kg").notNull(),
  fluidMl: integer("fluid_ml").notNull().default(0),
  minutes: integer("minutes").notNull(),
  tempC: doublePrecision("temp_c"),
  rateLph: doublePrecision("rate_lph").notNull(),
  createdAt: created(),
});

/** v3 step 8: the gel log. Added when GT wants (never prompted): product, carbs an hour, gut score 0-10. */
export const gelLog = app.table("gel_log", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  product: text("product").notNull(),
  gph: integer("gph"),
  gut: integer("gut").notNull(),
  note: text("note"),
  createdAt: created(),
});

/** v3: every push sent (the morning briefing and decision cards), for the one-a-day cap and Settings. */
export const pushLog = app.table("push_log", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(), // GT's local day the push counts against
  kind: text("kind").notNull(), // briefing | decision
  ref: text("ref"), // the proposal id for a decision push
  title: text("title").notNull(),
  body: text("body").notNull(),
  url: text("url").notNull(),
  urgent: boolean("urgent").notNull().default(false), // pain or race: outside the daily cap
  sent: integer("sent").notNull().default(0), // devices it reached
  createdAt: created(),
}, (t) => [index("push_log_date").on(t.date)]);

/** v3 step 5: every gym tweak GT makes (strength week moves, Short on time, exercise swaps), with Undo for 24 h. Runna owns the runs. */
export const tweaks = app.table("tweaks", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(), // the session's date (a week's Monday for gym-week)
  kind: text("kind").notNull(), // gym-week | gym-time | gym-swap
  title: text("title").notNull(), // what changed, one line
  lines: jsonb("lines").$type<string[]>().notNull(), // what changed and why
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  status: text("status").notNull().default("active"), // active | undone
  createdAt: created(),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
}, (t) => [index("tweaks_date").on(t.date)]);

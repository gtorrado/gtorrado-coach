CREATE TABLE "app"."tweaks" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"lines" jsonb NOT NULL,
	"warnings" jsonb NOT NULL,
	"runna" text,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"runna_done" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "tweaks_date" ON "app"."tweaks" USING btree ("date");
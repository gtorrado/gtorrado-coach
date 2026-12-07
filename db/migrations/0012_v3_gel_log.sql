CREATE TABLE "app"."gel_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"product" text NOT NULL,
	"gph" integer,
	"gut" integer NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

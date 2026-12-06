UPDATE "ai_configurations" SET "active" = true WHERE "active" IS NULL;--> statement-breakpoint
ALTER TABLE "ai_configurations" ALTER COLUMN "active" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_configurations" ADD COLUMN "id" serial PRIMARY KEY NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_configurations" ADD COLUMN "priority" integer;--> statement-breakpoint
WITH ranked_configurations AS (
  SELECT "id", ROW_NUMBER() OVER (ORDER BY "id") AS "priority"
  FROM "ai_configurations"
)
UPDATE "ai_configurations" AS configuration
SET "priority" = ranked_configurations."priority"
FROM ranked_configurations
WHERE configuration."id" = ranked_configurations."id";--> statement-breakpoint
ALTER TABLE "ai_configurations" ALTER COLUMN "priority" SET NOT NULL;
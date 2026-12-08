ALTER TABLE "skid_fillings" drop column "total_time";--> statement-breakpoint
ALTER TABLE "skid_fillings" ADD COLUMN "total_time" interval GENERATED ALWAYS AS ("stop_time" - "start_time") STORED;
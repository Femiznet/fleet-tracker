CREATE TABLE "dispatch_created_notification_dismissals" (
	"user_id" text NOT NULL,
	"notification_id" uuid NOT NULL,
	"dismissed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dispatch_created_notification_dismissals_user_id_notification_id_pk" PRIMARY KEY("user_id","notification_id")
);
--> statement-breakpoint
CREATE TABLE "dispatch_created_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"movement_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dispatch_created_notification_dismissals" ADD CONSTRAINT "dispatch_created_notification_dismissals_notification_id_dispatch_created_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."dispatch_created_notifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_created_notifications" ADD CONSTRAINT "dispatch_created_notifications_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_created_notifications" ADD CONSTRAINT "dispatch_created_notifications_movement_id_movements_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."movements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dispatch_created_notifications_message_id_unique" ON "dispatch_created_notifications" USING btree ("message_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dispatch_created_notifications_movement_id_unique" ON "dispatch_created_notifications" USING btree ("movement_id");--> statement-breakpoint
CREATE INDEX "dispatch_created_notifications_created_at_idx" ON "dispatch_created_notifications" USING btree ("created_at");
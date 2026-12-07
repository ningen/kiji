ALTER TABLE `articles` ADD `is_read` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `profile` ADD `preferences_json` text;--> statement-breakpoint
ALTER TABLE `profile` ADD `learning_summary` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `is_custom` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `sources` ADD `feed_url` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `site_url` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `icon_url` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `delivery_mode` text DEFAULT 'curated' NOT NULL;--> statement-breakpoint
ALTER TABLE `sources` ADD `language_hint` text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE `sources` ADD `last_fetched_at` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `last_error` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `etag` text;
CREATE TABLE `digest_items` (
	`id` text PRIMARY KEY NOT NULL,
	`digest_id` text NOT NULL,
	`article_id` text NOT NULL,
	`position` integer NOT NULL,
	`title_ja` text NOT NULL,
	`source_name` text NOT NULL,
	`url` text NOT NULL,
	`summary_ja` text NOT NULL,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`published_at` text,
	`article_type_label` text DEFAULT '読み物' NOT NULL,
	`conclusion` text NOT NULL,
	`summary_lines_json` text DEFAULT '[]' NOT NULL,
	`diagram_json` text NOT NULL,
	`is_read` integer DEFAULT 0 NOT NULL,
	`checked_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`digest_id`) REFERENCES `digests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `digests` (
	`id` text PRIMARY KEY NOT NULL,
	`date_key` text NOT NULL,
	`title` text NOT NULL,
	`map_json` text DEFAULT '{}' NOT NULL,
	`article_count` integer DEFAULT 0 NOT NULL,
	`generated_by` text DEFAULT 'cron' NOT NULL,
	`generated_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `digests_date_key_unique` ON `digests` (`date_key`);
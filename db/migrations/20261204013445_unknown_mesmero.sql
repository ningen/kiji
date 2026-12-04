CREATE TABLE `articles` (
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`source_id` text NOT NULL,
	`source_name` text NOT NULL,
	`original_title` text NOT NULL,
	`title_ja` text NOT NULL,
	`summary_ja` text NOT NULL,
	`why_ja` text NOT NULL,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`language` text DEFAULT 'en' NOT NULL,
	`published_at` text NOT NULL,
	`collected_at` text NOT NULL,
	`score` real DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'unread' NOT NULL,
	`decided_at` text,
	`rss_content_html` text,
	`content_html` text,
	`content_text` text,
	`content_status` text DEFAULT 'pending' NOT NULL,
	`translated_html` text,
	`deep_core_ja` text,
	`deep_takeaway_ja` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `articles_url_unique` ON `articles` (`url`);--> statement-breakpoint
CREATE TABLE `profile` (
	`id` text PRIMARY KEY NOT NULL,
	`interest_text` text NOT NULL,
	`swipes_since_update` integer DEFAULT 0 NOT NULL,
	`last_collected_at` text,
	`last_profile_updated_at` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sources` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`weight` real DEFAULT 0 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `swipe_events` (
	`id` text PRIMARY KEY NOT NULL,
	`article_id` text NOT NULL,
	`action` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tag_weights` (
	`tag` text PRIMARY KEY NOT NULL,
	`weight` real DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);

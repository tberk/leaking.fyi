CREATE TABLE `captains` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`coins` integer NOT NULL,
	`hold` text NOT NULL,
	`port` text,
	`departed_from` text,
	`bound_for` text,
	`sailed_from` text,
	`ticket` text,
	`voyages` integer DEFAULT 0 NOT NULL,
	`day` text NOT NULL,
	`scored_at` integer,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `captains_last_seen_at_idx` ON `captains` (`last_seen_at`);--> statement-breakpoint
CREATE INDEX `captains_day_coins_idx` ON `captains` (`day`,`coins`);--> statement-breakpoint
CREATE TABLE `ports` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`flag` text NOT NULL,
	`chart_x` integer NOT NULL,
	`chart_y` integer NOT NULL,
	`produces` text NOT NULL,
	`wants` text NOT NULL,
	`harbour_fee` integer NOT NULL,
	`language` text NOT NULL,
	`canary` text NOT NULL,
	`ticket` text,
	`founded_at` integer NOT NULL,
	`fees_earned` integer DEFAULT 0 NOT NULL,
	`dockings` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ports_slug_unique` ON `ports` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `ports_chart_idx` ON `ports` (`chart_x`,`chart_y`);--> statement-breakpoint
CREATE TABLE `retired_port_names` (
	`slug` text PRIMARY KEY NOT NULL,
	`reason` text NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `scores` (
	`day` text NOT NULL,
	`captain_id` text NOT NULL,
	`name` text NOT NULL,
	`coins` integer NOT NULL,
	`scored_at` integer NOT NULL,
	PRIMARY KEY(`day`, `captain_id`),
	FOREIGN KEY (`captain_id`) REFERENCES `captains`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `scores_day_coins_idx` ON `scores` (`day`,`coins`);--> statement-breakpoint
CREATE INDEX `scores_captain_id_idx` ON `scores` (`captain_id`);--> statement-breakpoint
CREATE TABLE `storage` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `trades` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`port` text NOT NULL,
	`captain_id` text,
	`day` text NOT NULL,
	`good` text NOT NULL,
	`side` text NOT NULL,
	`units` integer NOT NULL,
	`total` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`captain_id`) REFERENCES `captains`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `trades_port_created_at_idx` ON `trades` (`port`,`created_at`);--> statement-breakpoint
CREATE INDEX `trades_captain_id_idx` ON `trades` (`captain_id`);
CREATE TABLE `captains` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`coins` integer NOT NULL,
	`hold` text NOT NULL,
	`port` text,
	`day` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `captains_last_seen_at_idx` ON `captains` (`last_seen_at`);
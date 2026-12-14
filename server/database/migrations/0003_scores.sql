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
ALTER TABLE `captains` ADD `scored_at` integer;--> statement-breakpoint
CREATE INDEX `captains_day_coins_idx` ON `captains` (`day`,`coins`);
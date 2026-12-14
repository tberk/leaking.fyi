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
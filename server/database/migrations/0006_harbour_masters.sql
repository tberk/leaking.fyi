CREATE TABLE `retired_port_names` (
	`name` text PRIMARY KEY NOT NULL,
	`reason` text NOT NULL,
	`retired_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `ports` ADD `fees_earned` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `ports` ADD `dockings` integer DEFAULT 0 NOT NULL;
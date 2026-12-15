CREATE TABLE `ports` (
	`id` text PRIMARY KEY NOT NULL,
	`flag` text NOT NULL,
	`chart_x` integer NOT NULL,
	`chart_y` integer NOT NULL,
	`produces` text NOT NULL,
	`wants` text NOT NULL,
	`harbour_fee` integer NOT NULL,
	`language` text NOT NULL,
	`canary` text NOT NULL,
	`ticket` text,
	`founded_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ports_chart_idx` ON `ports` (`chart_x`,`chart_y`);
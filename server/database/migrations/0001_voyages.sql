ALTER TABLE `captains` ADD `departed_from` text;--> statement-breakpoint
ALTER TABLE `captains` ADD `bound_for` text;--> statement-breakpoint
ALTER TABLE `captains` ADD `ticket` text;--> statement-breakpoint
ALTER TABLE `captains` ADD `voyages` integer DEFAULT 0 NOT NULL;
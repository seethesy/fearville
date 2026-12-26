CREATE TABLE `puzzle_visits` (
	`account` text,
	`guest` text,
	`board_key` text NOT NULL,
	`attempt` text PRIMARY KEY NOT NULL,
	`expires` integer,
	FOREIGN KEY (`account`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `visit_account` ON `puzzle_visits` (`account`,`board_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `visit_guest` ON `puzzle_visits` (`guest`,`board_key`);--> statement-breakpoint
CREATE INDEX `visit_expiry` ON `puzzle_visits` (`expires`);--> statement-breakpoint
ALTER TABLE `puzzle_attempts` ADD `score` text;--> statement-breakpoint
ALTER TABLE `puzzle_attempts` ADD `total` integer;--> statement-breakpoint
ALTER TABLE `puzzle_attempts` ADD `guest_solve` integer;
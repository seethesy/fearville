CREATE TABLE `puzzle_challenges` (
	`id` text PRIMARY KEY NOT NULL,
	`sender` text NOT NULL,
	`recipient` text NOT NULL,
	`board_key` text NOT NULL,
	`attempt` text NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL,
	`dismissed` integer,
	FOREIGN KEY (`sender`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recipient`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`attempt`) REFERENCES `puzzle_attempts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `challenge_once` ON `puzzle_challenges` (`sender`,`recipient`,`board_key`);--> statement-breakpoint
CREATE INDEX `challenge_inbox` ON `puzzle_challenges` (`recipient`,`expires`);
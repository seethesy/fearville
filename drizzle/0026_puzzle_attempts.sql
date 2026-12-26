CREATE TABLE `puzzle_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`account` text,
	`guest` text,
	`source` text NOT NULL,
	`ref` text,
	`pattern` text NOT NULL,
	`level` integer NOT NULL,
	`seed` text NOT NULL,
	`revision` integer NOT NULL,
	`board_key` text NOT NULL,
	`replay` integer DEFAULT 0 NOT NULL,
	`puzzle` text NOT NULL,
	`steps` text DEFAULT '' NOT NULL,
	`seq` integer DEFAULT 0 NOT NULL,
	`notes` text DEFAULT '{}' NOT NULL,
	`moves` integer DEFAULT 0 NOT NULL,
	`checks` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 0 NOT NULL,
	`since` integer,
	`holder` text NOT NULL,
	`solved` integer,
	`created` integer NOT NULL,
	`updated` integer NOT NULL,
	`expires` integer,
	FOREIGN KEY (`account`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_puzzle_attempts_account` ON `puzzle_attempts` (`account`,`source`,`updated`);--> statement-breakpoint
CREATE INDEX `idx_puzzle_attempts_guest` ON `puzzle_attempts` (`guest`,`source`,`updated`);--> statement-breakpoint
CREATE INDEX `idx_puzzle_attempts_board` ON `puzzle_attempts` (`board_key`);--> statement-breakpoint
CREATE INDEX `idx_puzzle_attempts_expires` ON `puzzle_attempts` (`expires`);--> statement-breakpoint
CREATE TABLE `puzzle_saves` (
	`id` text PRIMARY KEY NOT NULL,
	`account` text NOT NULL,
	`pattern` text NOT NULL,
	`level` integer NOT NULL,
	`seed` text NOT NULL,
	`revision` integer NOT NULL,
	`board_key` text NOT NULL,
	`puzzle` text NOT NULL,
	`created` integer NOT NULL,
	FOREIGN KEY (`account`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_puzzle_saves_board` ON `puzzle_saves` (`account`,`board_key`);
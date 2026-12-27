CREATE TABLE `ai_game_logs` (
	`game` integer NOT NULL,
	`kind` text NOT NULL,
	`part` integer NOT NULL,
	`crc` integer NOT NULL,
	`size` integer NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`game`, `kind`, `part`),
	FOREIGN KEY (`game`) REFERENCES `ai_games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `ai_game_seats` (
	`game` integer NOT NULL,
	`seat` integer NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`curse` text DEFAULT '' NOT NULL,
	`side` text NOT NULL,
	`archetype` text NOT NULL,
	`skill` text NOT NULL,
	`randomness` integer NOT NULL,
	`alive` integer NOT NULL,
	`died` text DEFAULT '' NOT NULL,
	`how` text DEFAULT '' NOT NULL,
	`won` integer,
	`choices` integer NOT NULL,
	`random` integer NOT NULL,
	`told` integer NOT NULL,
	`told_true` integer NOT NULL,
	`votes` integer NOT NULL,
	`votes_helped` integer NOT NULL,
	`enjoyment` real,
	PRIMARY KEY(`game`, `seat`),
	FOREIGN KEY (`game`) REFERENCES `ai_games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `ai_games` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run` text NOT NULL,
	`place` integer NOT NULL,
	`seed` text NOT NULL,
	`script` text NOT NULL,
	`players` integer NOT NULL,
	`style` text NOT NULL,
	`speed` integer NOT NULL,
	`state` text NOT NULL,
	`winner` text,
	`day` integer,
	`reason` text,
	`enjoyment` real,
	`checks_tried` integer,
	`checks_failed` integer,
	`app` text NOT NULL,
	`policy` text NOT NULL,
	`started` integer NOT NULL,
	`ended` integer,
	`real_ms` integer,
	`table_ms` integer,
	FOREIGN KEY (`run`) REFERENCES `ai_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_ai_games_run` ON `ai_games` (`run`,`place`);--> statement-breakpoint
CREATE INDEX `idx_ai_games_state` ON `ai_games` (`state`,`id`);--> statement-breakpoint
CREATE TABLE `ai_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`settings` text NOT NULL,
	`games` integer NOT NULL,
	`place` integer DEFAULT 1 NOT NULL,
	`speed` integer NOT NULL,
	`state` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_ai_runs_state` ON `ai_runs` (`state`,`created`);
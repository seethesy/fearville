CREATE TABLE `ai_game_marks` (
	`game` integer PRIMARY KEY NOT NULL,
	`questions` integer NOT NULL,
	`model` text NOT NULL,
	`checked` integer NOT NULL,
	`loaded` integer NOT NULL,
	`readings` text NOT NULL,
	`suspense` real NOT NULL,
	`surprise` real NOT NULL,
	`agency` real NOT NULL,
	`social` real NOT NULL,
	`presence` real NOT NULL,
	`mastery` real NOT NULL,
	`fairness` real NOT NULL,
	`spread` real NOT NULL,
	FOREIGN KEY (`game`) REFERENCES `ai_games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `ai_game_pairs` (
	`admin` text NOT NULL,
	`n` integer NOT NULL,
	`first` integer NOT NULL,
	`second` integer NOT NULL,
	`answer` text NOT NULL,
	`at` integer NOT NULL,
	`parts` text NOT NULL,
	PRIMARY KEY(`admin`, `n`)
);
--> statement-breakpoint
CREATE TABLE `ai_queue` (
	`id` integer PRIMARY KEY NOT NULL,
	`lanes` integer DEFAULT 1 NOT NULL,
	`paused` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`settings` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`changed` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_ai_templates_name` ON `ai_templates` (lower("name"));--> statement-breakpoint
ALTER TABLE `ai_game_seats` ADD `suspense` real;--> statement-breakpoint
ALTER TABLE `ai_game_seats` ADD `surprise` real;--> statement-breakpoint
ALTER TABLE `ai_game_seats` ADD `agency` real;--> statement-breakpoint
ALTER TABLE `ai_game_seats` ADD `social` real;--> statement-breakpoint
ALTER TABLE `ai_game_seats` ADD `presence` real;--> statement-breakpoint
ALTER TABLE `ai_game_seats` ADD `mastery` real;--> statement-breakpoint
ALTER TABLE `ai_game_seats` ADD `fairness` real;--> statement-breakpoint
CREATE INDEX `idx_ai_game_seats_role` ON `ai_game_seats` (`role`,`game`);--> statement-breakpoint
CREATE INDEX `idx_ai_game_seats_archetype` ON `ai_game_seats` (`archetype`,`game`);--> statement-breakpoint
CREATE INDEX `idx_ai_game_seats_skill` ON `ai_game_seats` (`skill`,`game`);--> statement-breakpoint
ALTER TABLE `ai_games` ADD `bots` integer DEFAULT 1;--> statement-breakpoint
ALTER TABLE `ai_games` ADD `formula` integer;--> statement-breakpoint
ALTER TABLE `ai_games` ADD `suspense` real;--> statement-breakpoint
ALTER TABLE `ai_games` ADD `surprise` real;--> statement-breakpoint
ALTER TABLE `ai_games` ADD `agency` real;--> statement-breakpoint
ALTER TABLE `ai_games` ADD `social` real;--> statement-breakpoint
ALTER TABLE `ai_games` ADD `presence` real;--> statement-breakpoint
ALTER TABLE `ai_games` ADD `mastery` real;--> statement-breakpoint
ALTER TABLE `ai_games` ADD `fairness` real;--> statement-breakpoint
ALTER TABLE `ai_games` ADD `log_gone` integer;--> statement-breakpoint
ALTER TABLE `ai_games` ADD `log_by` text;--> statement-breakpoint
CREATE INDEX `idx_ai_games_bots` ON `ai_games` (`state`,`bots`,`id`);--> statement-breakpoint
ALTER TABLE `ai_runs` ADD `sort` integer;--> statement-breakpoint
ALTER TABLE `ai_runs` ADD `admin` text;--> statement-breakpoint
ALTER TABLE `ai_runs` ADD `began` integer;--> statement-breakpoint
ALTER TABLE `ai_runs` ADD `why` text;
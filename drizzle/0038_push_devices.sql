CREATE TABLE `push_devices` (
	`token` text PRIMARY KEY NOT NULL,
	`account` text NOT NULL,
	`session` text NOT NULL,
	`environment` text,
	`updated` integer NOT NULL,
	FOREIGN KEY (`account`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session`) REFERENCES `account_sessions`(`hash`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_push_devices_account` ON `push_devices` (`account`);--> statement-breakpoint
CREATE INDEX `idx_push_devices_session` ON `push_devices` (`session`);
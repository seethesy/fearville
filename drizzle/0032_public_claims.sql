CREATE TABLE `claim_testers` (
	`account` text PRIMARY KEY NOT NULL,
	`granted` integer NOT NULL,
	`granted_by` text NOT NULL,
	FOREIGN KEY (`account`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `square_messages` ADD `claim` text;
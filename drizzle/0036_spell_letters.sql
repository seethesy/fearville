CREATE TABLE `spell_letters` (
	`id` text PRIMARY KEY NOT NULL,
	`account` text,
	`guest` text,
	`level` integer NOT NULL,
	`letters` text NOT NULL,
	`times` integer NOT NULL,
	`words` text NOT NULL,
	`dealt` integer NOT NULL,
	`expires` integer,
	FOREIGN KEY (`account`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `spell_letters_account` ON `spell_letters` (`account`,`level`,`letters`);--> statement-breakpoint
CREATE UNIQUE INDEX `spell_letters_guest` ON `spell_letters` (`guest`,`level`,`letters`);--> statement-breakpoint
CREATE INDEX `spell_letters_expiry` ON `spell_letters` (`expires`);
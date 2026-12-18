CREATE TABLE `square_messages` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`transcript` text NOT NULL,
	`id` text NOT NULL,
	`code` text NOT NULL,
	`seat` text NOT NULL,
	`account` text,
	`text` text NOT NULL,
	`at` integer NOT NULL,
	FOREIGN KEY (`account`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_square_messages_id` ON `square_messages` (`transcript`,`id`);--> statement-breakpoint
CREATE INDEX `idx_square_messages_transcript` ON `square_messages` (`transcript`,`seq`);--> statement-breakpoint
CREATE INDEX `idx_square_messages_code` ON `square_messages` (`code`);--> statement-breakpoint
CREATE INDEX `idx_square_messages_account` ON `square_messages` (`account`);--> statement-breakpoint
CREATE INDEX `idx_games_code` ON `games` (`code`);--> statement-breakpoint
-- A Village Square transcript lasts as long as the participant recap of its
-- game. A deleted table takes with it the transcripts no recap holds: its
-- lobby's, and a game's that never finished.
CREATE TRIGGER square_messages_table_deleted AFTER DELETE ON sessions BEGIN
  DELETE FROM square_messages WHERE code=OLD.code AND transcript NOT IN (
    SELECT square FROM (
      SELECT CASE WHEN json_valid(recap) THEN json_extract(recap,'$.square') END AS square
      FROM games WHERE code=OLD.code
    ) WHERE square IS NOT NULL
  );
END;
--> statement-breakpoint
-- A deleted recap takes its transcript with it. While its table is still
-- open the game may be going on, so the table's own deletion decides.
CREATE TRIGGER square_messages_recap_deleted AFTER DELETE ON games WHEN json_valid(OLD.recap) BEGIN
  DELETE FROM square_messages WHERE transcript=json_extract(OLD.recap,'$.square')
    AND NOT EXISTS (SELECT 1 FROM sessions WHERE code=OLD.code);
END;

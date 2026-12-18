ALTER TABLE `player_reports` ADD `target_seat` text;--> statement-breakpoint
ALTER TABLE `player_reports` ADD `transcript` text;--> statement-breakpoint
ALTER TABLE `player_reports` ADD `message_at` integer;--> statement-breakpoint
ALTER TABLE `player_reports` ADD `visit` text;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_player_reports_once` ON `player_reports` (`reporter_seat`,`transcript`,`message_id`,`message_at`);
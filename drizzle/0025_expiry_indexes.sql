-- Indexes for lookups and expiry deletes that scanned whole tables: expired
-- rows by `expires`, and a table's seats by code and player. Additive only;
-- the Worker that ran before this migration needs none of them.
CREATE INDEX IF NOT EXISTS `idx_account_seats_code_player` ON `account_seats` (`code`,`player`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_account_sessions_expires` ON `account_sessions` (`expires`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_lobby_closures_expires` ON `lobby_closures` (`expires`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_native_codes_expires` ON `native_codes` (`expires`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_oauth_flows_expires` ON `oauth_flows` (`expires`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_rate_limits_expires` ON `rate_limits` (`expires`);

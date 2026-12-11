-- FEAR-28: credentials of seated players whose lobby the Storyteller closed.
-- Closing deletes the session and, by cascade, its members, so this is what
-- lets the table screen say "closed" instead of "expired". Rows lapse with
-- the credential they replace.
CREATE TABLE `lobby_closures` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`closed` integer NOT NULL,
	`expires` integer NOT NULL
);

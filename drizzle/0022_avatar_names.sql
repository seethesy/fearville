-- The four hand-drawn avatars carry their character names in the shop.
-- Ids and previews stay the same, so owned and equipped rows are unaffected.
UPDATE cosmetics SET name='Theo' WHERE category='avatar_icon' AND id='avatar-wizard';
--> statement-breakpoint
UPDATE cosmetics SET name='Edward' WHERE category='avatar_icon' AND id='avatar-horned';
--> statement-breakpoint
UPDATE cosmetics SET name='Gwendolyn' WHERE category='avatar_icon' AND id='avatar-witch';
--> statement-breakpoint
UPDATE cosmetics SET name='Silia' WHERE category='avatar_icon' AND id='avatar-scarf';

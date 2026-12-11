-- FEAR-44: the shop lists four hand-drawn avatars instead of the 20 retired
-- icon presets. Retired rows are withdrawn (available=0), not deleted, so
-- owned and equipped rows that reference them stay valid.
UPDATE cosmetics SET available=0 WHERE category='avatar_icon' AND id IN (
 'avatar-raven','avatar-ghost','avatar-moon','avatar-cat','avatar-skull',
 'avatar-flame','avatar-rose','avatar-eye','avatar-bat','avatar-spider',
 'avatar-wolf','avatar-crown','avatar-dagger','avatar-lantern','avatar-key',
 'avatar-book','avatar-hourglass','avatar-gem','avatar-mushroom','avatar-mask'
);
--> statement-breakpoint
INSERT INTO cosmetics(id,category,name,price,preview,is_default,sort_order,created,updated) VALUES
 ('avatar-wizard','avatar_icon','Wizard',0,'wizard',1,0,0,0),
 ('avatar-horned','avatar_icon','Horned hood',0,'horned',1,1,0,0),
 ('avatar-witch','avatar_icon','Witch',0,'witch',1,2,0,0),
 ('avatar-scarf','avatar_icon','Scarf hood',0,'scarf',1,3,0,0);

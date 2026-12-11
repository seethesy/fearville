-- FEAR-45: death animations were removed. Their catalog rows are withdrawn
-- (available=0), not deleted, so owned and equipped rows that reference them
-- stay valid.
UPDATE cosmetics SET available=0 WHERE category='death_animation';

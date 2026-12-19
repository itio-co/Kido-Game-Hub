-- nes-make-a-wish-ui-fixes: a short wish title (max 60 on the API). Existing rows stay NULL
-- and keep showing their single text field. The Worker also adds this column on first use.
ALTER TABLE god_wishes ADD COLUMN wish_title TEXT;

-- 0.8.6: a stable client id on non-ranked win reports so a lost POST /streak/win reply is not counted twice.
-- SQLite has no ADD COLUMN IF NOT EXISTS, so a second run fails with "duplicate column name" and changes nothing.
-- The Worker writes the id best-effort; deploying the Worker before this file is safe (retries may still double-count
-- until the column exists). Fresh installs already have the column from worker/schema.sql.
-- NULL client_id means an older client that did not send one; those rows are not de-duplicated.
-- The unique index is partial, so many NULLs are allowed.

ALTER TABLE win_reports ADD COLUMN client_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS win_reports_client_id ON win_reports (client_id) WHERE client_id IS NOT NULL;

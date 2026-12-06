-- gdp 1.0.2: category (ประเภท) shown as list tags instead of related modules.
-- Apply to prod D1 only at release. Safe on a database that already has the column
-- only if wrapped by the Worker (ensureGdpTables ignores duplicate-column). This
-- SQL file itself is applied once by the release migration runner.
ALTER TABLE gdp_proposals ADD COLUMN type TEXT NOT NULL DEFAULT '';

-- Backfill known seeds when type is still empty (including rows already edited in God).
UPDATE gdp_proposals SET type = 'event' WHERE id = 'GDP-0001' AND type = '';
UPDATE gdp_proposals SET type = 'minigame' WHERE id IN ('GDP-0002', 'GDP-0003', 'GDP-0004', 'GDP-0005', 'GDP-0006', 'GDP-0007') AND type = '';
UPDATE gdp_proposals SET type = 'episode' WHERE id = 'GDP-0008' AND type = '';
UPDATE gdp_proposals SET type = 'mode' WHERE id = 'GDP-0009' AND type = '';

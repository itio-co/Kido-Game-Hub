-- item-bag 0.1.0 (nes-item-bag): shared stackable consumable helper items (first: hint-bulb หลอดไฟคำใบ้).
-- Same pattern as the wallet (player_wallet + coin_ledger): consumable_ledger is append-only and idempotent by idem_key,
-- player_consumables caches the balance per (player_id, item_id). Balances never go below 0.
-- The Worker also creates these tables on first use (src/modules/item-bag/server.ts), so applying this file is optional.
CREATE TABLE IF NOT EXISTS consumable_ledger (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id     TEXT NOT NULL REFERENCES players(playerId),
  item_id       TEXT NOT NULL,               -- helper id from the item-bag catalog, e.g. 'hint-bulb'
  delta         INTEGER NOT NULL CHECK (delta <> 0),
  kind          TEXT NOT NULL CHECK (kind IN ('earn','spend')),
  reason        TEXT NOT NULL,               -- 'starter' | 'use' | 'god-grant' | free text from God
  game_id       TEXT,                        -- minigame that spent it, e.g. 'meawdoku'
  actor         TEXT NOT NULL DEFAULT 'server',
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  idem_key      TEXT NOT NULL UNIQUE,        -- 'starter:<item>:<player>' | 'spend:<player>:<client id>' | 'grant:<player>:<id>'
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS consumable_ledger_player ON consumable_ledger (player_id, item_id, id);

CREATE TABLE IF NOT EXISTS player_consumables (
  player_id      TEXT NOT NULL REFERENCES players(playerId),
  item_id        TEXT NOT NULL,
  balance        INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  last_ledger_id INTEGER REFERENCES consumable_ledger(id),
  updated_at     INTEGER NOT NULL,
  PRIMARY KEY (player_id, item_id)
);

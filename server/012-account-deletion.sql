ALTER TABLE archive_orders ADD COLUMN IF NOT EXISTS vk_user_id text;

UPDATE archive_orders AS orders
   SET vk_user_id = players.vk_user_id
  FROM archive_players AS players
 WHERE orders.player = players.id AND orders.vk_user_id IS NULL;

ALTER TABLE archive_orders
    ALTER COLUMN vk_user_id SET NOT NULL,
    ALTER COLUMN player DROP NOT NULL,
    DROP CONSTRAINT IF EXISTS archive_orders_player_fkey;

ALTER TABLE archive_orders ADD CONSTRAINT archive_orders_player_fkey
    FOREIGN KEY (player) REFERENCES archive_players (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS archive_orders_player ON archive_orders (player);

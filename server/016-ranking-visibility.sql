ALTER TABLE archive_players ADD COLUMN IF NOT EXISTS ranking_hidden boolean NOT NULL DEFAULT false;

ALTER TABLE archive_players
    ADD COLUMN IF NOT EXISTS vk_published_reputation integer NOT NULL DEFAULT 0;

UPDATE archive_players SET display_name = NULL, display_photo = NULL
 WHERE display_name IS NOT NULL OR display_photo IS NOT NULL;
